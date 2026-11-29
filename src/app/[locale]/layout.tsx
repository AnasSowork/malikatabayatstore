import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getMessages, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { routing } from "@/i18n/routing";
import { fontClassName } from "@/lib/fonts";
import "../globals.css";
import { SiteHeader } from "@/components/SiteHeader";
import { listCategories } from "@/lib/list-categories";
import { SiteFooter } from "@/components/SiteFooter";
import { StorefrontMain } from "@/components/StorefrontMain";
import { StorefrontOnly } from "@/components/StorefrontOnly";
import { MetaPixel } from "@/components/MetaPixel";
import { SiteAnalyticsBeacon } from "@/components/SiteAnalyticsBeacon";
import { ConsentBanner } from "@/components/ConsentBanner";
import { AttributionCapture } from "@/components/AttributionCapture";
import { WhatsAppFab } from "@/components/WhatsAppFab";
import { BasketProvider } from "@/components/BasketProvider";

type Props = {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
};

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const safeLocale = routing.locales.includes(locale as (typeof routing.locales)[number])
    ? locale
    : routing.defaultLocale;
  const messages = (await import(`../../../messages/${safeLocale}.json`)).default as {
    meta: { title: string; description: string };
  };
  return {
    title: messages.meta.title,
    description: messages.meta.description,
    icons: {
      icon: [
        { url: "/icon.png", type: "image/png", sizes: "512x512" },
        { url: "/favicon.ico", sizes: "any" },
      ],
      shortcut: "/icon.png",
      apple: [{ url: "/apple-icon.png", sizes: "180x180", type: "image/png" }],
    },
  };
}

export default async function LocaleLayout({ children, params }: Props) {
  const { locale } = await params;

  if (!routing.locales.includes(locale as (typeof routing.locales)[number])) {
    notFound();
  }

  setRequestLocale(locale);
  const messages = await getMessages();
  const categories = await listCategories();
  return (
    <html lang={locale} dir="ltr" className={`h-full ${fontClassName} antialiased`}>
      <head>
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:opsz,wght,FILL,GRAD@20..48,100..700,0..1,-50..200&display=swap"
        />
      </head>
      <body className="flex min-h-full flex-col bg-surface font-sans text-on-surface">
        <NextIntlClientProvider messages={messages}>
          <BasketProvider>
          <MetaPixel />
          <AttributionCapture />
          <SiteAnalyticsBeacon />
          <ConsentBanner />
          <SiteHeader categories={categories} />
          <StorefrontMain>{children}</StorefrontMain>
          <StorefrontOnly>
            <SiteFooter />
          </StorefrontOnly>
          <WhatsAppFab />
          </BasketProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
