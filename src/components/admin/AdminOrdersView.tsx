"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { MaterialIcon } from "@/components/MaterialIcon";
import { AdminEmptyState } from "@/components/admin/AdminEmptyState";
import { AdminLineItems } from "@/components/admin/AdminLineItems";
import {
  AdminOrderModal,
  emptyOrderForm,
  orderToForm,
  type OrderFormState,
} from "@/components/admin/AdminOrderModal";
import { AdminMetaFunnelPanel } from "@/components/admin/AdminMetaFunnelPanel";
import type { OrderWithProduct } from "@/components/admin/types";
import type { ProductForClient } from "@/lib/product-serialize";
import { formatMad } from "@/lib/format-price";
import type { AppLocale } from "@/lib/product-i18n";
import { getLocalizedProductFields } from "@/lib/product-i18n";
import {
  canCreateShipment,
  isOrderShipped,
  isShippingReady,
  matchesOrderFilter,
  orderStatusTone,
  type OrderFilterKey,
} from "@/lib/order-status";
import {
  CALL_FILTER_KEYS,
  callOutcomeTone,
  matchesCallFilter,
  type CallFilterKey,
} from "@/lib/call-outcome";
import { sumRevenue } from "@/lib/order-financial";
import type { CallOutcome } from "@prisma/client";

function orderTrackingId(order: { shippingTrackingId?: string | null }): string | null {
  return order.shippingTrackingId?.trim() || null;
}

import {
  getOrderDateRange,
  hasActiveOrderDateFilter,
  matchesOrderDateFilter,
  ORDER_DATE_FILTER_KEYS,
  type OrderDateFilterKey,
} from "@/lib/order-date-filter";
import type { OrderStatus } from "@prisma/client";

type Props = {
  orders: OrderWithProduct[];
  products: ProductForClient[];
  compact?: boolean;
  onChanged?: () => void;
};

const FILTER_KEYS: OrderFilterKey[] = [
  "ALL",
  "PENDING",
  "CONFIRMED",
  "READY_TO_SHIP",
  "SHIPPED",
  "DELIVERED",
  "CANCELLED",
  "RETURNED",
];

function copyText(text: string) {
  void navigator.clipboard?.writeText(text);
}

/** Build https://wa.me/212… from a Moroccan storefront phone (06… / 212…). */
function whatsappHrefForPhone(phone: string): string | null {
  const digits = phone.replace(/\D/g, "");
  let intl = digits;
  if (/^0[5-7]\d{8}$/.test(digits)) intl = `212${digits.slice(1)}`;
  else if (/^212[5-7]\d{8}$/.test(digits)) intl = digits;
  else return null;
  return `https://wa.me/${intl}`;
}

function WhatsAppGlyph({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" focusable="false">
      <path
        fill="currentColor"
        d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.435 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413"
      />
    </svg>
  );
}

function buildPayload(form: OrderFormState) {
  return {
    customerName: form.customerName,
    phone: form.phone,
    city: form.city,
    productId: form.productId,
    quantity: form.quantity,
    totalPrice: Number(form.totalPrice),
    lineItems: form.lineItems,
    status: form.status,
    statusNote: form.statusNote.trim() || null,
    streetAddress: form.streetAddress.trim() || null,
    shippingComment: form.shippingComment.trim() || null,
    shippingDescription: form.shippingDescription.trim() || null,
    shippingNoOpen: form.shippingNoOpen,
  };
}

export function AdminOrdersView({ orders, products, compact, onChanged }: Props) {
  const t = useTranslations("admin");
  const locale = useLocale() as AppLocale;
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<OrderFilterKey>("ALL");
  const [callFilter, setCallFilter] = useState<CallFilterKey>("ALL");
  const [dateFilter, setDateFilter] = useState<OrderDateFilterKey>("ALL");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<OrderFormState>(() => emptyOrderForm(products));
  const [saving, setSaving] = useState(false);
  const [shipping, setShipping] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [shippingId, setShippingId] = useState<string | null>(null);
  const [cities, setCities] = useState<string[]>([]);
  const [shippingConfigured, setShippingConfigured] = useState(false);
  const [syncingShipping, setSyncingShipping] = useState(false);
  const [lastShippingSync, setLastShippingSync] = useState<{
    normalizedStatus: string;
    rawStatus: string;
    applied: boolean;
    at: string;
  } | null>(null);
  const [riskMessage, setRiskMessage] = useState<string | null>(null);
  const [riskBusy, setRiskBusy] = useState(false);
  const [retryMetaBusy, setRetryMetaBusy] = useState(false);
  const [syncingOpen, setSyncingOpen] = useState(false);

  const editingOrder = useMemo(
    () => orders.find((order) => order.id === editingId) ?? null,
    [orders, editingId],
  );

  const loadShippingMeta = useCallback(async () => {
    if (compact) return;
    try {
      const res = await fetch("/api/admin/shipping");
      if (res.ok) {
        const data = (await res.json()) as { configured?: boolean };
        setShippingConfigured(Boolean(data.configured));
      }
    } catch {
      // ignore
    }
    try {
      const res = await fetch("/api/admin/shipping/cities");
      if (!res.ok) return;
      const data = (await res.json()) as { cities?: string[] };
      setCities(data.cities ?? []);
    } catch {
      // ignore — shipping UI still works without city list
    }
  }, [compact]);

  useEffect(() => {
    void loadShippingMeta();
  }, [loadShippingMeta]);

  const syncOpenShipments = useCallback(async (opts?: { force?: boolean }) => {
    if (compact || !shippingConfigured) return;
    const key = "nira_sendit_sync_open_at";
    if (!opts?.force && typeof sessionStorage !== "undefined") {
      const last = Number(sessionStorage.getItem(key) || "0");
      if (Number.isFinite(last) && Date.now() - last < 10 * 60 * 1000) return;
    }
    setSyncingOpen(true);
    try {
      const res = await fetch("/api/admin/shipping/sync-open", { method: "POST" });
      if (!res.ok) return;
      const data = (await res.json().catch(() => null)) as { applied?: number } | null;
      if (typeof sessionStorage !== "undefined") {
        sessionStorage.setItem(key, String(Date.now()));
      }
      if ((data?.applied ?? 0) > 0) onChanged?.();
      else if (opts?.force) onChanged?.();
    } catch {
      // ignore — manual sync in order modal still works
    } finally {
      setSyncingOpen(false);
    }
  }, [compact, shippingConfigured, onChanged]);

  useEffect(() => {
    void syncOpenShipments();
  }, [syncOpenShipments]);

  const dateRange = useMemo(
    () => getOrderDateRange(dateFilter, dateFrom, dateTo),
    [dateFilter, dateFrom, dateTo],
  );

  const dateScopedOrders = useMemo(
    () => orders.filter((order) => matchesOrderDateFilter(order.createdAt, dateRange)),
    [orders, dateRange],
  );

  const filterCounts = useMemo(() => {
    const counts: Record<OrderFilterKey, number> = {
      ALL: dateScopedOrders.length,
      PENDING: 0,
      CONFIRMED: 0,
      READY_TO_SHIP: 0,
      SHIPPED: 0,
      DELIVERED: 0,
      CANCELLED: 0,
      RETURNED: 0,
    };
    for (const order of dateScopedOrders) {
      for (const key of FILTER_KEYS) {
        if (key !== "ALL" && matchesOrderFilter(order, key)) counts[key] += 1;
      }
    }
    return counts;
  }, [dateScopedOrders]);

  const callFilterCounts = useMemo(() => {
    const counts: Record<CallFilterKey, number> = {
      ALL: dateScopedOrders.length,
      NOT_CALLED: 0,
      CALL_CONFIRMED: 0,
      CALL_CALLBACK: 0,
      CALL_CANCELLED: 0,
    };
    for (const order of dateScopedOrders) {
      for (const key of CALL_FILTER_KEYS) {
        if (key !== "ALL" && matchesCallFilter(order, key)) counts[key] += 1;
      }
    }
    return counts;
  }, [dateScopedOrders]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const sorted = [...dateScopedOrders].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
    const matched = sorted.filter((order) => {
      if (!matchesOrderFilter(order, statusFilter)) return false;
      if (!matchesCallFilter(order, callFilter)) return false;
      if (!q) return true;
      const { name } = getLocalizedProductFields(order.product, locale);
      return (
        order.customerName.toLowerCase().includes(q) ||
        name.toLowerCase().includes(q) ||
        order.phone.includes(q) ||
        order.city.toLowerCase().includes(q) ||
        (orderTrackingId(order) ?? "").toLowerCase().includes(q)
      );
    });
    return compact && !q && statusFilter === "ALL" && callFilter === "ALL" && dateFilter === "ALL"
      ? matched.slice(0, 8)
      : matched;
  }, [dateScopedOrders, search, locale, compact, statusFilter, callFilter, dateFilter]);

  // Only DELIVERED orders count toward money totals.
  const filteredRevenue = useMemo(() => sumRevenue(filtered), [filtered]);

  const readyToShipCount = useMemo(
    () => dateScopedOrders.filter((order) => canCreateShipment(order)).length,
    [dateScopedOrders],
  );

  const callConfirmedCount = useMemo(
    () => dateScopedOrders.filter((order) => (order.callOutcome ?? "NONE") === "CONFIRMED").length,
    [dateScopedOrders],
  );

  const notCalledCount = useMemo(
    () =>
      dateScopedOrders.filter(
        (order) => order.status === "PENDING" && (order.callOutcome ?? "NONE") === "NONE",
      ).length,
    [dateScopedOrders],
  );

  const statusConfirmedCount = useMemo(
    () => dateScopedOrders.filter((order) => order.status === "CONFIRMED").length,
    [dateScopedOrders],
  );

  const hasActiveFilters =
    statusFilter !== "ALL" ||
    callFilter !== "ALL" ||
    Boolean(search.trim()) ||
    hasActiveOrderDateFilter(dateFilter, dateFrom, dateTo);

  function statusLabel(status: OrderStatus) {
    const key = `orderStatus${status.charAt(0)}${status.slice(1).toLowerCase()}` as
      | "orderStatusPending"
      | "orderStatusConfirmed"
      | "orderStatusShipped"
      | "orderStatusDelivered"
      | "orderStatusCancelled"
      | "orderStatusReturned";
    return t(key);
  }

  function callLabel(outcome: CallOutcome | null | undefined) {
    switch (outcome) {
      case "CONFIRMED":
        return t("callOutcomeConfirmed");
      case "CALLBACK":
        return t("callOutcomeCallback");
      case "CANCELLED":
        return t("callOutcomeCancelled");
      case "NONE":
      default:
        return t("callOutcomeNone");
    }
  }

  function filterLabel(filter: OrderFilterKey) {
    const map: Record<OrderFilterKey, string> = {
      ALL: t("orderFilterAll"),
      PENDING: t("orderFilterPending"),
      CONFIRMED: t("orderFilterConfirmed"),
      READY_TO_SHIP: t("orderFilterReadyToShip"),
      SHIPPED: t("orderFilterShipped"),
      DELIVERED: t("orderFilterDelivered"),
      CANCELLED: t("orderFilterCancelled"),
      RETURNED: t("orderFilterReturned"),
    };
    return map[filter];
  }

  function callFilterLabel(filter: CallFilterKey) {
    const map: Record<CallFilterKey, string> = {
      ALL: t("callFilterAll"),
      NOT_CALLED: t("callFilterNotCalled"),
      CALL_CONFIRMED: t("callFilterConfirmed"),
      CALL_CALLBACK: t("callFilterCallback"),
      CALL_CANCELLED: t("callFilterCancelled"),
    };
    return map[filter];
  }

  function dateFilterLabel(filter: OrderDateFilterKey) {
    const map: Record<OrderDateFilterKey, string> = {
      ALL: t("orderDateFilterAll"),
      TODAY: t("orderDateFilterToday"),
      YESTERDAY: t("orderDateFilterYesterday"),
      LAST_7: t("orderDateFilterLast7"),
      LAST_30: t("orderDateFilterLast30"),
      THIS_MONTH: t("orderDateFilterThisMonth"),
      CUSTOM: t("orderDateFilterCustom"),
    };
    return map[filter];
  }

  function clearFilters() {
    setSearch("");
    setStatusFilter("ALL");
    setCallFilter("ALL");
    setDateFilter("ALL");
    setDateFrom("");
    setDateTo("");
  }

  function shippingLabel(order: OrderWithProduct) {
    if (order.status === "DELIVERED" && isOrderShipped(order)) {
      return t("orderShippingDelivered");
    }
    if (order.status === "RETURNED" && isOrderShipped(order)) {
      return t("orderShippingReturned");
    }
    if (order.status === "CANCELLED" && isOrderShipped(order)) {
      return t("orderShippingCancelled");
    }
    if (order.status === "SHIPPED" || isOrderShipped(order)) {
      return t("orderShippingInTransit");
    }
    if (isShippingReady(order)) return t("orderShippingReady");
    return t("orderShippingNotReady");
  }

  function shippingBadgeClass(order: OrderWithProduct) {
    if (order.status === "DELIVERED" && isOrderShipped(order)) {
      return "order-shipping-badge order-shipping-badge-delivered";
    }
    if (order.status === "RETURNED" && isOrderShipped(order)) {
      return "order-shipping-badge order-shipping-badge-returned";
    }
    if (order.status === "CANCELLED" && isOrderShipped(order)) {
      return "order-shipping-badge order-shipping-badge-cancelled";
    }
    if (isOrderShipped(order)) return "order-shipping-badge order-shipping-badge-sent";
    if (isShippingReady(order)) return "order-shipping-badge order-shipping-badge-ready";
    return "order-shipping-badge order-shipping-badge-missing";
  }

  function shippingBadgeIcon(order: OrderWithProduct) {
    if (order.status === "DELIVERED" && isOrderShipped(order)) return "task_alt";
    if (order.status === "RETURNED" && isOrderShipped(order)) return "undo";
    if (order.status === "CANCELLED" && isOrderShipped(order)) return "cancel";
    if (isOrderShipped(order)) return "local_shipping";
    if (isShippingReady(order)) return "local_shipping";
    return "location_off";
  }

  function confirmShip(order: Pick<OrderWithProduct, "customerName" | "city" | "totalPrice">) {
    return window.confirm(
      t("orderShipConfirm", {
        customer: order.customerName,
        city: order.city,
        amount: formatMad(order.totalPrice, locale),
      }),
    );
  }

  async function shipOrder(orderId: string) {
    const res = await fetch(`/api/orders/${orderId}/ship`, { method: "POST" });
    const data = (await res.json().catch(() => ({}))) as {
      error?: string;
      trackingID?: string;
    };
    if (!res.ok) {
      throw new Error(data.error || t("orderShipError"));
    }
    alert(t("orderShipSuccess", { tracking: data.trackingID ?? "" }));
    onChanged?.();
  }

  function handleCopyPhone(orderId: string, phone: string) {
    copyText(phone);
    setCopiedId(orderId);
    setTimeout(() => setCopiedId(null), 2000);
  }

  function openCreate() {
    setEditingId(null);
    setForm(emptyOrderForm(products));
    setModalOpen(true);
  }

  function openEdit(order: OrderWithProduct) {
    setEditingId(order.id);
    setForm(orderToForm(order, locale));
    setModalOpen(true);
  }

  function closeModal() {
    setModalOpen(false);
    setEditingId(null);
    setLastShippingSync(null);
    setRiskMessage(null);
  }

  async function saveOrder(id: string | null, payload: ReturnType<typeof buildPayload>) {
    const res = await fetch(id ? `/api/orders/${id}` : "/api/orders", {
      method: id ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(data.error || t("orderSaveError"));
    }
    return res.json() as Promise<OrderWithProduct>;
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await saveOrder(editingId, buildPayload(form));
      closeModal();
      onChanged?.();
    } catch (error) {
      alert(error instanceof Error ? error.message : t("orderSaveError"));
    } finally {
      setSaving(false);
    }
  }

  async function onCreateShipment() {
    if (!editingId || !editingOrder) return;
    if (!confirmShip(editingOrder)) return;
    setShipping(true);
    try {
      await saveOrder(editingId, buildPayload(form));
      await shipOrder(editingId);
      closeModal();
    } catch (error) {
      alert(error instanceof Error ? error.message : t("orderShipError"));
    } finally {
      setShipping(false);
    }
  }

  async function onSyncShippingStatus() {
    if (!editingId) return;
    setSyncingShipping(true);
    try {
      const res = await fetch(`/api/admin/shipping/${editingId}/sync`, { method: "POST" });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        applied?: boolean;
        toStatus?: string | null;
        shipping?: { normalizedStatus?: string; rawStatus?: string } | null;
        order?: OrderWithProduct;
      };
      if (!res.ok) {
        throw new Error(data.error || t("orderShippingSyncError"));
      }
      if (data.shipping?.normalizedStatus) {
        setLastShippingSync({
          normalizedStatus: data.shipping.normalizedStatus,
          rawStatus: data.shipping.rawStatus ?? data.shipping.normalizedStatus,
          applied: Boolean(data.applied),
          at: new Date().toISOString(),
        });
      }
      if (data.order?.status) {
        setForm((f) => ({ ...f, status: data.order!.status }));
      }
      onChanged?.();
      alert(
        data.applied ? t("orderShippingSyncApplied") : t("orderShippingSyncNoChange"),
      );
    } catch (error) {
      alert(error instanceof Error ? error.message : t("orderShippingSyncError"));
    } finally {
      setSyncingShipping(false);
    }
  }

  async function onQuickShip(order: OrderWithProduct) {
    if (!shippingConfigured) {
      alert(t("shippingNotConfigured"));
      return;
    }
    if (!confirmShip(order)) return;
    setShippingId(order.id);
    try {
      await shipOrder(order.id);
    } catch (error) {
      alert(error instanceof Error ? error.message : t("orderShipError"));
    } finally {
      setShippingId(null);
    }
  }

  async function onQuickConfirm(order: OrderWithProduct) {
    setConfirmingId(order.id);
    try {
      const res = await fetch(`/api/orders/${order.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerName: order.customerName,
          phone: order.phone,
          city: order.city,
          productId: order.productId,
          quantity: order.quantity,
          totalPrice: Number(order.totalPrice),
          lineItems: order.lineItems,
          status: "CONFIRMED",
          statusNote: order.statusNote,
          streetAddress: order.streetAddress,
          shippingComment: order.shippingComment,
          shippingDescription: order.shippingDescription,
          shippingNoOpen: order.shippingNoOpen,
        }),
      });
      if (!res.ok) {
        alert(t("orderSaveError"));
        return;
      }
      onChanged?.();
    } finally {
      setConfirmingId(null);
    }
  }

  async function onCheckRisk() {
    if (!form.phone.trim()) return;
    setRiskBusy(true);
    setRiskMessage(null);
    try {
      const res = await fetch(
        `/api/admin/shipping/risk?phone=${encodeURIComponent(form.phone.trim())}`,
      );
      const data = (await res.json()) as {
        risky?: boolean;
        returnedCount?: number;
        deliveredCount?: number;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || t("orderShippingRiskError"));
      setRiskMessage(
        data.risky
          ? t("orderShippingRisky", { count: data.returnedCount ?? 0 })
          : t("orderShippingSafe", { delivered: data.deliveredCount ?? 0 }),
      );
    } catch (error) {
      setRiskMessage(error instanceof Error ? error.message : t("orderShippingRiskError"));
    } finally {
      setRiskBusy(false);
    }
  }

  async function onRetryMetaPurchase() {
    if (!editingId) return;
    setRetryMetaBusy(true);
    try {
      const res = await fetch("/api/admin/meta-events/retry", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId: editingId, eventName: "Purchase" }),
      });
      const json = (await res.json()) as { error?: string; results?: Array<{ result: string }> };
      if (!res.ok) {
        alert(json.error ?? t("metaFunnelRetryError"));
        return;
      }
      const result = json.results?.[0]?.result;
      if (result === "sent") {
        alert(t("metaFunnelRetrySent"));
      } else if (result === "failed") {
        alert(t("metaFunnelRetryFailed"));
      } else {
        alert(t("metaFunnelRetryNoop"));
      }
      onChanged?.();
    } catch {
      alert(t("metaFunnelRetryError"));
    } finally {
      setRetryMetaBusy(false);
    }
  }

  async function onDelete(order: OrderWithProduct) {
    if (!window.confirm(t("orderDeleteConfirm", { name: order.customerName }))) return;
    setDeletingId(order.id);
    try {
      const res = await fetch(`/api/orders/${order.id}`, { method: "DELETE" });
      if (!res.ok) {
        alert(t("orderDeleteError"));
        return;
      }
      onChanged?.();
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <section className="admin-section">
      <div className="admin-section-head">
        <div>
          <h2 className="admin-section-title">{compact ? t("recentActivity") : t("orders")}</h2>
          {!compact ? (
            <p className="admin-section-subtitle">{t("ordersSubtitle", { count: orders.length })}</p>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!compact ? (
            <>
              <button
                type="button"
                className="admin-btn-ghost !flex-none"
                disabled={!shippingConfigured || syncingOpen}
                onClick={() => void syncOpenShipments({ force: true })}
              >
                <MaterialIcon name="sync" className="!text-lg" />
                {syncingOpen ? t("orderShippingSyncing") : t("orderShippingSyncOpen")}
              </button>
              <button
                type="button"
                className="admin-btn-primary"
                onClick={openCreate}
                disabled={products.length === 0}
              >
                <MaterialIcon name="add" className="!text-lg" />
                {t("addOrder")}
              </button>
            </>
          ) : (
            <div className="admin-search-wrap">
              <MaterialIcon name="search" className="admin-search-icon" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t("searchPlaceholder")}
                className="admin-search-input"
              />
            </div>
          )}
        </div>
      </div>

      {!compact ? (
        <div className="mb-4">
          <AdminMetaFunnelPanel onChanged={onChanged} />
        </div>
      ) : null}

      {!compact ? (
        <div className="orders-toolbar">
          <div className="orders-kpi-grid">
            <div className="orders-kpi-card">
              <strong>{filtered.length}</strong>
              <span>{t("orderFilteredCount")}</span>
            </div>
            <div className="orders-kpi-card">
              <strong className="brand-gold-text">{formatMad(filteredRevenue, locale)}</strong>
              <span>{t("orderFilteredRevenue")}</span>
            </div>
            <div className="orders-kpi-card orders-kpi-card-accent">
              <strong>{readyToShipCount}</strong>
              <span>{t("orderReadyToShipCount")}</span>
            </div>
            <div className="orders-kpi-card orders-kpi-card-call">
              <strong>{callConfirmedCount}</strong>
              <span>{t("kpiCallConfirmed")}</span>
            </div>
            <div className="orders-kpi-card orders-kpi-card-pending-call">
              <strong>{notCalledCount}</strong>
              <span>{t("kpiNotCalled")}</span>
            </div>
            <div className="orders-kpi-card">
              <strong>{statusConfirmedCount}</strong>
              <span>{t("kpiStatusConfirmed")}</span>
            </div>
          </div>

          <div className="orders-filter-panel">
            <div className="admin-search-wrap w-full max-w-none">
              <MaterialIcon name="search" className="admin-search-icon" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t("searchPlaceholder")}
                className="admin-search-input w-full"
              />
            </div>

            <div>
              <p className="orders-filter-section-label">
                <MaterialIcon name="calendar_month" className="!text-sm" />
                {t("orderDateLabel")}
              </p>
              <div className="orders-date-row delivery-filter-row">
                {ORDER_DATE_FILTER_KEYS.map((filter) => (
                  <button
                    key={filter}
                    type="button"
                    className={dateFilter === filter ? "delivery-filter-active" : ""}
                    onClick={() => setDateFilter(filter)}
                  >
                    {dateFilterLabel(filter)}
                  </button>
                ))}
              </div>
              {dateFilter === "CUSTOM" ? (
                <div className="orders-date-inputs">
                  <label className="orders-date-field">
                    <span>{t("orderDateFrom")}</span>
                    <input
                      type="date"
                      value={dateFrom}
                      onChange={(e) => setDateFrom(e.target.value)}
                    />
                  </label>
                  <label className="orders-date-field">
                    <span>{t("orderDateTo")}</span>
                    <input
                      type="date"
                      value={dateTo}
                      min={dateFrom || undefined}
                      onChange={(e) => setDateTo(e.target.value)}
                    />
                  </label>
                </div>
              ) : null}
            </div>

            <div>
              <p className="orders-filter-section-label">
                <MaterialIcon name="filter_list" className="!text-sm" />
                {t("orderStatusLabel")}
              </p>
              <div className="delivery-filter-row orders-status-filters">
                {FILTER_KEYS.map((filter) => (
                  <button
                    key={filter}
                    type="button"
                    className={statusFilter === filter ? "delivery-filter-active" : ""}
                    onClick={() => setStatusFilter(filter)}
                  >
                    {filterLabel(filter)}
                    {filterCounts[filter] > 0 ? <span>{filterCounts[filter]}</span> : null}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <p className="orders-filter-section-label">
                <MaterialIcon name="phone_in_talk" className="!text-sm" />
                {t("callFilterLabel")}
              </p>
              <div className="delivery-filter-row orders-status-filters">
                {CALL_FILTER_KEYS.map((filter) => (
                  <button
                    key={filter}
                    type="button"
                    className={callFilter === filter ? "delivery-filter-active" : ""}
                    onClick={() => setCallFilter(filter)}
                  >
                    {callFilterLabel(filter)}
                    {callFilterCounts[filter] > 0 ? <span>{callFilterCounts[filter]}</span> : null}
                  </button>
                ))}
              </div>
              <p className="mt-2 text-xs text-on-surface-variant">
                {t("callFilterHint", {
                  awaiting: callFilterCounts.NOT_CALLED,
                  confirmed: callFilterCounts.CALL_CONFIRMED,
                  callback: callFilterCounts.CALL_CALLBACK,
                })}
              </p>
            </div>

            <div className="orders-filter-actions">
              <p className="orders-filter-summary">
                {t("orderFilteredSummary", {
                  count: filtered.length,
                  total: formatMad(filteredRevenue, locale),
                })}
              </p>
              {hasActiveFilters ? (
                <button type="button" className="orders-clear-btn" onClick={clearFilters}>
                  <MaterialIcon name="restart_alt" className="!text-sm" />
                  {t("orderClearFilters")}
                </button>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {filtered.length === 0 ? (
        <AdminEmptyState
          icon="receipt_long"
          title={hasActiveFilters ? t("noSearchResults") : t("noOrders")}
          description={hasActiveFilters ? undefined : t("noOrdersHint")}
        />
      ) : (
        <>
          <div className="admin-table-wrap orders-table-wrap hidden md:block">
            <table className="admin-table">
              <thead>
                <tr>
                  {!compact ? <th>{t("customer")}</th> : <th>{t("orderId")}</th>}
                  {!compact ? <th>{t("orderStatusLabel")}</th> : null}
                  {!compact ? <th>{t("callColumn")}</th> : null}
                  {!compact ? <th>{t("orderShippingColumn")}</th> : null}
                  <th>{t("product")}</th>
                  {!compact ? <th>{t("phone")}</th> : null}
                  {!compact ? <th>{t("city")}</th> : null}
                  <th>{t("quantityLabel")}</th>
                  <th>{t("lineItemsLabel")}</th>
                  <th>{t("amount")}</th>
                  <th>{t("date")}</th>
                  {!compact ? <th>{t("actions")}</th> : null}
                </tr>
              </thead>
              <tbody>
                {filtered.map((order) => {
                  const { name } = getLocalizedProductFields(order.product, locale);
                  const readyToShip = shippingConfigured && canCreateShipment(order);
                  const tracking = orderTrackingId(order);
                  const whatsappHref = whatsappHrefForPhone(order.phone);
                  return (
                    <tr key={order.id} className={readyToShip ? "order-row-ready-ship" : undefined}>
                      <td className="font-medium">
                        {compact ? (
                          <span className="font-mono text-xs text-on-surface-variant">
                            {order.id.slice(0, 8)}
                          </span>
                        ) : (
                          order.customerName
                        )}
                      </td>
                      {!compact ? (
                        <td>
                          <span
                            className={`inline-flex rounded-full px-2 py-1 text-xs font-semibold ${orderStatusTone(order.status)}`}
                          >
                            {statusLabel(order.status)}
                          </span>
                        </td>
                      ) : null}
                      {!compact ? (
                        <td>
                          <div className="flex flex-col gap-1">
                            <span
                              className={`inline-flex w-fit rounded-full px-2 py-1 text-xs font-semibold ${callOutcomeTone(order.callOutcome)}`}
                            >
                              {callLabel(order.callOutcome)}
                            </span>
                            {order.calledByEmail ? (
                              <span className="text-[11px] text-on-surface-variant truncate max-w-[140px]" title={order.calledByEmail}>
                                {order.calledByEmail}
                              </span>
                            ) : null}
                          </div>
                        </td>
                      ) : null}
                      {!compact ? (
                        <td className="text-xs text-on-surface-variant">
                          <span className={shippingBadgeClass(order)}>
                            <MaterialIcon name={shippingBadgeIcon(order)} className="!text-sm" />
                            {shippingLabel(order)}
                          </span>
                          {tracking ? (
                            <button
                              type="button"
                              className="admin-copy-link mt-1 block font-mono"
                              onClick={() => handleCopyPhone(order.id, tracking)}
                            >
                              {tracking}
                            </button>
                          ) : null}
                        </td>
                      ) : null}
                      <td>{name}</td>
                      {!compact ? (
                        <td>
                          <div className="order-phone-cell">
                            <button
                              type="button"
                              className="admin-copy-link"
                              onClick={() => handleCopyPhone(order.id, order.phone)}
                            >
                              {order.phone}
                              <MaterialIcon
                                name={copiedId === order.id ? "check" : "content_copy"}
                                className="!text-sm"
                              />
                            </button>
                            {whatsappHref ? (
                              <a
                                href={whatsappHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="order-whatsapp-btn"
                                aria-label={t("orderWhatsAppAria", { name: order.customerName })}
                                title={t("orderWhatsApp")}
                              >
                                <WhatsAppGlyph className="order-whatsapp-icon" />
                              </a>
                            ) : null}
                          </div>
                        </td>
                      ) : null}
                      {!compact ? <td>{order.city}</td> : null}
                      <td>
                        <span className="admin-qty-badge">{order.quantity}</span>
                      </td>
                      <td className="max-w-[240px]">
                        <AdminLineItems items={order.lineItems} />
                      </td>
                      <td className="font-semibold brand-gold-text whitespace-nowrap">
                        {formatMad(order.totalPrice, locale)}
                      </td>
                      <td className="whitespace-nowrap text-on-surface-variant text-xs">
                        {new Date(order.createdAt).toLocaleString(locale, {
                          dateStyle: "short",
                          timeStyle: "short",
                        })}
                      </td>
                      {!compact ? (
                        <td className="order-actions-cell">
                          <div className="order-actions-row">
                            {readyToShip ? (
                              <button
                                type="button"
                                className="order-ship-btn order-ship-btn-compact"
                                disabled={shippingId === order.id}
                                onClick={() => void onQuickShip(order)}
                              >
                                <MaterialIcon name="rocket_launch" className="!text-base" />
                                <span className="order-ship-btn-label">
                                  {shippingId === order.id ? t("orderSending") : t("orderSendNow")}
                                </span>
                              </button>
                            ) : null}
                            {order.status === "PENDING" ? (
                              <button
                                type="button"
                                className="admin-icon-btn"
                                aria-label={t("orderConfirm")}
                                disabled={confirmingId === order.id}
                                onClick={() => void onQuickConfirm(order)}
                              >
                                <MaterialIcon name="check_circle" className="!text-lg" />
                              </button>
                            ) : null}
                            <button
                              type="button"
                              className="admin-icon-btn"
                              aria-label={t("edit")}
                              onClick={() => openEdit(order)}
                            >
                              <MaterialIcon name="edit" className="!text-lg" />
                            </button>
                            <button
                              type="button"
                              className="admin-icon-btn"
                              aria-label={t("delete")}
                              disabled={deletingId === order.id}
                              onClick={() => void onDelete(order)}
                            >
                              <MaterialIcon name="delete" className="!text-lg" />
                            </button>
                          </div>
                        </td>
                      ) : null}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex flex-col gap-3 md:hidden orders-mobile-list">
            {filtered.map((order) => {
              const { name } = getLocalizedProductFields(order.product, locale);
              const readyToShip = shippingConfigured && canCreateShipment(order);
              const tracking = orderTrackingId(order);
              const whatsappHref = whatsappHrefForPhone(order.phone);
              return (
                <article key={order.id} className={`admin-order-card${readyToShip ? " order-row-ready-ship" : ""}`}>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-medium text-on-surface">{order.customerName}</p>
                      <p className="mt-0.5 text-sm text-on-surface-variant">{name}</p>
                      {!compact ? (
                        <div className="mt-2 flex flex-wrap gap-2">
                          <span
                            className={`inline-flex rounded-full px-2 py-1 text-[10px] font-semibold ${orderStatusTone(order.status)}`}
                          >
                            {statusLabel(order.status)}
                          </span>
                          <span
                            className={`inline-flex rounded-full px-2 py-1 text-[10px] font-semibold ${callOutcomeTone(order.callOutcome)}`}
                          >
                            {callLabel(order.callOutcome)}
                          </span>
                          <span className={shippingBadgeClass(order)}>
                            <MaterialIcon name={shippingBadgeIcon(order)} className="!text-sm" />
                            {shippingLabel(order)}
                          </span>
                        </div>
                      ) : null}
                    </div>
                    <p className="font-headline text-lg brand-gold-text">
                      {formatMad(order.totalPrice, locale)}
                    </p>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2 text-xs text-on-surface-variant">
                    <span className="admin-meta-pill">
                      <MaterialIcon name="call" className="!text-sm" />
                      <button type="button" onClick={() => handleCopyPhone(order.id, order.phone)}>
                        {order.phone}
                      </button>
                    </span>
                    {whatsappHref ? (
                      <a
                        href={whatsappHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="admin-meta-pill order-whatsapp-pill"
                        aria-label={t("orderWhatsAppAria", { name: order.customerName })}
                      >
                        <WhatsAppGlyph className="order-whatsapp-icon" />
                        {t("orderWhatsApp")}
                      </a>
                    ) : null}
                    <span className="admin-meta-pill">
                      <MaterialIcon name="location_on" className="!text-sm" />
                      {order.city}
                    </span>
                    <span className="admin-meta-pill">
                      <MaterialIcon name="inventory_2" className="!text-sm" />
                      ×{order.quantity}
                    </span>
                    {tracking ? (
                      <span className="admin-meta-pill font-mono">
                        {tracking}
                      </span>
                    ) : null}
                  </div>
                  <div className="mt-3">
                    <AdminLineItems items={order.lineItems} />
                  </div>
                  <div className="order-card-footer">
                    <p className="order-card-date">
                      {new Date(order.createdAt).toLocaleString(locale)}
                    </p>
                    {!compact ? (
                      <div className="order-card-actions">
                        {readyToShip ? (
                          <button
                            type="button"
                            className="order-ship-btn order-ship-btn-mobile"
                            disabled={shippingId === order.id}
                            onClick={() => void onQuickShip(order)}
                          >
                            <MaterialIcon name="rocket_launch" className="!text-base" />
                            {shippingId === order.id ? t("orderSending") : t("orderSendNow")}
                          </button>
                        ) : null}
                        <div className="order-card-secondary-actions">
                          {order.status === "PENDING" ? (
                            <button
                              type="button"
                              className="admin-btn-ghost"
                              disabled={confirmingId === order.id}
                              onClick={() => void onQuickConfirm(order)}
                            >
                              {t("orderConfirm")}
                            </button>
                          ) : null}
                          <button type="button" className="admin-btn-ghost" onClick={() => openEdit(order)}>
                            {t("edit")}
                          </button>
                          <button
                            type="button"
                            className="admin-btn-danger"
                            disabled={deletingId === order.id}
                            onClick={() => void onDelete(order)}
                          >
                            {t("delete")}
                          </button>
                        </div>
                      </div>
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>
        </>
      )}

      {!compact ? (
        <AdminOrderModal
          open={modalOpen}
          editingId={editingId}
          products={products}
          form={form}
          setForm={setForm}
          saving={saving}
          shipping={shipping}
          shippingConfigured={shippingConfigured}
          shippingTrackingId={orderTrackingId(editingOrder ?? {})}
          onClose={closeModal}
          onSubmit={(e) => void onSubmit(e)}
          onCreateShipment={() => void onCreateShipment()}
          onSyncShippingStatus={() => void onSyncShippingStatus()}
          syncingShipping={syncingShipping}
          lastShippingSync={lastShippingSync}
          metaEventLogs={editingOrder?.metaEventLogs}
          onRetryMetaPurchase={editingId ? () => void onRetryMetaPurchase() : undefined}
          retryMetaBusy={retryMetaBusy}
          cities={cities}
          onCheckRisk={() => void onCheckRisk()}
          riskMessage={riskMessage}
          riskBusy={riskBusy}
        />
      ) : null}
    </section>
  );
}
