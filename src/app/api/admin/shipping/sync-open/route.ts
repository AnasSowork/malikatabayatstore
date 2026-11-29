import { NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { syncShipmentStatus } from "@/lib/shipping/sync";
import { SenditApiError } from "@/lib/shipping/providers/sendit-client";
import { ShippingNotConfiguredError } from "@/lib/shipping/provider";

export const runtime = "nodejs";

const MAX_ORDERS = 20;
const DELAY_MS = 120;

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Admin: pull Sendit status for open shipped/delivered parcels and apply
 * allowed OrderStatus transitions (DELIVERED / RETURNED / CANCELLED).
 */
export async function POST() {
  try {
    if (!(await isAdminAuthenticated())) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const openOrders = await prisma.order.findMany({
      where: {
        shippingProvider: "sendit",
        shippingTrackingId: { not: null },
        status: { in: ["SHIPPED", "DELIVERED"] },
      },
      select: { id: true, status: true, shippingTrackingId: true },
      orderBy: [{ shippedAt: "asc" }, { createdAt: "asc" }],
      take: MAX_ORDERS,
    });

    const results: Array<{
      orderId: string;
      applied: boolean;
      fromStatus: string;
      toStatus: string | null;
      reason: string | null;
      normalizedStatus: string | null;
    }> = [];

    let appliedCount = 0;

    for (let i = 0; i < openOrders.length; i += 1) {
      const order = openOrders[i]!;
      try {
        const result = await syncShipmentStatus(order.id);
        if (result.applied) appliedCount += 1;
        results.push({
          orderId: order.id,
          applied: result.applied,
          fromStatus: result.fromStatus,
          toStatus: result.toStatus,
          reason: result.reason ?? null,
          normalizedStatus: result.shipping?.normalizedStatus ?? null,
        });
      } catch (error) {
        results.push({
          orderId: order.id,
          applied: false,
          fromStatus: order.status,
          toStatus: null,
          reason: error instanceof Error ? error.message : "sync_failed",
          normalizedStatus: null,
        });
      }
      if (i < openOrders.length - 1) await sleep(DELAY_MS);
    }

    return NextResponse.json({
      ok: true,
      checked: openOrders.length,
      applied: appliedCount,
      results,
    });
  } catch (error) {
    if (error instanceof ShippingNotConfiguredError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: 503 });
    }
    if (error instanceof SenditApiError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: 502 });
    }
    console.error("[admin/shipping/sync-open]", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Failed to sync open shipments" }, { status: 500 });
  }
}
