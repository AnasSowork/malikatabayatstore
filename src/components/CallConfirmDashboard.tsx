"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { BrandLogo } from "@/components/BrandLogo";
import { MaterialIcon } from "@/components/MaterialIcon";
import { formatMad } from "@/lib/format-price";
import { getLocalizedProductFields, type AppLocale } from "@/lib/product-i18n";
import type { OrderWithProduct } from "@/components/admin/types";
import type { CallOutcome } from "@prisma/client";

type QueueTab = "toCall" | "callback" | "doneToday";
type DeskView = QueueTab | "guide";
type ConfirmAction = "confirm" | "cancel" | "callback" | "save";

type Draft = {
  phone: string;
  city: string;
  streetAddress: string;
};

function telHref(phone: string): string {
  const digits = phone.replace(/[^\d+]/g, "");
  return `tel:${digits}`;
}

function whatsappHref(phone: string): string | null {
  const digits = phone.replace(/\D/g, "");
  let intl = digits;
  if (/^0[5-7]\d{8}$/.test(digits)) intl = `212${digits.slice(1)}`;
  else if (/^212[5-7]\d{8}$/.test(digits)) intl = digits;
  else return null;
  return `https://wa.me/${intl}`;
}

function waitMinutes(createdAt: string): number {
  return Math.max(0, Math.floor((Date.now() - new Date(createdAt).getTime()) / 60000));
}

function waitLabel(createdAt: string, locale: string): string {
  const mins = waitMinutes(createdAt);
  if (mins < 60) return `${mins} min`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} h`;
  const days = Math.floor(hours / 24);
  return locale.startsWith("fr") ? `${days} j` : `${days}d`;
}

function productLabel(order: OrderWithProduct, locale: AppLocale): string {
  const fallback = getLocalizedProductFields(order.product, locale).name;
  if (order.lineItems?.length) {
    const parts = order.lineItems.map((item) => {
      const name = item.productName?.trim() || fallback;
      const detail = [item.size, item.color].filter(Boolean).join(" · ");
      return detail ? `${name} (${detail})` : name;
    });
    const qty = order.quantity > 1 ? ` ×${order.quantity}` : "";
    return `${parts.join(" · ")}${qty}`;
  }
  const qty = order.quantity > 1 ? ` ×${order.quantity}` : "";
  const color = order.selectedColor ? ` · ${order.selectedColor}` : "";
  return `${fallback}${qty}${color}`;
}

function callOutcomeOf(order: OrderWithProduct): CallOutcome {
  return order.callOutcome ?? "NONE";
}

function draftFromOrder(order: OrderWithProduct): Draft {
  return {
    phone: order.phone,
    city: order.city,
    streetAddress: order.streetAddress ?? "",
  };
}

function isDirty(order: OrderWithProduct, draft: Draft): boolean {
  return (
    draft.phone !== order.phone ||
    draft.city !== order.city ||
    draft.streetAddress !== (order.streetAddress ?? "")
  );
}

function isValidPhone(phone: string): boolean {
  const digits = phone.replace(/\D/g, "");
  return /^0[5-7]\d{8}$/.test(digits) || /^212[5-7]\d{8}$/.test(digits);
}

export function CallConfirmDashboard() {
  const t = useTranslations("callDesk");
  const brand = useTranslations("brand");
  const locale = useLocale() as AppLocale;

  const [orders, setOrders] = useState<OrderWithProduct[]>([]);
  const [agentEmail, setAgentEmail] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [view, setView] = useState<DeskView>("toCall");
  const [search, setSearch] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cardError, setCardError] = useState<Record<string, string>>({});
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [matchedCities, setMatchedCities] = useState<Record<string, string | null>>({});
  const [activeId, setActiveId] = useState<string | null>(null);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [showScript, setShowScript] = useState(true);
  const [urgentOnly, setUrgentOnly] = useState(false);
  const [cities, setCities] = useState<string[]>([]);
  const [citiesLoading, setCitiesLoading] = useState(true);
  const [serverStats, setServerStats] = useState<{
    callConfirmedToday: number;
    callCancelledToday: number;
    confirmedByMeToday: number;
    confirmedByMeTotal: number;
    callConfirmedTotal: number;
  } | null>(null);

  const tab: QueueTab = view === "guide" ? "toCall" : view;
  const citySet = useMemo(() => new Set(cities.map((c) => c.toLowerCase())), [cities]);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    else setRefreshing(true);
    setError(null);
    try {
      const [ordersRes, sessionRes, statsRes] = await Promise.all([
        fetch("/api/orders"),
        fetch("/api/auth/session"),
        fetch("/api/orders/call-stats"),
      ]);
      if (ordersRes.status === 401 || sessionRes.status === 401 || statsRes.status === 401) {
        window.location.href = "/admin/login";
        return;
      }
      if (!ordersRes.ok) throw new Error("load_failed");
      const nextOrders = (await ordersRes.json()) as OrderWithProduct[];
      setOrders(nextOrders);
      // Drop drafts for orders that left the pending queue.
      setDrafts((prev) => {
        const keep: Record<string, Draft> = {};
        for (const order of nextOrders) {
          if (prev[order.id] && order.status === "PENDING") keep[order.id] = prev[order.id];
        }
        return keep;
      });
      if (sessionRes.ok) {
        const session = (await sessionRes.json()) as { email?: string };
        setAgentEmail(session.email ?? null);
      }
      if (statsRes.ok) {
        const stats = (await statsRes.json()) as {
          callConfirmedToday?: number;
          callCancelledToday?: number;
          confirmedByMeToday?: number;
          confirmedByMeTotal?: number;
          callConfirmedTotal?: number;
        };
        setServerStats({
          callConfirmedToday: stats.callConfirmedToday ?? 0,
          callCancelledToday: stats.callCancelledToday ?? 0,
          confirmedByMeToday: stats.confirmedByMeToday ?? 0,
          confirmedByMeTotal: stats.confirmedByMeTotal ?? 0,
          callConfirmedTotal: stats.callConfirmedTotal ?? 0,
        });
      }
    } catch {
      setError(t("loadError"));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [t]);

  const loadCities = useCallback(async () => {
    setCitiesLoading(true);
    try {
      const res = await fetch("/api/admin/shipping/cities");
      if (!res.ok) {
        setCities([]);
        return;
      }
      const data = (await res.json()) as { cities?: string[] };
      setCities(Array.isArray(data.cities) ? data.cities : []);
    } catch {
      setCities([]);
    } finally {
      setCitiesLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    void loadCities();
  }, [load, loadCities]);

  useEffect(() => {
    if (!autoRefresh) return;
    const id = window.setInterval(() => void load(true), 45000);
    return () => window.clearInterval(id);
  }, [autoRefresh, load]);

  const stats = useMemo(() => {
    const pending = orders.filter((o) => o.status === "PENDING");
    const toCall = pending.filter((o) => callOutcomeOf(o) !== "CALLBACK");
    const callback = pending.filter((o) => callOutcomeOf(o) === "CALLBACK");
    const confirmedToday =
      serverStats?.callConfirmedToday ??
      orders.filter((o) => callOutcomeOf(o) === "CONFIRMED").length;
    const cancelledToday =
      serverStats?.callCancelledToday ??
      orders.filter((o) => callOutcomeOf(o) === "CANCELLED").length;
    const confirmedByMeToday = serverStats?.confirmedByMeToday ?? 0;
    const confirmedByMeTotal = serverStats?.confirmedByMeTotal ?? 0;
    const handled = confirmedToday + cancelledToday;
    const confirmRate = handled > 0 ? Math.round((confirmedToday / handled) * 100) : 0;
    const urgent = toCall.filter((o) => waitMinutes(o.createdAt) >= 120).length;
    return {
      toCall: toCall.length,
      callback: callback.length,
      confirmedToday,
      cancelledToday,
      confirmedByMeToday,
      confirmedByMeTotal,
      confirmRate,
      urgent,
    };
  }, [orders, serverStats]);

  const queue = useMemo(() => {
    const q = search.trim().toLowerCase();
    const matchSearch = (order: OrderWithProduct) => {
      if (!q) return true;
      const draft = drafts[order.id];
      return (
        order.customerName.toLowerCase().includes(q) ||
        order.phone.includes(q) ||
        (draft?.phone ?? "").includes(q) ||
        order.city.toLowerCase().includes(q) ||
        (draft?.city ?? "").toLowerCase().includes(q) ||
        productLabel(order, locale).toLowerCase().includes(q)
      );
    };

    if (tab === "doneToday") {
      return orders
        .filter((o) => callOutcomeOf(o) === "CONFIRMED" || callOutcomeOf(o) === "CANCELLED")
        .filter(matchSearch)
        .sort((a, b) => (b.calledAt || b.updatedAt).localeCompare(a.calledAt || a.updatedAt));
    }

    let pending = orders.filter((o) => o.status === "PENDING").filter(matchSearch);
    if (tab === "callback") {
      pending = pending.filter((o) => callOutcomeOf(o) === "CALLBACK");
    } else {
      pending = pending.filter((o) => callOutcomeOf(o) !== "CALLBACK");
      if (urgentOnly) pending = pending.filter((o) => waitMinutes(o.createdAt) >= 120);
    }
    return pending.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
  }, [orders, tab, search, locale, urgentOnly, drafts]);

  useEffect(() => {
    if (view === "guide") return;
    if (!queue.length) {
      setActiveId(null);
      return;
    }
    if (!activeId || !queue.some((o) => o.id === activeId)) {
      setActiveId(queue[0].id);
    }
  }, [queue, activeId, view]);

  const activeOrder = useMemo(
    () => queue.find((o) => o.id === activeId) ?? queue[0] ?? null,
    [queue, activeId],
  );

  function ensureDraft(order: OrderWithProduct): Draft {
    const existing = drafts[order.id];
    if (existing) return existing;
    const created = draftFromOrder(order);
    setDrafts((prev) => ({ ...prev, [order.id]: created }));
    return created;
  }

  function patchDraft(orderId: string, patch: Partial<Draft>) {
    setDrafts((prev) => {
      const order = orders.find((o) => o.id === orderId);
      const base =
        prev[orderId] ??
        (order
          ? draftFromOrder(order)
          : { phone: "", city: "", streetAddress: "" });
      return { ...prev, [orderId]: { ...base, ...patch } };
    });
    setCardError((prev) => {
      if (!prev[orderId]) return prev;
      const next = { ...prev };
      delete next[orderId];
      return next;
    });
  }

  function openEditor(order: OrderWithProduct) {
    const draft = ensureDraft(order);
    const cityValue = (draft.city || order.city).trim();
    const known = cityValue && isSenditCity(cityValue) ? cityValue : null;
    setMatchedCities((prev) => ({
      ...prev,
      [order.id]: prev[order.id] ?? known,
    }));
    setExpandedId(order.id);
    setActiveId(order.id);
  }

  function closeEditor(orderId: string, discard = false) {
    setExpandedId((cur) => (cur === orderId ? null : cur));
    if (discard) {
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[orderId];
        return next;
      });
      setMatchedCities((prev) => {
        const next = { ...prev };
        delete next[orderId];
        return next;
      });
    }
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.href = "/admin/login";
  }

  function isSenditCity(city: string): boolean {
    const trimmed = city.trim();
    if (!trimmed) return false;
    if (citySet.has(trimmed.toLowerCase())) return true;
    // Accent/case-insensitive fallback against the loaded Sendit list.
    const want = trimmed
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .toLowerCase()
      .replace(/\s+/g, " ");
    return cities.some((c) => {
      const key = c
        .normalize("NFD")
        .replace(/\p{M}/gu, "")
        .toLowerCase()
        .replace(/\s+/g, " ");
      return key === want;
    });
  }

  function validateBeforeAction(
    order: OrderWithProduct,
    draft: Draft,
    action: ConfirmAction,
  ): string | null {
    if (!draft.phone.trim()) return t("errPhoneRequired");
    if (!isValidPhone(draft.phone)) return t("errPhoneInvalid");
    if (!draft.city.trim()) return t("errCityRequired");
    if (action === "confirm" || action === "save") {
      const matched =
        matchedCities[order.id] != null || isSenditCity(draft.city);
      if (!matched) return t("errCityPick");
    }
    if (action === "confirm" && draft.streetAddress.trim().length < 3) {
      return t("errAddressRequired");
    }
    return null;
  }

  async function act(order: OrderWithProduct, action: ConfirmAction) {
    const draft = drafts[order.id] ?? draftFromOrder(order);
    const validationError = validateBeforeAction(order, draft, action);
    if (validationError) {
      setCardError((prev) => ({ ...prev, [order.id]: validationError }));
      if (action === "save" || action === "confirm") openEditor(order);
      return;
    }

    setBusyId(order.id);
    setError(null);
    setCardError((prev) => {
      const next = { ...prev };
      delete next[order.id];
      return next;
    });

    const cityMatched =
      matchedCities[order.id] != null || isSenditCity(draft.city);
    // Soft outcomes keep the stored city if the typed city is not a Sendit match yet.
    const cityToSend =
      cityMatched || action === "confirm" || action === "save" ? draft.city.trim() : order.city;

    if ((action === "confirm" || action === "save") && cityMatched && matchedCities[order.id] == null) {
      setMatchedCities((prev) => ({ ...prev, [order.id]: draft.city.trim() }));
    }

    try {
      const res = await fetch(`/api/orders/${order.id}/confirm`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          streetAddress: draft.streetAddress,
          city: cityToSend,
          phone: draft.phone,
          statusNote: notes[order.id]?.trim() || undefined,
        }),
      });
      if (res.status === 401) {
        window.location.href = "/admin/login";
        return;
      }
      const body = (await res.json().catch(() => null)) as
        | (OrderWithProduct & { error?: string; code?: string })
        | null;
      if (!res.ok) {
        if (body?.code === "not_pending") {
          setCardError((prev) => ({ ...prev, [order.id]: t("errAlreadyHandled") }));
          await load(true);
          return;
        }
        if (body?.code === "city_unmatched" || body?.code === "city") {
          setCardError((prev) => ({ ...prev, [order.id]: t("errCityPick") }));
          openEditor(order);
          return;
        }
        if (body?.code === "phone") {
          setCardError((prev) => ({ ...prev, [order.id]: t("errPhoneInvalid") }));
          openEditor(order);
          return;
        }
        if (body?.code === "address") {
          setCardError((prev) => ({ ...prev, [order.id]: t("errAddressRequired") }));
          openEditor(order);
          return;
        }
        throw new Error(body?.error || "update_failed");
      }

      const updated = body as OrderWithProduct;
      setOrders((prev) => prev.map((o) => (o.id === updated.id ? { ...o, ...updated } : o)));
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[order.id];
        return next;
      });
      setMatchedCities((prev) => {
        const next = { ...prev };
        delete next[order.id];
        return next;
      });
      setNotes((prev) => {
        const next = { ...prev };
        delete next[order.id];
        return next;
      });
      setExpandedId((cur) => (cur === order.id ? null : cur));
      if (action === "callback") setView("callback");
      if (action === "save") {
        setCardError((prev) => ({ ...prev, [order.id]: t("saveSuccess") }));
        window.setTimeout(() => {
          setCardError((prev) => {
            if (prev[order.id] !== t("saveSuccess")) return prev;
            const next = { ...prev };
            delete next[order.id];
            return next;
          });
        }, 2200);
      }
    } catch {
      setCardError((prev) => ({ ...prev, [order.id]: t("actionError") }));
    } finally {
      setBusyId(null);
    }
  }

  const navItems: { id: DeskView; icon: string; label: string; badge?: number }[] = [
    { id: "toCall", icon: "ring_volume", label: t("navQueue"), badge: stats.toCall },
    { id: "callback", icon: "phone_callback", label: t("navCallback"), badge: stats.callback },
    {
      id: "doneToday",
      icon: "task_alt",
      label: t("navDone"),
      badge: stats.confirmedToday + stats.cancelledToday,
    },
    { id: "guide", icon: "menu_book", label: t("navGuide") },
  ];

  function renderOrderCard(order: OrderWithProduct, opts: { focus?: boolean; index?: number }) {
    const wa = whatsappHref(order.phone);
    const busy = busyId === order.id;
    const open = expandedId === order.id;
    const done = order.status !== "PENDING";
    const outcome = callOutcomeOf(order);
    const urgent = !done && waitMinutes(order.createdAt) >= 120;
    const note = notes[order.id] ?? "";
    const draft = drafts[order.id] ?? draftFromOrder(order);
    const dirty = isDirty(order, draft);
    const localError = cardError[order.id];
    const missingAddress = !(order.streetAddress ?? "").trim();

    return (
      <article
        className={[
          "calldesk-card",
          opts.focus ? "calldesk-card-focus" : "",
          done ? "calldesk-card-done" : "",
          urgent ? "calldesk-card-urgent" : "",
          activeId === order.id && !opts.focus ? "calldesk-card-active" : "",
        ]
          .filter(Boolean)
          .join(" ")}
        onClick={() => {
          if (!done) setActiveId(order.id);
        }}
      >
        <div className="calldesk-card-top">
          <div>
            <p className="calldesk-card-meta">
              {opts.focus ? t("nextCall") : `#${(opts.index ?? 0) + 1}`}
              <span aria-hidden="true">·</span>
              {waitLabel(order.createdAt, locale)}
              {urgent ? (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="calldesk-urgent-tag">{t("urgent")}</span>
                </>
              ) : null}
              {(order.callAttempts ?? 0) > 0 ? (
                <>
                  <span aria-hidden="true">·</span>
                  {t("attempts", { count: order.callAttempts ?? 0 })}
                </>
              ) : null}
              {done ? (
                <>
                  <span aria-hidden="true">·</span>
                  <span className={outcome === "CONFIRMED" ? "text-emerald-700" : "text-red-700"}>
                    {outcome === "CONFIRMED" ? t("statusConfirmed") : t("statusCancelled")}
                  </span>
                </>
              ) : null}
            </p>
            <h2 className="calldesk-customer">{order.customerName}</h2>
            <p className="calldesk-phone-line">{order.phone}</p>
          </div>
          {!done ? (
            <a
              href={telHref(draft.phone || order.phone)}
              className="calldesk-call-btn"
              onClick={(e) => e.stopPropagation()}
            >
              <MaterialIcon name="call" className="!text-2xl" />
              {t("call")}
            </a>
          ) : null}
        </div>

        <div className="calldesk-card-body">
          <p>
            <MaterialIcon name="location_city" className="!text-base" />
            {order.city}
          </p>
          <p>
            <MaterialIcon name="home" className="!text-base" />
            {order.streetAddress?.trim() || t("noAddress")}
          </p>
          <p>
            <MaterialIcon name="shopping_bag" className="!text-base" />
            {productLabel(order, locale)}
          </p>
          <p className="calldesk-total">
            <MaterialIcon name="payments" className="!text-base" />
            {formatMad(order.totalPrice, locale)}
            <span className="calldesk-cod">{t("cod")}</span>
          </p>
          {!done && missingAddress ? (
            <p className="calldesk-warn-line">
              <MaterialIcon name="warning" className="!text-base" />
              {t("warnMissingAddress")}
            </p>
          ) : null}
          {done && order.calledByEmail ? (
            <p className="calldesk-agent-line">
              <MaterialIcon name="support_agent" className="!text-base" />
              {order.calledByEmail}
              {order.calledAt
                ? ` · ${new Date(order.calledAt).toLocaleTimeString(locale, {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}`
                : ""}
            </p>
          ) : null}
        </div>

        {opts.focus && !done && showScript ? (
          <div className="calldesk-script">
            <p className="calldesk-script-title">{t("scriptTitle")}</p>
            <ol>
              <li>{t("script1")}</li>
              <li>{t("script2")}</li>
              <li>{t("script3")}</li>
            </ol>
          </div>
        ) : null}

        {!done ? (
          <>
            <label className="calldesk-note">
              <span>{t("callNote")}</span>
              <textarea
                rows={2}
                value={note}
                placeholder={t("callNotePlaceholder")}
                onClick={(e) => e.stopPropagation()}
                onChange={(e) => setNotes((prev) => ({ ...prev, [order.id]: e.target.value }))}
              />
            </label>

            {localError ? (
              <p
                className={`calldesk-card-alert ${localError === t("saveSuccess") ? "is-ok" : ""}`}
                role="alert"
              >
                {localError}
              </p>
            ) : null}

            <div className="calldesk-actions" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                className="calldesk-action calldesk-action-confirm"
                disabled={busy}
                onClick={() => void act(order, "confirm")}
              >
                <MaterialIcon name="check_circle" className="!text-lg" />
                {t("confirm")}
              </button>
              <button
                type="button"
                className="calldesk-action calldesk-action-callback"
                disabled={busy}
                onClick={() => void act(order, "callback")}
              >
                <MaterialIcon name="schedule" className="!text-lg" />
                {t("callback")}
              </button>
              <button
                type="button"
                className="calldesk-action calldesk-action-cancel"
                disabled={busy}
                onClick={() => void act(order, "cancel")}
              >
                <MaterialIcon name="cancel" className="!text-lg" />
                {t("cancel")}
              </button>
            </div>

            <div className="calldesk-secondary" onClick={(e) => e.stopPropagation()}>
              {wa ? (
                <a href={wa} target="_blank" rel="noopener noreferrer" className="calldesk-link">
                  WhatsApp
                </a>
              ) : null}
              <button
                type="button"
                className="calldesk-link"
                onClick={() => (open ? closeEditor(order.id) : openEditor(order))}
              >
                {open ? t("hideEdit") : t("editDetails")}
              </button>
            </div>

            {open ? (
              <CallDeskEditPanel
                orderId={order.id}
                draft={draft}
                dirty={dirty}
                busy={busy}
                cities={cities}
                citiesLoading={citiesLoading}
                matchedCity={
                  matchedCities[order.id] ??
                  (isSenditCity(draft.city) ? draft.city.trim() : null)
                }
                onPatch={(patch) => patchDraft(order.id, patch)}
                onMatchedCity={(city) =>
                  setMatchedCities((prev) => ({ ...prev, [order.id]: city }))
                }
                onSave={() => void act(order, "save")}
                onDiscard={() => closeEditor(order.id, true)}
              />
            ) : null}
          </>
        ) : null}
      </article>
    );
  }

  const pageTitle =
    view === "guide"
      ? t("navGuide")
      : view === "callback"
        ? t("navCallback")
        : view === "doneToday"
          ? t("navDone")
          : t("navQueue");

  return (
    <div className="calldesk-shell">
      <aside className="calldesk-sidebar" aria-label={t("sidebarLabel")}>
        <div className="calldesk-sidebar-brand">
          <BrandLogo height={40} variant="dark" alt={brand("name")} />
          <div>
            <p className="calldesk-eyebrow">{t("eyebrow")}</p>
            <p className="calldesk-sidebar-title">{t("sidebarTitle")}</p>
          </div>
        </div>

        <nav className="calldesk-sidebar-nav">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`calldesk-nav-btn ${view === item.id ? "calldesk-nav-btn-active" : ""}`}
              onClick={() => setView(item.id)}
            >
              <MaterialIcon name={item.icon} className="!text-xl" />
              <span className="flex-1 text-left truncate">{item.label}</span>
              {item.badge != null && item.badge > 0 ? (
                <span className="calldesk-nav-badge">{item.badge > 99 ? "99+" : item.badge}</span>
              ) : null}
            </button>
          ))}
        </nav>

        <div className="calldesk-sidebar-section">
          <p className="calldesk-sidebar-label">{t("optionsLabel")}</p>
          <label className="calldesk-option">
            <input
              type="checkbox"
              checked={autoRefresh}
              onChange={(e) => setAutoRefresh(e.target.checked)}
            />
            <span>{t("optionAutoRefresh")}</span>
          </label>
          <label className="calldesk-option">
            <input
              type="checkbox"
              checked={showScript}
              onChange={(e) => setShowScript(e.target.checked)}
            />
            <span>{t("optionShowScript")}</span>
          </label>
          <label className="calldesk-option">
            <input
              type="checkbox"
              checked={urgentOnly}
              onChange={(e) => {
                setUrgentOnly(e.target.checked);
                if (e.target.checked) setView("toCall");
              }}
            />
            <span>{t("optionUrgentOnly")}</span>
          </label>
        </div>

        <div className="calldesk-sidebar-footer">
          <div className="calldesk-agent-card">
            <MaterialIcon name="support_agent" className="!text-xl" />
            <div className="min-w-0">
              <p className="calldesk-agent-role">{t("agentRole")}</p>
              <p className="calldesk-agent-email">{agentEmail || "…"}</p>
            </div>
          </div>
          <button
            type="button"
            className="calldesk-sidebar-action"
            onClick={() => void load(true)}
            disabled={refreshing}
          >
            <MaterialIcon name="refresh" className={`!text-lg ${refreshing ? "animate-spin" : ""}`} />
            {t("refresh")}
          </button>
          <button
            type="button"
            className="calldesk-sidebar-action calldesk-sidebar-action-muted"
            onClick={() => void logout()}
          >
            <MaterialIcon name="logout" className="!text-lg" />
            {t("logout")}
          </button>
        </div>
      </aside>

      <div className="calldesk-workspace">
        <header className="calldesk-topbar">
          <div className="min-w-0">
            <p className="calldesk-eyebrow">{t("eyebrow")}</p>
            <h1 className="calldesk-title">{pageTitle}</h1>
          </div>
          <div className="calldesk-topbar-actions">
            <button
              type="button"
              className="calldesk-icon-btn lg:hidden"
              onClick={() => void load(true)}
              disabled={refreshing}
              title={t("refresh")}
            >
              <MaterialIcon name="refresh" className={`!text-xl ${refreshing ? "animate-spin" : ""}`} />
            </button>
            <button
              type="button"
              className="calldesk-icon-btn lg:hidden"
              onClick={() => void logout()}
              title={t("logout")}
            >
              <MaterialIcon name="logout" className="!text-xl" />
            </button>
          </div>
        </header>

        {view !== "guide" ? (
          <>
            <div className="calldesk-stats">
              <div className="calldesk-stat calldesk-stat-amber">
                <span>{t("statToCall")}</span>
                <strong>{stats.toCall}</strong>
              </div>
              <div className="calldesk-stat calldesk-stat-sky">
                <span>{t("statCallback")}</span>
                <strong>{stats.callback}</strong>
              </div>
              <div className="calldesk-stat calldesk-stat-green">
                <span>{t("statConfirmed")}</span>
                <strong>{stats.confirmedToday}</strong>
              </div>
              <div className="calldesk-stat calldesk-stat-me">
                <span>{t("statConfirmedByMe")}</span>
                <strong>{stats.confirmedByMeToday}</strong>
                <em>{t("statConfirmedByMeTotal", { count: stats.confirmedByMeTotal })}</em>
              </div>
              <div className="calldesk-stat calldesk-stat-red">
                <span>{t("statCancelled")}</span>
                <strong>{stats.cancelledToday}</strong>
              </div>
              <div className="calldesk-stat calldesk-stat-rate">
                <span>{t("statConfirmRate")}</span>
                <strong>{stats.confirmRate}%</strong>
              </div>
            </div>

            <div className="calldesk-toolbar">
              <label className="calldesk-search">
                <MaterialIcon name="search" className="!text-lg" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={t("searchPlaceholder")}
                />
              </label>
              <p className="calldesk-queue-count">
                {urgentOnly
                  ? t("urgentCount", { count: stats.urgent })
                  : t("queueLeft", { count: stats.toCall + stats.callback })}
              </p>
            </div>
          </>
        ) : null}

        <main className="calldesk-main">
          {error ? <p className="calldesk-error">{error}</p> : null}

          {view === "guide" ? (
            <section className="calldesk-guide">
              <div className="calldesk-guide-card">
                <MaterialIcon name="record_voice_over" className="!text-3xl" />
                <h2>{t("guideTitle")}</h2>
                <p>{t("guideIntro")}</p>
              </div>
              <ol className="calldesk-guide-steps">
                <li>
                  <strong>{t("guideStep1Title")}</strong>
                  <span>{t("guideStep1Body")}</span>
                </li>
                <li>
                  <strong>{t("guideStep2Title")}</strong>
                  <span>{t("guideStep2Body")}</span>
                </li>
                <li>
                  <strong>{t("guideStep3Title")}</strong>
                  <span>{t("guideStep3Body")}</span>
                </li>
                <li>
                  <strong>{t("guideStep4Title")}</strong>
                  <span>{t("guideStep4Body")}</span>
                </li>
              </ol>
              <button type="button" className="calldesk-guide-cta" onClick={() => setView("toCall")}>
                <MaterialIcon name="ring_volume" className="!text-xl" />
                {t("guideStart")}
              </button>
            </section>
          ) : loading ? (
            <p className="calldesk-empty">{t("loading")}</p>
          ) : queue.length === 0 ? (
            <div className="calldesk-empty-state">
              <MaterialIcon name="phone_in_talk" className="!text-4xl opacity-40" />
              <p>{t(`empty_${tab}`)}</p>
            </div>
          ) : (
            <>
              {tab !== "doneToday" && activeOrder ? (
                <section className="calldesk-focus-wrap">
                  {renderOrderCard(activeOrder, { focus: true })}
                </section>
              ) : null}

              <ul className="calldesk-queue">
                {queue
                  .filter((order) => tab === "doneToday" || order.id !== activeOrder?.id)
                  .map((order, index) => (
                    <li key={order.id}>{renderOrderCard(order, { index })}</li>
                  ))}
              </ul>
            </>
          )}
        </main>
      </div>

      <nav className="calldesk-mobile-nav lg:hidden" aria-label={t("sidebarLabel")}>
        {navItems.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`calldesk-mobile-tab ${view === item.id ? "calldesk-mobile-tab-active" : ""}`}
            onClick={() => setView(item.id)}
          >
            <MaterialIcon name={item.icon} className="!text-[22px]" />
            <span>{item.label}</span>
            {item.badge != null && item.badge > 0 ? (
              <span className="calldesk-mobile-badge">{item.badge > 9 ? "9+" : item.badge}</span>
            ) : null}
          </button>
        ))}
      </nav>
    </div>
  );
}

function CallDeskEditPanel({
  orderId,
  draft,
  dirty,
  busy,
  cities,
  citiesLoading,
  matchedCity,
  onPatch,
  onMatchedCity,
  onSave,
  onDiscard,
}: {
  orderId: string;
  draft: Draft;
  dirty: boolean;
  busy: boolean;
  cities: string[];
  citiesLoading: boolean;
  matchedCity: string | null;
  onPatch: (patch: Partial<Draft>) => void;
  onMatchedCity: (city: string | null) => void;
  onSave: () => void;
  onDiscard: () => void;
}) {
  const t = useTranslations("callDesk");
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return cities.slice(0, 120);
    return cities.filter((city) => city.toLowerCase().includes(q)).slice(0, 120);
  }, [cities, query]);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setActiveIndex(0);
    const id = window.setTimeout(() => searchRef.current?.focus(), 20);
    return () => window.clearTimeout(id);
  }, [open]);

  useEffect(() => {
    function onDocClick(event: MouseEvent) {
      if (!wrapRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  function selectCity(city: string) {
    onPatch({ city });
    onMatchedCity(city);
    setOpen(false);
    setQuery("");
  }

  function clearCity() {
    onPatch({ city: "" });
    onMatchedCity(null);
    setOpen(true);
    setQuery("");
  }

  return (
    <div className="calldesk-edit" onClick={(e) => e.stopPropagation()} ref={wrapRef}>
      <label>
        <span>{t("phone")}</span>
        <input
          type="tel"
          inputMode="numeric"
          dir="ltr"
          value={draft.phone}
          maxLength={14}
          placeholder="0612345678"
          onChange={(e) => onPatch({ phone: e.target.value.replace(/[^\d+]/g, "").slice(0, 14) })}
        />
        <em className="calldesk-field-hint">{t("phoneHint")}</em>
      </label>

      <div className={`calldesk-city-select${matchedCity ? " is-matched" : ""}${open ? " is-open" : ""}`}>
        <span className="calldesk-city-label">{t("city")}</span>
        <button
          type="button"
          className="calldesk-city-trigger"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={`calldesk-city-${orderId}`}
          disabled={citiesLoading}
          onClick={() => setOpen((v) => !v)}
        >
          <MaterialIcon name="location_city" className="!text-lg calldesk-city-trigger-icon" />
          <span className={draft.city ? "calldesk-city-value" : "calldesk-city-placeholder"}>
            {citiesLoading ? t("cityLoading") : draft.city || t("cityPlaceholder")}
          </span>
          {draft.city ? (
            <span
              className="calldesk-city-clear"
              role="button"
              tabIndex={0}
              aria-label={t("cityClear")}
              onClick={(e) => {
                e.stopPropagation();
                clearCity();
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  e.stopPropagation();
                  clearCity();
                }
              }}
            >
              <MaterialIcon name="close" className="!text-base" />
            </span>
          ) : (
            <MaterialIcon name={open ? "expand_less" : "expand_more"} className="!text-xl" />
          )}
        </button>

        {open ? (
          <div className="calldesk-city-popover" id={`calldesk-city-${orderId}`}>
            <div className="calldesk-city-search">
              <MaterialIcon name="search" className="!text-lg" />
              <input
                ref={searchRef}
                value={query}
                placeholder={t("citySearchPlaceholder")}
                autoComplete="off"
                onChange={(e) => {
                  setQuery(e.target.value);
                  setActiveIndex(0);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    e.preventDefault();
                    setOpen(false);
                    return;
                  }
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setActiveIndex((i) => Math.min(i + 1, Math.max(filtered.length - 1, 0)));
                    return;
                  }
                  if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setActiveIndex((i) => Math.max(i - 1, 0));
                    return;
                  }
                  if (e.key === "Enter" && filtered[activeIndex]) {
                    e.preventDefault();
                    selectCity(filtered[activeIndex]);
                  }
                }}
              />
            </div>
            <div className="calldesk-city-list" role="listbox">
              {filtered.length === 0 ? (
                <p className="calldesk-city-empty">
                  {cities.length === 0 ? t("cityUnavailable") : t("cityUnknown")}
                </p>
              ) : (
                filtered.map((city, index) => (
                  <button
                    key={`${city}-${index}`}
                    type="button"
                    role="option"
                    aria-selected={draft.city === city}
                    className={`calldesk-city-option${draft.city === city ? " is-selected" : ""}${index === activeIndex ? " is-active" : ""}`}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => selectCity(city)}
                  >
                    <span>{city}</span>
                    {draft.city === city ? (
                      <MaterialIcon name="check" className="!text-base shrink-0" />
                    ) : null}
                  </button>
                ))
              )}
            </div>
          </div>
        ) : null}

        <em className={`calldesk-field-hint ${matchedCity ? "is-ok" : draft.city ? "is-warn" : ""}`}>
          {matchedCity
            ? t("cityMatched", { city: matchedCity })
            : draft.city
              ? t("cityPick")
              : t("citySelectHint")}
        </em>
      </div>

      <label>
        <span>{t("address")}</span>
        <textarea
          rows={2}
          value={draft.streetAddress}
          placeholder={t("addressPlaceholder")}
          onChange={(e) => onPatch({ streetAddress: e.target.value.slice(0, 500) })}
        />
      </label>

      <div className="calldesk-edit-actions">
        <button
          type="button"
          className="calldesk-save-btn"
          disabled={busy || !dirty}
          onClick={onSave}
        >
          <MaterialIcon name="save" className="!text-lg" />
          {busy ? t("saving") : t("saveChanges")}
        </button>
        <button type="button" className="calldesk-discard-btn" disabled={busy} onClick={onDiscard}>
          {t("discardChanges")}
        </button>
      </div>
      <p className="calldesk-edit-hint">{dirty ? t("editDirtyHint") : t("editHint")}</p>
    </div>
  );
}
