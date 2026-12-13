import type { CallOutcome } from "@prisma/client";

export const CALL_OUTCOMES: CallOutcome[] = ["NONE", "CONFIRMED", "CANCELLED", "CALLBACK"];

export type CallFilterKey =
  | "ALL"
  | "NOT_CALLED"
  | "CALL_CONFIRMED"
  | "CALL_CALLBACK"
  | "CALL_CANCELLED";

export const CALL_FILTER_KEYS: CallFilterKey[] = [
  "ALL",
  "NOT_CALLED",
  "CALL_CONFIRMED",
  "CALL_CALLBACK",
  "CALL_CANCELLED",
];

export type OrderForCall = {
  callOutcome?: CallOutcome | null;
  status?: string;
};

export function normalizeCallOutcome(value: unknown): CallOutcome {
  if (typeof value !== "string") return "NONE";
  const normalized = value.trim().toUpperCase();
  return CALL_OUTCOMES.includes(normalized as CallOutcome)
    ? (normalized as CallOutcome)
    : "NONE";
}

export function callOutcomeTone(outcome: CallOutcome | null | undefined): string {
  switch (outcome) {
    case "CONFIRMED":
      return "bg-emerald-100 text-emerald-900";
    case "CALLBACK":
      return "bg-sky-100 text-sky-900";
    case "CANCELLED":
      return "bg-red-100 text-red-900";
    case "NONE":
    default:
      return "bg-amber-100 text-amber-900";
  }
}

export function matchesCallFilter(
  order: OrderForCall,
  filter: CallFilterKey,
): boolean {
  if (filter === "ALL") return true;
  const outcome = order.callOutcome ?? "NONE";
  if (filter === "NOT_CALLED") {
    return outcome === "NONE" && order.status === "PENDING";
  }
  if (filter === "CALL_CONFIRMED") return outcome === "CONFIRMED";
  if (filter === "CALL_CALLBACK") return outcome === "CALLBACK";
  if (filter === "CALL_CANCELLED") return outcome === "CANCELLED";
  return true;
}

export function isAwaitingCall(order: OrderForCall): boolean {
  return (order.callOutcome ?? "NONE") === "NONE" && order.status === "PENDING";
}
