import type { OrderStatus } from "@prisma/client";

/** COD money is recognized only once the parcel is delivered. */
export const REVENUE_ORDER_STATUSES = ["DELIVERED"] as const;

export type RevenueOrderStatus = (typeof REVENUE_ORDER_STATUSES)[number];

/** True when an order counts toward dashboard / analytics money. */
export function countsTowardRevenue(status: OrderStatus | string): boolean {
  return (REVENUE_ORDER_STATUSES as readonly string[]).includes(status);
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
