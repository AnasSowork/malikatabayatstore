"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { AdminShell } from "@/components/admin/AdminShell";
import { AdminDeltaBadge } from "@/components/admin/AdminKpiCard";
import { AdminKpiChartCard } from "@/components/admin/AdminKpiChartCard";
import { AdminLoadingState } from "@/components/admin/AdminLoadingState";
import { AdminOrdersView } from "@/components/admin/AdminOrdersView";
import { AdminProductsView } from "@/components/admin/AdminProductsView";
import { AdminProductModal } from "@/components/admin/AdminProductModal";
import { AdminCategoriesView, type CategoryForm } from "@/components/admin/AdminCategoriesView";
import { AdminHomeView } from "@/components/admin/AdminHomeView";
import { draftsFromProductVariants, draftsToPayload } from "@/components/admin/AdminColorVariantPicker";
import {
  createEmptyProductForm,
  type AdminView,
  type OrderWithProduct,
} from "@/components/admin/types";
import type { ProductForClient } from "@/lib/product-serialize";
import type { CategoryForClient } from "@/lib/category-serialize";
import type { HomeSectionContent, HomeSectionForClient, HomeSectionKey } from "@/lib/home-content-types";
import { formatMad } from "@/lib/format-price";
import { filterRevenueOrders, sumRevenue } from "@/lib/order-financial";
import type { AppLocale } from "@/lib/product-i18n";

type PlatformAnalytics = {
  viewsToday: number;
  views7d: number;
  views30d: number;
  viewsPrev7d: number;
  productViews7d: number;
  homeViews7d: number;
  ordersToday: number;
  orders7d: number;
  revenueToday: number;
  revenue7d: number;
  conversion7d: number;
  topProductViews: Array<{ productId: string; views: number }>;
  daily: Array<{ day: string; views: number; orders: number; revenue: number }>;
};

function dayKey(daysAgo: number): string {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - daysAgo);
  return d.toISOString().slice(0, 10);
}

function ordersInDayOffsets(orders: OrderWithProduct[], fromDaysAgo: number, toDaysAgo: number) {
  const keys = new Set<string>();
  for (let i = fromDaysAgo; i >= toDaysAgo; i--) keys.add(dayKey(i));
  return orders.filter((o) => keys.has(o.createdAt.slice(0, 10)));
}

function revenueOrdersInDayOffsets(
  orders: OrderWithProduct[],
  fromDaysAgo: number,
  toDaysAgo: number,
) {
  return filterRevenueOrders(ordersInDayOffsets(orders, fromDaysAgo, toDaysAgo));
}

function pctDelta(cur: number, prev: number) {
  if (prev === 0) return cur === 0 ? 0 : 100;
  return ((cur - prev) / prev) * 100;
}

export function AdminDashboard({ view }: { view: AdminView }) {
  const t = useTranslations("admin");
  const brand = useTranslations("brand");
  const locale = useLocale() as AppLocale;

  const [orders, setOrders] = useState<OrderWithProduct[]>([]);
  const [products, setProducts] = useState<ProductForClient[]>([]);
  const [categories, setCategories] = useState<CategoryForClient[]>([]);
  const [homeSections, setHomeSections] = useState<HomeSectionForClient[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [form, setForm] = useState(() => createEmptyProductForm());
  const [creating, setCreating] = useState(false);
  const [productSaveError, setProductSaveError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [hidingId, setHidingId] = useState<string | null>(null);
  const [deletingCategoryId, setDeletingCategoryId] = useState<string | null>(null);
  const [savingCategory, setSavingCategory] = useState(false);
  const [savingHome, setSavingHome] = useState(false);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [chartRange, setChartRange] = useState<7 | 30>(7);
  const [imageUploadBusy, setImageUploadBusy] = useState(false);
  const [analytics, setAnalytics] = useState<PlatformAnalytics | null>(null);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    else setRefreshing(true);
    try {
      const [o, p, c, h, a] = await Promise.all([
        fetch("/api/orders"),
        fetch("/api/products"),
        fetch("/api/categories"),
        fetch("/api/home-sections"),
        fetch("/api/admin/analytics"),
      ]);
      if (o.status === 401 || p.status === 401 || c.status === 401 || a.status === 401) {
        window.location.href = "/admin/login";
        return;
      }
      if (o.ok) setOrders(await o.json());
      if (p.ok) setProducts(await p.json());
      if (c.ok) setCategories(await c.json());
      if (h.ok) setHomeSections(await h.json());
      if (a.ok) setAnalytics(await a.json());
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function productErrorMessage(code: string | undefined, fallback: string | undefined) {
    switch (code) {
      case "name":
        return t("needName");
      case "description":
        return t("needDescription");
      case "category":
        return t("needCategory");
      case "image":
        return t("needOneImage");
      case "price":
        return t("invalidPrice");
      case "compareAt":
        return t("invalidComparePrice");
      case "merchandising":
        return t("invalidMerchandising");
      case "bundle2":
        return t("invalidBundle2");
      case "bundle3":
        return t("invalidBundle3");
      default:
        return fallback || t("saveProductError");
    }
  }

  function closeProductModal() {
    setEditingProductId(null);
    setShowCreateForm(false);
    setProductSaveError(null);
    setForm(createEmptyProductForm());
  }

  function openCreateModal() {
    setEditingProductId(null);
    setProductSaveError(null);
    setForm(createEmptyProductForm());
    setShowCreateForm(true);
  }

  function beginEditProduct(product: ProductForClient) {
    setProductSaveError(null);
    const offer2 = product.bundleOffers.find((o) => o.quantity === 2);
    const offer3 = product.bundleOffers.find((o) => o.quantity === 3);
    const featured = product.bundleOffers.find((o) => o.featured);
    const storefrontQuantity =
      featured?.quantity === 2 || featured?.quantity === 3 ? String(featured.quantity) : "1";
    setEditingProductId(product.id);
    setForm({
      name: product.name,
      nameAr: product.nameAr ?? product.name,
      nameFr: product.nameFr ?? "",
      price: product.price,
      deliveryFee: product.deliveryFee ?? "0",
      priceFor2: offer2 ? String(offer2.price) : "",
      priceFor3: offer3 ? String(offer3.price) : "",
      storefrontQuantity: storefrontQuantity as "1" | "2" | "3",
      compareAtPrice: product.compareAtPrice ?? "",
      sku: product.sku ?? "",
      stockQuantity: product.stockQuantity == null ? "" : String(product.stockQuantity),
      soldCount: String(product.soldCount),
      rating: product.rating == null ? "" : String(product.rating),
      reviewCount: String(product.reviewCount),
      description: product.description,
      descriptionAr: product.descriptionAr ?? product.description,
      descriptionFr: product.descriptionFr ?? "",
      categories: [...product.categories],
      imageUrls: [...product.images],
      colorVariants: draftsFromProductVariants(product.colorVariants),
      availableSizes: [...product.availableSizes],
      detailContent: product.detailContent,
    });
    setShowCreateForm(true);
  }

  async function saveProduct(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    setProductSaveError(null);
    try {
      const colorVariants = draftsToPayload(form.colorVariants);

      const payload = {
        name: form.name,
        nameAr: form.nameAr || undefined,
        nameFr: form.nameFr || undefined,
        price: Number(form.price),
        deliveryFee: form.deliveryFee === "" ? 0 : Number(form.deliveryFee),
        compareAtPrice: form.compareAtPrice ? Number(form.compareAtPrice) : undefined,
        sku: form.sku || undefined,
        stockQuantity: form.stockQuantity === "" ? undefined : Number(form.stockQuantity),
        soldCount: Number(form.soldCount || 0),
        rating: form.rating === "" ? undefined : Number(form.rating),
        reviewCount: Number(form.reviewCount || 0),
        priceFor2: form.priceFor2 ? Number(form.priceFor2) : undefined,
        priceFor3: form.priceFor3 ? Number(form.priceFor3) : undefined,
        storefrontQuantity: Number(form.storefrontQuantity),
        description: form.description,
        descriptionAr: form.descriptionAr || undefined,
        descriptionFr: form.descriptionFr || undefined,
        categories: form.categories,
        images: form.imageUrls,
        colorVariants,
        availableSizes: form.availableSizes,
        detailContent: form.detailContent,
      };

      const res = editingProductId
        ? await fetch(`/api/products/${editingProductId}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          })
        : await fetch("/api/products", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          });
      if (res.ok) {
        closeProductModal();
        await load(true);
        return;
      }
      const body = (await res.json().catch(() => null)) as { error?: string; code?: string } | null;
      setProductSaveError(productErrorMessage(body?.code, body?.error));
    } finally {
      setCreating(false);
    }
  }

  async function setProductHidden(id: string, hidden: boolean) {
    setHidingId(id);
    try {
      const res = await fetch(`/api/products/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ hidden }),
      });
      if (res.ok) {
        await load(true);
        return;
      }
      const body = (await res.json().catch(() => null)) as { error?: string } | null;
      window.alert(body?.error || t("hideProductError"));
    } finally {
      setHidingId(null);
    }
  }

  async function deleteProduct(id: string) {
    setDeletingId(id);
    try {
      const res = await fetch(`/api/products/${id}`, { method: "DELETE" });
      if (res.ok) {
        await load(true);
        return;
      }
      const body = (await res.json().catch(() => null)) as { error?: string } | null;
      window.alert(body?.error || t("deleteProductError"));
    } finally {
      setDeletingId(null);
    }
  }

  function categoryPayload(form: CategoryForm) {
    return {
      name: form.name.trim(),
      nameAr: form.nameAr.trim() || null,
      nameFr: form.nameFr.trim() || null,
      sortOrder: Number(form.sortOrder) || 0,
    };
  }

  async function createCategory(form: CategoryForm) {
    setSavingCategory(true);
    try {
      const res = await fetch("/api/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(categoryPayload(form)),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(body.error || t("categorySaveError"));
      await load(true);
    } finally {
      setSavingCategory(false);
    }
  }

  async function updateCategory(id: string, form: CategoryForm) {
    setSavingCategory(true);
    try {
      const res = await fetch(`/api/categories/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(categoryPayload(form)),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(body.error || t("categorySaveError"));
      await load(true);
    } finally {
      setSavingCategory(false);
    }
  }

  async function deleteCategory(id: string) {
    setDeletingCategoryId(id);
    try {
      const res = await fetch(`/api/categories/${id}`, { method: "DELETE" });
      const body = (await res.json()) as { error?: string; productCount?: number };
      if (!res.ok) {
        if (body.productCount) throw new Error(t("categoryDeleteInUse", { count: body.productCount }));
        throw new Error(body.error || t("categoryDeleteError"));
      }
      await load(true);
    } catch (err) {
      alert(err instanceof Error ? err.message : t("categoryDeleteError"));
    } finally {
      setDeletingCategoryId(null);
    }
  }

  async function saveHomeSection(
    key: HomeSectionKey,
    payload: { enabled: boolean; content: HomeSectionContent },
  ) {
    setSavingHome(true);
    try {
      const res = await fetch(`/api/home-sections/${key}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(body.error || t("homeSaveError"));
      await load(true);
    } finally {
      setSavingHome(false);
    }
  }

  const categoryProductCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const cat of categories) counts[cat.name] = 0;
    for (const product of products) {
      for (const name of product.categories) {
        counts[name] = (counts[name] ?? 0) + 1;
      }
    }
    return counts;
  }, [categories, products]);

  const revenueOrders = useMemo(() => filterRevenueOrders(orders), [orders]);
  const totalRevenue = useMemo(() => sumRevenue(orders), [orders]);
  const avgOrder = revenueOrders.length ? totalRevenue / revenueOrders.length : 0;

  const chartData = useMemo(() => {
    const rows: {
      label: string;
      orders: number;
      revenue: number;
      views: number;
      conversion: number;
      avgOrder: number;
      newProducts: number;
      totalOrders: number;
    }[] = [];

    for (let k = chartRange - 1; k >= 0; k--) {
      const d = new Date();
      d.setHours(0, 0, 0, 0);
      d.setDate(d.getDate() - k);
      const key = d.toISOString().slice(0, 10);
      const dayOrders = filterRevenueOrders(
        orders.filter((o) => o.createdAt.slice(0, 10) === key),
      );
      const dayRevenue = sumRevenue(dayOrders);
      const dayViews = analytics?.daily.find((row) => row.day === key)?.views ?? 0;
      rows.push({
        label:
          chartRange <= 14
            ? d.toLocaleDateString(locale, { weekday: "short" })
            : d.toLocaleDateString(locale, { month: "short", day: "numeric" }),
        orders: dayOrders.length,
        revenue: dayRevenue,
        views: dayViews,
        conversion: dayViews > 0 ? (dayOrders.length / dayViews) * 100 : 0,
        avgOrder: dayOrders.length > 0 ? dayRevenue / dayOrders.length : 0,
        newProducts: products.filter((p) => p.createdAt.slice(0, 10) === key).length,
        totalOrders: filterRevenueOrders(orders).filter((o) => o.createdAt.slice(0, 10) <= key)
          .length,
      });
    }
    return rows;
  }, [orders, products, chartRange, locale, analytics]);

  const chartSeries = useCallback(
    (key: "views" | "orders" | "revenue" | "conversion" | "avgOrder" | "newProducts" | "totalOrders") =>
      chartData.map((row) => ({ label: row.label, value: row[key] })),
    [chartData],
  );

  const viewsDeltaPct = useMemo(() => {
    if (!analytics) return 0;
    return pctDelta(analytics.views7d, analytics.viewsPrev7d);
  }, [analytics]);

  const productNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const product of products) {
      map.set(product.id, locale === "fr" ? product.nameFr || product.name : product.name);
    }
    return map;
  }, [products, locale]);

  const orderDeltaPct = useMemo(() => {
    const cur = revenueOrdersInDayOffsets(orders, chartRange - 1, 0).length;
    const prev = revenueOrdersInDayOffsets(orders, chartRange * 2 - 1, chartRange).length;
    return pctDelta(cur, prev);
  }, [orders, chartRange]);

  const revenueDeltaPct = useMemo(() => {
    return pctDelta(
      sumRevenue(revenueOrdersInDayOffsets(orders, chartRange - 1, 0)),
      sumRevenue(revenueOrdersInDayOffsets(orders, chartRange * 2 - 1, chartRange)),
    );
  }, [orders, chartRange]);

  const newProducts30d = useMemo(() => {
    const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
    return products.filter((p) => new Date(p.createdAt).getTime() >= cutoff).length;
  }, [products]);

  const greetingKey = useMemo(() => {
    const h = new Date().getHours();
    if (h < 12) return "goodMorning" as const;
    if (h < 18) return "goodAfternoon" as const;
    return "goodEvening" as const;
  }, []);

  const todayLabel = useMemo(
    () => new Date().toLocaleDateString(locale, { weekday: "long", month: "short", day: "numeric" }),
    [locale],
  );

  if (loading) return <AdminLoadingState />;

  const header =
    view === "overview" ? (
      <div>
        <p className="brand-eyebrow">{todayLabel}</p>
        <h1 className="admin-page-title">
          {greetingKey === "goodMorning" ? t("goodMorning") : greetingKey === "goodAfternoon" ? t("goodAfternoon") : t("goodEvening")}
          , <span className="italic brand-gold-text">{brand("name")}</span>
        </h1>
        <p className="admin-page-subtitle">{t("dashIntro")}</p>
      </div>
    ) : view === "categories" ? (
      <div>
        <p className="brand-eyebrow">{t("navCategories")}</p>
        <h1 className="admin-page-title">{t("navCategories")}</h1>
        <p className="admin-page-subtitle">{t("categoriesIntro")}</p>
      </div>
    ) : view === "home" ? (
      <div>
        <p className="brand-eyebrow">{t("navHome")}</p>
        <h1 className="admin-page-title">{t("navHome")}</h1>
        <p className="admin-page-subtitle">{t("homeIntro")}</p>
      </div>
    ) : (
      <div>
        <p className="brand-eyebrow">{view === "orders" ? t("navOrders") : t("navProducts")}</p>
        <h1 className="admin-page-title">{view === "orders" ? t("orders") : t("products")}</h1>
        <p className="admin-page-subtitle">{t("subtitle")}</p>
      </div>
    );

  return (
    <AdminShell
      view={view}
      orderCount={orders.length}
      header={header}
      onRefresh={() => void load(true)}
      refreshing={refreshing}
    >
      {view === "overview" && (
        <>
          <section className="admin-section admin-kpi-charts-section">
            <div className="admin-section-head">
              <div>
                <h2 className="admin-section-title">{t("trackingSection")}</h2>
                <p className="admin-section-subtitle">{t("trackingSubtitle")}</p>
              </div>
              <div className="admin-segmented">
                <button type="button" className={chartRange === 7 ? "admin-segmented-active" : ""} onClick={() => setChartRange(7)}>{t("range7d")}</button>
                <button type="button" className={chartRange === 30 ? "admin-segmented-active" : ""} onClick={() => setChartRange(30)}>{t("range30d")}</button>
              </div>
            </div>

            <div className="admin-kpi-grid">
              <AdminKpiChartCard
                label={t("kpiViewsToday")}
                icon="visibility"
                value={analytics?.viewsToday ?? 0}
                data={chartSeries("views")}
                chartType="area"
                color="#5c5c5c"
                hint={<span className="text-xs text-on-surface-variant">{t("viewsHint")}</span>}
              />
              <AdminKpiChartCard
                label={t("kpiViews7d")}
                icon="monitoring"
                accent="dark"
                value={analytics?.views7d ?? 0}
                data={chartSeries("views")}
                chartType="area"
                hint={<AdminDeltaBadge value={viewsDeltaPct} suffix={t("changeVsPrev")} />}
              />
              <AdminKpiChartCard
                label={t("kpiOrdersToday")}
                icon="shopping_bag"
                accent="green"
                value={analytics?.ordersToday ?? 0}
                data={chartSeries("orders")}
                chartType="bar"
                hint={
                  <span className="text-xs text-on-surface-variant">
                    {formatMad((analytics?.revenueToday ?? 0).toFixed(2), locale)}
                  </span>
                }
              />
              <AdminKpiChartCard
                label={t("kpiConversion")}
                icon="conversion_path"
                value={`${(analytics?.conversion7d ?? 0).toFixed(1)}%`}
                data={chartSeries("conversion")}
                chartType="line"
                formatTooltip={(value) => `${value.toFixed(1)}%`}
                hint={<span className="text-xs text-on-surface-variant">{t("conversionHint")}</span>}
              />
              <AdminKpiChartCard
                label={t("kpiOrders")}
                icon="receipt_long"
                value={orders.length}
                data={chartSeries("totalOrders")}
                chartType="area"
                hint={<AdminDeltaBadge value={orderDeltaPct} suffix={t("changeVsPrev")} />}
              />
              <AdminKpiChartCard
                label={t("kpiProducts")}
                icon="inventory_2"
                accent="dark"
                value={products.filter((product) => !product.hidden).length}
                data={chartSeries("newProducts")}
                chartType="bar"
                color="#3d3d3d"
                hint={<span className="text-xs text-on-surface-variant">{t("newProductsCaption", { count: newProducts30d })}</span>}
              />
              <AdminKpiChartCard
                label={t("kpiRevenue")}
                icon="payments"
                value={formatMad(totalRevenue.toFixed(2), locale)}
                data={chartSeries("revenue")}
                chartType="area"
                formatTooltip={(value) => formatMad(value.toFixed(2), locale)}
                hint={<AdminDeltaBadge value={revenueDeltaPct} suffix={t("changeVsPrev")} />}
              />
              <AdminKpiChartCard
                label={t("kpiAvgOrder")}
                icon="show_chart"
                accent="green"
                value={formatMad(avgOrder.toFixed(2), locale)}
                data={chartSeries("avgOrder")}
                chartType="line"
                formatTooltip={(value) => formatMad(value.toFixed(2), locale)}
                hint={<span className="text-xs text-on-surface-variant">{t("avgOrderHint")}</span>}
              />
            </div>

            <div className="admin-top-products">
              <h3 className="font-store text-sm font-semibold text-on-surface">{t("topViewedProducts")}</h3>
              {analytics?.topProductViews?.length ? (
                <ul className="mt-3 space-y-2">
                  {analytics.topProductViews.map((row) => (
                    <li key={row.productId} className="flex items-center justify-between gap-3 text-sm">
                      <span className="truncate text-on-surface">
                        {productNameById.get(row.productId) ?? row.productId}
                      </span>
                      <span className="shrink-0 text-on-surface-variant">
                        {t("viewsCount", { count: row.views })}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-sm text-on-surface-variant">{t("noViewDataYet")}</p>
              )}
            </div>
          </section>

          <AdminOrdersView orders={orders} products={products} compact />
        </>
      )}

      {view === "orders" && (
        <AdminOrdersView
          orders={orders}
          products={products}
          onChanged={() => void load(true)}
        />
      )}

      {view === "products" && (
        <>
          <AdminProductsView
            products={products}
            deletingId={deletingId}
            hidingId={hidingId}
            onEdit={beginEditProduct}
            onDelete={(id) => void deleteProduct(id)}
            onToggleHidden={(id, hidden) => void setProductHidden(id, hidden)}
            onAdd={openCreateModal}
          />
          <AdminProductModal
            open={showCreateForm}
            editingId={editingProductId}
            form={form}
            setForm={setForm}
            creating={creating}
            imageUploadBusy={imageUploadBusy}
            onBusyChange={setImageUploadBusy}
            onClose={closeProductModal}
            onSubmit={(e) => void saveProduct(e)}
            saveError={productSaveError}
            categories={categories}
          />
        </>
      )}

      {view === "categories" && (
        <AdminCategoriesView
          categories={categories}
          productCounts={categoryProductCounts}
          saving={savingCategory}
          deletingId={deletingCategoryId}
          onCreate={createCategory}
          onUpdate={updateCategory}
          onDelete={deleteCategory}
        />
      )}

      {view === "home" && (
        <AdminHomeView
          sections={homeSections}
          saving={savingHome}
          onSave={saveHomeSection}
        />
      )}
    </AdminShell>
  );
}
