import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getStaffSession } from "@/lib/auth";

export const runtime = "nodejs";

function startOfToday() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

export async function GET() {
  try {
    const session = await getStaffSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const today = startOfToday();

    const [
      pending,
      notCalled,
      callback,
      callConfirmedTotal,
      callConfirmedToday,
      callCancelledToday,
      confirmedByMeToday,
      confirmedByMeTotal,
      statusConfirmed,
    ] = await Promise.all([
      prisma.order.count({ where: { status: "PENDING" } }),
      prisma.order.count({
        where: { status: "PENDING", callOutcome: "NONE" },
      }),
      prisma.order.count({
        where: { status: "PENDING", callOutcome: "CALLBACK" },
      }),
      prisma.order.count({ where: { callOutcome: "CONFIRMED" } }),
      prisma.order.count({
        where: { callOutcome: "CONFIRMED", calledAt: { gte: today } },
      }),
      prisma.order.count({
        where: { callOutcome: "CANCELLED", calledAt: { gte: today } },
      }),
      prisma.order.count({
        where: {
          callOutcome: "CONFIRMED",
          calledByEmail: session.email,
          calledAt: { gte: today },
        },
      }),
      prisma.order.count({
        where: {
          callOutcome: "CONFIRMED",
          calledByEmail: session.email,
        },
      }),
      prisma.order.count({ where: { status: "CONFIRMED" } }),
    ]);

    return NextResponse.json({
      pending,
      notCalled,
      callback,
      callConfirmedTotal,
      callConfirmedToday,
      callCancelledToday,
      confirmedByMeToday,
      confirmedByMeTotal,
      statusConfirmed,
    });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Failed to load call stats" }, { status: 500 });
  }
}
