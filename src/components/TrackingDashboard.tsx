"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { BrandLogo } from "@/components/BrandLogo";
import { MaterialIcon } from "@/components/MaterialIcon";
import type { OrderWithProduct } from "@/components/admin/types";
import { formatMad } from "@/lib/format-price";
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
import { sumRevenue } from "@/lib/order-financial";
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

function whatsappHref(phone: string): string | null {
  const digits = phone.replace(/\D/g, "");
  let intl = digits;
  if (/^0[5-7]\d{8}$/.test(digits)) intl = `212${digits.slice(1)}`;
  else if (/^212[5-7]\d{8}$/.test(digits)) intl = digits;
  else return null;
  return `https://wa.me/${intl}`;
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
      const hay = [
        order.customerName,
        order.phone,
        order.city,
        order.streetAddress ?? "",
        order.shippingTrackingId ?? "",
        productLabel(order, locale),
      ]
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
    const total = orders.length;
    const pending = orders.filter((o) => o.status === "PENDING").length;
    const confirmed = orders.filter((o) => o.status === "CONFIRMED").length;
    const shipped = orders.filter(
      (o) => o.status === "SHIPPED" || isOrderShipped(o),
    ).length;
    const delivered = orders.filter((o) => o.status === "DELIVERED").length;
    const cancelled = orders.filter((o) => o.status === "CANCELLED").length;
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
    const revenue = sumRevenue(orders);
    return {
      total,
      pending,
      confirmed,
      shipped,
      delivered,
      cancelled,
      callConfirmed,
      notCalled,
      readyToShip,
      revenue,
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

  const wa = selected ? whatsappHref(selected.phone) : null;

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
            <span>{t("statNotCalled")}</span>
            <strong>{stats.notCalled}</strong>
          </div>
          <div className="trackingdesk-stat">
            <span>{t("statCallConfirmed")}</span>
            <strong>{stats.callConfirmed}</strong>
          </div>
          <div className="trackingdesk-stat">
            <span>{t("statReadyToShip")}</span>
            <strong>{stats.readyToShip}</strong>
          </div>
          <div className="trackingdesk-stat">
            <span>{t("statShipped")}</span>
            <strong>{stats.shipped}</strong>
          </div>
          <div className="trackingdesk-stat">
            <span>{t("statDelivered")}</span>
            <strong>{stats.delivered}</strong>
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

        <div className="orders-kpi-grid trackingdesk-kpis" aria-label={t("title")}>
          <div className="orders-kpi-card">
            <strong>{stats.total}</strong>
            <span>{t("statTotal")}</span>
          </div>
          <div className="orders-kpi-card">
            <strong>{filtered.length}</strong>
            <span>{t("statShowing")}</span>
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
            <strong>{stats.delivered}</strong>
            <span>{t("statDelivered")}</span>
          </div>
          <div className="orders-kpi-card">
            <strong>{stats.cancelled}</strong>
            <span>{t("statCancelled")}</span>
          </div>
          <div className="orders-kpi-card">
            <strong className="brand-gold-text">{formatMad(stats.revenue, locale)}</strong>
            <span>{t("statRevenue")}</span>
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
                        <span>{formatMad(Number(order.totalPrice), locale)}</span>
                      </div>
                      <p className="trackingdesk-card-meta">
                        {order.phone}, {order.city}
                      </p>
                      <p className="trackingdesk-card-product">{productLabel(order, locale)}</p>
                      <div className="trackingdesk-card-badges">
                        <span className={`trackingdesk-badge ${orderStatusTone(order.status)}`}>
                          {statusLabel(order.status)}
                        </span>
                        <span className={`trackingdesk-badge ${callOutcomeTone(order.callOutcome)}`}>
                          {callLabel(order.callOutcome)}
                        </span>
                      </div>
                      {order.shippingTrackingId ? (
                        <p className="trackingdesk-tracking-id">
                          <MaterialIcon name="local_shipping" className="!text-base" />
                          {order.shippingTrackingId}
                        </p>
                      ) : null}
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
                    <p>
                      {new Date(selected.createdAt).toLocaleString(locale, {
                        dateStyle: "medium",
                        timeStyle: "short",
                      })}
                    </p>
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
                    <dt>{t("phone")}</dt>
                    <dd>
                      <a href={`tel:${selected.phone.replace(/[^\d+]/g, "")}`}>{selected.phone}</a>
                      {wa ? (
                        <a href={wa} target="_blank" rel="noreferrer" className="trackingdesk-wa">
                          WhatsApp
                        </a>
                      ) : null}
                    </dd>
                  </div>
                  <div>
                    <dt>{t("city")}</dt>
                    <dd>{selected.city}</dd>
                  </div>
                  <div>
                    <dt>{t("address")}</dt>
                    <dd>{selected.streetAddress?.trim() || t("noAddress")}</dd>
                  </div>
                  <div>
                    <dt>{t("product")}</dt>
                    <dd>{productLabel(selected, locale)}</dd>
                  </div>
                  <div>
                    <dt>{t("amount")}</dt>
                    <dd>{formatMad(Number(selected.totalPrice), locale)} ({t("cod")})</dd>
                  </div>
                  <div>
                    <dt>{t("trackingId")}</dt>
                    <dd>{selected.shippingTrackingId?.trim() || t("noTracking")}</dd>
                  </div>
                  <div>
                    <dt>{t("calledBy")}</dt>
                    <dd>
                      {selected.calledByEmail
                        ? `${selected.calledByEmail}${
                            selected.calledAt
                              ? `, ${new Date(selected.calledAt).toLocaleString(locale, {
                                  dateStyle: "short",
                                  timeStyle: "short",
                                })}`
                              : ""
                          }`
                        : t("notCalledYet")}
                    </dd>
                  </div>
                  {selected.statusNote ? (
                    <div>
                      <dt>{t("note")}</dt>
                      <dd>{selected.statusNote}</dd>
                    </div>
                  ) : null}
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
