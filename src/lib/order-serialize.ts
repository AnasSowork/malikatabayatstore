import { toOrderLineItems } from "@/lib/bundle-offers";
import { createDefaultProductDetailContent } from "@/lib/product-detail-content";
import { serializeProduct, type ProductForClient } from "@/lib/product-serialize";
import {
  serializeMetaEventLog,
  type SerializedMetaEventLog,
} from "@/lib/meta-event-log";
import type { CallOutcome, OrderStatus } from "@prisma/client";

/** Order row after its catalog product was removed. */
export function detachedProduct(name: string, id: string): ProductForClient {
  const label = name.trim() || "—";
  return {
    id: id || "removed",
    name: label,
    nameAr: null,
    nameFr: null,
    price: "0",
    compareAtPrice: null,
    deliveryFee: "0",
    sku: null,
    stockQuantity: null,
    soldCount: 0,
    rating: null,
    reviewCount: 0,
    description: "",
    descriptionAr: null,
    descriptionFr: null,
    categories: [],
    images: [],
    colorVariants: [],
    bundleOffers: [],
    availableSizes: [],
    detailContent: createDefaultProductDetailContent(),
    hidden: false,
    createdAt: new Date(0).toISOString(),
    updatedAt: new Date(0).toISOString(),
  };
}

export type SerializedOrder = {
  id: string;
  customerName: string;
  phone: string;
  city: string;
  selectedColor: string | null;
  quantity: number;
  totalPrice: string;
  lineItems: ReturnType<typeof toOrderLineItems>;
  productId: string;
  createdAt: string;
  updatedAt: string;
  status: OrderStatus;
  statusNote: string | null;
  statusUpdatedAt: string | null;
  callOutcome: CallOutcome;
  calledAt: string | null;
  calledByEmail: string | null;
  callAttempts: number;
  streetAddress: string | null;
  shippingComment: string | null;
  shippingDescription: string | null;
  shippingNoOpen: boolean;
  shippingProvider: string | null;
  shippingTrackingId: string | null;
  shippedAt: string | null;
  product: ReturnType<typeof serializeProduct>;
  metaEventLogs?: SerializedMetaEventLog[];
};

export function serializeOrder(order: {
  id: string;
  customerName: string;
  phone: string;
  city: string;
  selectedColor: string | null;
  quantity: number;
  totalPrice: { toString(): string };
  lineItems: unknown;
  productId: string | null;
  productName?: string | null;
  createdAt: Date;
  updatedAt: Date;
  status: OrderStatus;
  statusNote: string | null;
  statusUpdatedAt: Date | null;
  callOutcome?: CallOutcome | null;
  calledAt?: Date | null;
  calledByEmail?: string | null;
  callAttempts?: number | null;
  streetAddress: string | null;
  shippingComment: string | null;
  shippingDescription: string | null;
  shippingNoOpen: boolean;
  shippingProvider?: string | null;
  shippingTrackingId?: string | null;
  shippedAt: Date | null;
  product: Parameters<typeof serializeProduct>[0] | null;
  metaEventLogs?: Parameters<typeof serializeMetaEventLog>[0][];
}): SerializedOrder {
  return {
    id: order.id,
    customerName: order.customerName,
    phone: order.phone,
    city: order.city,
    selectedColor: order.selectedColor,
    quantity: order.quantity,
    totalPrice: order.totalPrice.toString(),
    lineItems: toOrderLineItems(order.lineItems),
    productId: order.productId ?? "",
    createdAt: order.createdAt.toISOString(),
    updatedAt: order.updatedAt.toISOString(),
    status: order.status,
    statusNote: order.statusNote,
    statusUpdatedAt: order.statusUpdatedAt?.toISOString() ?? null,
    callOutcome: order.callOutcome ?? "NONE",
    calledAt: order.calledAt?.toISOString() ?? null,
    calledByEmail: order.calledByEmail ?? null,
    callAttempts: order.callAttempts ?? 0,
    streetAddress: order.streetAddress,
    shippingComment: order.shippingComment,
    shippingDescription: order.shippingDescription,
    shippingNoOpen: order.shippingNoOpen,
    shippingProvider: order.shippingProvider ?? null,
    shippingTrackingId: order.shippingTrackingId ?? null,
    shippedAt: order.shippedAt?.toISOString() ?? null,
    product: order.product
      ? serializeProduct(order.product)
      : detachedProduct(order.productName ?? "", order.productId ?? ""),
    ...(order.metaEventLogs
      ? { metaEventLogs: order.metaEventLogs.map(serializeMetaEventLog) }
      : {}),
  };
}

/** Slim payload for call-desk staff — no ads/meta noise. */
export function serializeOrderForCaller(
  order: Parameters<typeof serializeOrder>[0],
): Omit<SerializedOrder, "metaEventLogs" | "shippingProvider" | "shippingTrackingId" | "shippedAt"> {
  const full = serializeOrder(order);
  return {
    id: full.id,
    customerName: full.customerName,
    phone: full.phone,
    city: full.city,
    selectedColor: full.selectedColor,
    quantity: full.quantity,
    totalPrice: full.totalPrice,
    lineItems: full.lineItems,
    productId: full.productId,
    createdAt: full.createdAt,
    updatedAt: full.updatedAt,
    status: full.status,
    statusNote: full.statusNote,
    statusUpdatedAt: full.statusUpdatedAt,
    callOutcome: full.callOutcome,
    calledAt: full.calledAt,
    calledByEmail: full.calledByEmail,
    callAttempts: full.callAttempts,
    streetAddress: full.streetAddress,
    shippingComment: full.shippingComment,
    shippingDescription: full.shippingDescription,
    shippingNoOpen: full.shippingNoOpen,
    product: full.product,
  };
}

/** Tracker payload: name, city, product + status only. No phone, address, price, or notes. */
export function serializeOrderForTracker(
  order: Parameters<typeof serializeOrder>[0],
): Pick<
  SerializedOrder,
  | "id"
  | "customerName"
  | "city"
  | "selectedColor"
  | "quantity"
  | "lineItems"
  | "productId"
  | "createdAt"
  | "updatedAt"
  | "status"
  | "statusUpdatedAt"
  | "callOutcome"
  | "product"
> & { totalPrice: "0"; phone: ""; streetAddress: null } {
  const full = serializeOrder(order);
  return {
    id: full.id,
    customerName: full.customerName,
    city: full.city,
    selectedColor: full.selectedColor,
    quantity: full.quantity,
    lineItems: full.lineItems,
    productId: full.productId,
    createdAt: full.createdAt,
    updatedAt: full.updatedAt,
    status: full.status,
    statusUpdatedAt: full.statusUpdatedAt,
    callOutcome: full.callOutcome,
    product: full.product,
    // Placeholders so shared client types stay compatible without leaking data.
    totalPrice: "0",
    phone: "",
    streetAddress: null,
  };
}
