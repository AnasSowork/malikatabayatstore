import { NextResponse } from "next/server";
import type { CallOutcome, OrderStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getStaffSession } from "@/lib/auth";
import { serializeOrder, serializeOrderForCaller } from "@/lib/order-serialize";
import { scheduleOrderStatusTransition } from "@/lib/order-lifecycle-analytics";
import { matchSenditCityFromCatalog } from "@/lib/shipping/providers/sendit-cities";
import { senditShippingProvider } from "@/lib/shipping/providers/sendit";

type Ctx = { params: Promise<{ id: string }> };

const ACTIONS = ["confirm", "cancel", "callback", "save"] as const;
type ConfirmAction = (typeof ACTIONS)[number];

function cleanText(value: unknown, max: number): string | null | undefined {
  if (value === null) return null;
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, max);
}

function normalizePhone(raw: string): string | null {
  const digits = raw.replace(/\D/g, "");
  if (/^0[5-7]\d{8}$/.test(digits)) return digits;
  if (/^212[5-7]\d{8}$/.test(digits)) return `0${digits.slice(3)}`;
  return null;
}

export async function PATCH(request: Request, context: Ctx) {
  try {
    const session = await getStaffSession();
    if (!session || (session.role !== "caller" && session.role !== "admin")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await context.params;
    const existing = await prisma.order.findUnique({
      where: { id },
      include: { product: true },
    });
    if (!existing) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }

    if (existing.status !== "PENDING") {
      return NextResponse.json(
        { error: "Only pending orders can be updated from the call desk", code: "not_pending" },
        { status: 409 },
      );
    }

    const body = (await request.json()) as Record<string, unknown>;
    const action = typeof body.action === "string" ? body.action.trim().toLowerCase() : "";
    if (!ACTIONS.includes(action as ConfirmAction)) {
      return NextResponse.json({ error: "Invalid action" }, { status: 400 });
    }

    const streetAddress = cleanText(body.streetAddress, 500);
    const cityRaw = cleanText(body.city, 120);
    const phoneRaw = cleanText(body.phone, 40);
    const note = cleanText(body.statusNote, 500);

    let phone = existing.phone;
    if (phoneRaw !== undefined) {
      if (phoneRaw === null) {
        return NextResponse.json({ error: "Phone is required", code: "phone" }, { status: 400 });
      }
      const normalized = normalizePhone(phoneRaw);
      if (!normalized) {
        return NextResponse.json(
          { error: "Invalid Moroccan phone number", code: "phone" },
          { status: 400 },
        );
      }
      phone = normalized;
    }

    let city = existing.city;
    if (cityRaw !== undefined) {
      if (cityRaw === null) {
        return NextResponse.json({ error: "City is required", code: "city" }, { status: 400 });
      }
      if (senditShippingProvider.isConfigured()) {
        const match = await matchSenditCityFromCatalog(cityRaw);
        if (match.kind === "EXACT_MATCH" || match.kind === "SAFE_NORMALIZED_MATCH") {
          const selected = cityRaw.trim();
          const ville = match.district.ville.trim();
          const name = match.district.name.trim();
          // Keep the picker label when it is an exact Sendit name/ville; else canonical ville.
          city =
            selected && (selected === name || selected === ville)
              ? selected
              : ville || name || selected;
        } else {
          return NextResponse.json(
            {
              error: "Choose a city from the Sendit list",
              code: "city_unmatched",
            },
            { status: 400 },
          );
        }
      } else {
        city = cityRaw;
      }
    }

    // save: persist contact details only (no outcome / attempts)
    if (action === "save") {
      const order = await prisma.order.update({
        where: { id },
        data: {
          phone,
          city,
          ...(streetAddress !== undefined ? { streetAddress } : {}),
          ...(note !== undefined ? { statusNote: note } : {}),
        },
        include: { product: true, metaEventLogs: true },
      });
      const payload =
        session.role === "caller" ? serializeOrderForCaller(order) : serializeOrder(order);
      return NextResponse.json(payload);
    }

    let nextStatus: OrderStatus = existing.status;
    let callOutcome: CallOutcome = existing.callOutcome;
    let statusNote = existing.statusNote;
    let statusChanged = false;

    if (action === "confirm") {
      if (!(streetAddress ?? existing.streetAddress)?.trim()) {
        return NextResponse.json(
          { error: "Delivery address is required before confirming", code: "address" },
          { status: 400 },
        );
      }
      nextStatus = "CONFIRMED";
      callOutcome = "CONFIRMED";
      statusChanged = true;
      statusNote = note ?? existing.statusNote ?? "Confirmed by phone";
    } else if (action === "cancel") {
      nextStatus = "CANCELLED";
      callOutcome = "CANCELLED";
      statusChanged = true;
      statusNote = note ?? existing.statusNote ?? "Cancelled by phone";
    } else {
      callOutcome = "CALLBACK";
      statusNote = note ?? existing.statusNote ?? "callback";
    }

    const order = await prisma.order.update({
      where: { id },
      data: {
        status: nextStatus,
        statusNote,
        callOutcome,
        calledAt: new Date(),
        calledByEmail: session.email,
        callAttempts: { increment: 1 },
        phone,
        city,
        ...(statusChanged ? { statusUpdatedAt: new Date() } : {}),
        ...(streetAddress !== undefined ? { streetAddress } : {}),
      },
      include: { product: true, metaEventLogs: true },
    });

    if (statusChanged) {
      scheduleOrderStatusTransition({
        order,
        fromStatus: existing.status,
        toStatus: nextStatus,
      });
    }

    const payload =
      session.role === "caller" ? serializeOrderForCaller(order) : serializeOrder(order);
    return NextResponse.json(payload);
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Failed to update order" }, { status: 500 });
  }
}
