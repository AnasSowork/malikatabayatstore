"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { BrandLogo } from "@/components/BrandLogo";
import { MaterialIcon } from "@/components/MaterialIcon";
import type { OrderWithProduct } from "@/components/admin/types";
import { getLocalizedProductFields, type AppLocale } from "@/lib/product-i18n";
import {
  CALL_FILTER_KEYS,
  callOutcomeTone,
  matchesCallFilter,
  type CallFilterKey,
} from "@/lib/call-outcome";
import {
  isOrderShipped,
  isShippingReady,
  matchesOrderFilter,
  orderStatusTone,
  type OrderFilterKey,
} from "@/lib/order-status";
import type { CallOutcome, OrderStatus } from "@prisma/client";

const STATUS_FILTERS: OrderFilterKey[] = [
  "ALL",
  "PENDING",
  "CONFIRMED",
  "READY_TO_SHIP",
  "SHIPPED",
  "DELIVERED",
  "CANCELLED",
  "RETURNED",
];

function productLabel(order: OrderWithProduct, locale: AppLocale): string {
  const fallback = getLocalizedProductFields(order.product, locale).name;
  if (order.lineItems?.length) {
    const parts = order.lineItems.map((item) => {
      const name = item.productName?.trim() || fallback;
      const detail = [item.size, item.color].filter(Boolean).join(", ");
      return detail ? `${name} (${detail})` : name;
    });
    const qty = order.quantity > 1 ? ` x${order.quantity}` : "";
    return `${parts.join(", ")}${qty}`;
  }
  const qty = order.quantity > 1 ? ` x${order.quantity}` : "";
  const color = order.selectedColor ? `, ${order.selectedColor}` : "";
  return `${fallback}${qty}${color}`;
}

function startOfDay(d = new Date()) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

function startOfMonth(d = new Date()) {
  return new Date(d.getFullYear(), d.getMonth(), 1, 0, 0, 0, 0);
}

function statusEventAt(order: OrderWithProduct): Date {
  return new Date(order.statusUpdatedAt || order.updatedAt || order.createdAt);
}

export function TrackingDashboard() {
  const t = useTranslations("trackingDesk");
  const ta = useTranslations("admin");
  const brand = useTranslations("brand");
  const locale = useLocale() as AppLocale;

  const [orders, setOrders] = useState<OrderWithProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<OrderFilterKey>("ALL");
  const [callFilter, setCallFilter] = useState<CallFilterKey>("ALL");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const load = useCallback(async (soft = false) => {
    if (soft) setRefreshing(true);
    else setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/orders");
      if (!res.ok) throw new Error(t("loadError"));
      const data = (await res.json()) as OrderWithProduct[];
      setOrders(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("loadError"));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const id = window.setInterval(() => void load(true), 60000);
    return () => window.clearInterval(id);
  }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((order) => {
      if (!matchesOrderFilter(order, statusFilter)) return false;
      if (!matchesCallFilter(order, callFilter)) return false;
      if (!q) return true;
      const hay = [order.customerName, order.city, productLabel(order, locale)]
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [orders, search, statusFilter, callFilter, locale]);

  const selected = useMemo(
    () => filtered.find((o) => o.id === selectedId) ?? filtered[0] ?? null,
    [filtered, selectedId],
  );

  useEffect(() => {
    if (selected && selected.id !== selectedId) {
      setSelectedId(selected.id);
    }
  }, [selected, selectedId]);

  const stats = useMemo(() => {
    const today = startOfDay();
    const month = startOfMonth();

    const total = orders.length;
    const pending = orders.filter((o) => o.status === "PENDING").length;
    const confirmed = orders.filter((o) => o.status === "CONFIRMED").length;
    const shipped = orders.filter(
      (o) => o.status === "SHIPPED" || isOrderShipped(o),
    ).length;
    const delivered = orders.filter((o) => o.status === "DELIVERED").length;
    const cancelled = orders.filter((o) => o.status === "CANCELLED").length;
    const returned = orders.filter((o) => o.status === "RETURNED").length;
    const callConfirmed = orders.filter((o) => (o.callOutcome ?? "NONE") === "CONFIRMED").length;
    const notCalled = orders.filter(
      (o) => o.status === "PENDING" && (o.callOutcome ?? "NONE") === "NONE",
    ).length;
    const readyToShip = orders.filter(
      (o) =>
        (o.status === "CONFIRMED" || o.status === "PENDING") &&
        isShippingReady(o) &&
        !isOrderShipped(o),
    ).length;

    const deliveredToday = orders.filter(
      (o) => o.status === "DELIVERED" && statusEventAt(o) >= today,
    ).length;
    const deliveredMonth = orders.filter(
      (o) => o.status === "DELIVERED" && statusEventAt(o) >= month,
    ).length;
    const returnedToday = orders.filter(
      (o) => o.status === "RETURNED" && statusEventAt(o) >= today,
    ).length;
    const returnedMonth = orders.filter(
      (o) => o.status === "RETURNED" && statusEventAt(o) >= month,
    ).length;

    return {
      total,
      pending,
      confirmed,
      shipped,
      delivered,
      cancelled,
      returned,
      callConfirmed,
      notCalled,
      readyToShip,
      deliveredToday,
      deliveredMonth,
      returnedToday,
      returnedMonth,
    };
  }, [orders]);

  function statusLabel(status: OrderStatus) {
    switch (status) {
      case "PENDING":
        return ta("orderStatusPending");
      case "CONFIRMED":
        return ta("orderStatusConfirmed");
      case "SHIPPED":
        return ta("orderStatusShipped");
      case "DELIVERED":
        return ta("orderStatusDelivered");
      case "CANCELLED":
        return ta("orderStatusCancelled");
      case "RETURNED":
        return ta("orderStatusReturned");
      default:
        return status;
    }
  }

  function callLabel(outcome: CallOutcome | null | undefined) {
    switch (outcome) {
      case "CONFIRMED":
        return ta("callOutcomeConfirmed");
      case "CALLBACK":
        return ta("callOutcomeCallback");
      case "CANCELLED":
        return ta("callOutcomeCancelled");
      default:
        return ta("callOutcomeNone");
    }
  }

  function callFilterLabel(key: CallFilterKey) {
    switch (key) {
      case "NOT_CALLED":
        return ta("callFilterNotCalled");
      case "CALL_CONFIRMED":
        return ta("callFilterConfirmed");
      case "CALL_CALLBACK":
        return ta("callFilterCallback");
      case "CALL_CANCELLED":
        return ta("callFilterCancelled");
      default:
        return ta("callFilterAll");
    }
  }

  function statusFilterLabel(key: OrderFilterKey) {
    switch (key) {
      case "PENDING":
        return ta("orderFilterPending");
      case "CONFIRMED":
        return ta("orderFilterConfirmed");
      case "READY_TO_SHIP":
        return ta("orderFilterReadyToShip");
      case "SHIPPED":
        return ta("orderFilterShipped");
      case "DELIVERED":
        return ta("orderFilterDelivered");
      case "CANCELLED":
        return ta("orderFilterCancelled");
      case "RETURNED":
        return ta("orderFilterReturned");
      default:
        return ta("orderFilterAll");
    }
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.href = "/admin/login";
  }

  return (
    <div className="trackingdesk">
      <aside className="trackingdesk-sidebar" aria-label={t("sidebarLabel")}>
        <LinkBrand brandName={brand("name")} />
        <p className="trackingdesk-eyebrow">{t("eyebrow")}</p>
        <h1 className="trackingdesk-sidebar-title">{t("title")}</h1>
        <p className="trackingdesk-readonly">{t("readOnlyBadge")}</p>

        <div className="trackingdesk-stats">
          <div className="trackingdesk-stat">
            <span>{t("statTotal")}</span>
            <strong>{stats.total}</strong>
          </div>
          <div className="trackingdesk-stat">
            <span>{t("statDeliveredToday")}</span>
            <strong>{stats.deliveredToday}</strong>
          </div>
          <div className="trackingdesk-stat">
            <span>{t("statReturnedToday")}</span>
            <strong>{stats.returnedToday}</strong>
          </div>
          <div className="trackingdesk-stat">
            <span>{t("statDeliveredMonth")}</span>
            <strong>{stats.deliveredMonth}</strong>
          </div>
          <div className="trackingdesk-stat">
            <span>{t("statReturnedMonth")}</span>
            <strong>{stats.returnedMonth}</strong>
          </div>
        </div>

        <div className="trackingdesk-sidebar-footer">
          <button type="button" className="trackingdesk-ghost-btn" onClick={() => void load(true)} disabled={refreshing}>
            <MaterialIcon name="refresh" className={`!text-lg ${refreshing ? "animate-spin" : ""}`} />
            {t("refresh")}
          </button>
          <button type="button" className="trackingdesk-ghost-btn trackingdesk-ghost-btn-muted" onClick={() => void logout()}>
            <MaterialIcon name="logout" className="!text-lg" />
            {t("logout")}
          </button>
        </div>
      </aside>

      <main className="trackingdesk-main">
        <header className="trackingdesk-header">
          <div>
            <p className="trackingdesk-eyebrow">{t("eyebrow")}</p>
            <h2 className="trackingdesk-title">{t("title")}</h2>
            <p className="trackingdesk-subtitle">{t("subtitle")}</p>
          </div>
          <div className="trackingdesk-header-actions">
            <button type="button" className="trackingdesk-icon-btn lg:hidden" onClick={() => void load(true)} title={t("refresh")}>
              <MaterialIcon name="refresh" className={`!text-xl ${refreshing ? "animate-spin" : ""}`} />
            </button>
            <button type="button" className="trackingdesk-icon-btn lg:hidden" onClick={() => void logout()} title={t("logout")}>
              <MaterialIcon name="logout" className="!text-xl" />
            </button>
          </div>
        </header>

        <div className="trackingdesk-kpi-stack">
          <div className="orders-kpi-grid trackingdesk-kpis trackingdesk-kpis-overview" aria-label={t("kpiOverview")}>
            <div className="orders-kpi-card">
              <strong>{stats.total}</strong>
              <span>{t("statTotal")}</span>
            </div>
            <div className="orders-kpi-card orders-kpi-card-pending-call">
              <strong>{stats.notCalled}</strong>
              <span>{t("statNotCalled")}</span>
            </div>
            <div className="orders-kpi-card orders-kpi-card-call">
              <strong>{stats.callConfirmed}</strong>
              <span>{t("statCallConfirmed")}</span>
            </div>
            <div className="orders-kpi-card orders-kpi-card-accent">
              <strong>{stats.readyToShip}</strong>
              <span>{t("statReadyToShip")}</span>
            </div>
            <div className="orders-kpi-card">
              <strong>{stats.confirmed}</strong>
              <span>{t("statConfirmed")}</span>
            </div>
            <div className="orders-kpi-card">
              <strong>{stats.shipped}</strong>
              <span>{t("statShipped")}</span>
            </div>
            <div className="orders-kpi-card">
              <strong>{stats.cancelled}</strong>
              <span>{t("statCancelled")}</span>
            </div>
            <div className="orders-kpi-card">
              <strong>{filtered.length}</strong>
              <span>{t("statShowing")}</span>
            </div>
          </div>

          <div className="orders-kpi-grid trackingdesk-kpis trackingdesk-kpis-outcomes" aria-label={t("kpiOutcomes")}>
            <div className="orders-kpi-card orders-kpi-card-call">
              <strong>{stats.deliveredToday}</strong>
              <span>{t("statDeliveredToday")}</span>
            </div>
            <div className="orders-kpi-card orders-kpi-card-call">
              <strong>{stats.deliveredMonth}</strong>
              <span>{t("statDeliveredMonth")}</span>
            </div>
            <div className="orders-kpi-card orders-kpi-card-pending-call">
              <strong>{stats.returnedToday}</strong>
              <span>{t("statReturnedToday")}</span>
            </div>
            <div className="orders-kpi-card orders-kpi-card-pending-call">
              <strong>{stats.returnedMonth}</strong>
              <span>{t("statReturnedMonth")}</span>
            </div>
          </div>
        </div>

        <div className="trackingdesk-toolbar">
          <label className="trackingdesk-search">
            <MaterialIcon name="search" className="!text-xl" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("searchPlaceholder")}
              type="search"
            />
          </label>
          <div className="trackingdesk-filters" role="group" aria-label={t("statusFilters")}>
            {STATUS_FILTERS.map((key) => (
              <button
                key={key}
                type="button"
                className={`trackingdesk-chip ${statusFilter === key ? "is-active" : ""}`}
                onClick={() => setStatusFilter(key)}
              >
                {statusFilterLabel(key)}
              </button>
            ))}
          </div>
          <div className="trackingdesk-filters" role="group" aria-label={t("callFilters")}>
            {CALL_FILTER_KEYS.map((key) => (
              <button
                key={key}
                type="button"
                className={`trackingdesk-chip trackingdesk-chip-call ${callFilter === key ? "is-active" : ""}`}
                onClick={() => setCallFilter(key)}
              >
                {callFilterLabel(key)}
              </button>
            ))}
          </div>
        </div>

        {error ? <p className="trackingdesk-error">{error}</p> : null}

        {loading ? (
          <p className="trackingdesk-empty">{t("loading")}</p>
        ) : filtered.length === 0 ? (
          <p className="trackingdesk-empty">{t("empty")}</p>
        ) : (
          <div className="trackingdesk-layout">
            <ul className="trackingdesk-list">
              {filtered.map((order) => {
                const active = selected?.id === order.id;
                return (
                  <li key={order.id}>
                    <button
                      type="button"
                      className={`trackingdesk-card ${active ? "is-active" : ""}`}
                      onClick={() => setSelectedId(order.id)}
                    >
                      <div className="trackingdesk-card-top">
                        <strong>{order.customerName}</strong>
                        <span className="trackingdesk-card-city">{order.city}</span>
                      </div>
                      <p className="trackingdesk-card-product">{productLabel(order, locale)}</p>
                      <div className="trackingdesk-card-badges">
                        <span className={`trackingdesk-badge ${orderStatusTone(order.status)}`}>
                          {statusLabel(order.status)}
                        </span>
                        <span className={`trackingdesk-badge ${callOutcomeTone(order.callOutcome)}`}>
                          {callLabel(order.callOutcome)}
                        </span>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>

            {selected ? (
              <article className="trackingdesk-detail">
                <div className="trackingdesk-detail-head">
                  <div>
                    <h3>{selected.customerName}</h3>
                    <p>{selected.city}</p>
                  </div>
                  <div className="trackingdesk-card-badges">
                    <span className={`trackingdesk-badge ${orderStatusTone(selected.status)}`}>
                      {statusLabel(selected.status)}
                    </span>
                    <span className={`trackingdesk-badge ${callOutcomeTone(selected.callOutcome)}`}>
                      {callLabel(selected.callOutcome)}
                    </span>
                  </div>
                </div>

                <dl className="trackingdesk-dl">
                  <div>
                    <dt>{t("city")}</dt>
                    <dd>{selected.city}</dd>
                  </div>
                  <div>
                    <dt>{t("product")}</dt>
                    <dd>{productLabel(selected, locale)}</dd>
                  </div>
                </dl>

                <p className="trackingdesk-hint">{t("viewOnlyHint")}</p>
              </article>
            ) : null}
          </div>
        )}
      </main>
    </div>
  );
}

function LinkBrand({ brandName }: { brandName: string }) {
  return (
    <a href="/" className="trackingdesk-logo">
      <BrandLogo height={40} variant="dark" alt={brandName} />
    </a>
  );
}
