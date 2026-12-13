import type { OrderLineItem } from "@/lib/bundle-offers";
import type { ProductForClient } from "@/lib/product-serialize";
import type { CallOutcome, OrderStatus } from "@prisma/client";
import type { SerializedMetaEventLog } from "@/lib/meta-event-log";
import {
  createDefaultProductDetailContent,
  type ProductDetailContent,
} from "@/lib/product-detail-content";
import { PRODUCT_SIZES } from "@/lib/product-sizes";

export type OrderWithProduct = {
  id: string;
  customerName: string;
  phone: string;
  city: string;
  selectedColor: string | null;
  quantity: number;
  totalPrice: string;
  lineItems: OrderLineItem[];
  productId: string;
  createdAt: string;
  updatedAt: string;
  status: OrderStatus;
  statusNote: string | null;
  statusUpdatedAt: string | null;
  callOutcome?: CallOutcome;
  calledAt?: string | null;
  calledByEmail?: string | null;
  callAttempts?: number;
  streetAddress: string | null;
  shippingComment: string | null;
  shippingDescription: string | null;
  shippingNoOpen: boolean;
  shippingProvider?: string | null;
  shippingTrackingId?: string | null;
  shippedAt: string | null;
  product: ProductForClient;
  metaEventLogs?: SerializedMetaEventLog[];
};

export type AdminView =
  | "overview"
  | "orders"
  | "products"
  | "categories"
  | "home";

export type ColorVariantDraft = {
  id: string;
  name: string;
  hex: string;
  imageUrl: string | null;
};

export type ProductFormState = {
  name: string;
  nameAr: string;
  nameFr: string;
  price: string;
  deliveryFee: string;
  priceFor2: string;
  priceFor3: string;
  storefrontQuantity: "1" | "2" | "3";
  compareAtPrice: string;
  sku: string;
  stockQuantity: string;
  soldCount: string;
  rating: string;
  reviewCount: string;
  description: string;
  descriptionAr: string;
  descriptionFr: string;
  categories: string[];
  imageUrls: string[];
  colorVariants: ColorVariantDraft[];
  availableSizes: string[];
  detailContent: ProductDetailContent;
};

export const PRESET_CATEGORIES = [
  "Essentials",
  "Classic",
  "Embroidered",
  "Open",
  "Kimono",
  "Everyday",
  "New",
  "Occasion",
] as const;

export function createEmptyProductForm(): ProductFormState {
  return {
    name: "",
    nameAr: "",
    nameFr: "",
    price: "",
    deliveryFee: "0",
    priceFor2: "",
    priceFor3: "",
    storefrontQuantity: "1",
    compareAtPrice: "",
    sku: "",
    stockQuantity: "",
    soldCount: "0",
    rating: "",
    reviewCount: "0",
    description: "",
    descriptionAr: "",
    descriptionFr: "",
    categories: [],
    imageUrls: [],
    colorVariants: [],
    availableSizes: [...PRODUCT_SIZES],
    detailContent: createDefaultProductDetailContent(),
  };
}

export const EMPTY_PRODUCT_FORM: ProductFormState = createEmptyProductForm();
