import type { OrderStatus } from "@prisma/client";

/** Terminal failure statuses that must not inflate COD revenue / AOV. */
export const NON_REVENUE_ORDER_STATUSES = ["CANCELLED", "RETURNED"] as const;

export type NonRevenueOrderStatus = (typeof NON_REVENUE_ORDER_STATUSES)[number];

export function isNonRevenueOrderStatus(status: OrderStatus | string): boolean {
  return (NON_REVENUE_ORDER_STATUSES as readonly string[]).includes(status);
}

/** True when an order still counts toward dashboard / analytics money. */
export function countsTowardRevenue(status: OrderStatus | string): boolean {
  return !isNonRevenueOrderStatus(status);
}

export function sumRevenue<
  T extends { totalPrice: number | string | { toString(): string }; status: OrderStatus | string },
>(orders: T[]): number {
  return orders.reduce((sum, order) => {
    if (!countsTowardRevenue(order.status)) return sum;
    return sum + Number(order.totalPrice);
  }, 0);
}

export function filterRevenueOrders<T extends { status: OrderStatus | string }>(orders: T[]): T[] {
  return orders.filter((order) => countsTowardRevenue(order.status));
}
