"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { readConsentPreferences, writeConsentPreferences } from "@/lib/consent";

export function ConsentBanner() {
  const t = useTranslations("consent");
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const existing = readConsentPreferences();
    setVisible(!existing);
  }, []);

  function apply(accepted: boolean) {
    writeConsentPreferences({ analytics: accepted, marketing: accepted });
    setVisible(false);
  }

  if (!visible) return null;

  return (
    <div
      className="fixed inset-x-0 bottom-0 z-[60] border-t border-black/10 bg-[var(--color-surface-container-lowest,#fff)] p-4 shadow-[0_-8px_30px_rgba(0,0,0,0.12)]"
      data-consent-banner=""
      role="dialog"
      aria-label={t("title")}
      dir="ltr"
    >
      <div className="mx-auto flex max-w-xl flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm leading-relaxed text-on-surface">{t("body")}</p>
        <div className="flex shrink-0 flex-wrap gap-2">
          <button
            type="button"
            className="rounded-xl bg-[var(--color-brand-black,#111)] px-4 py-2 text-xs font-semibold uppercase tracking-wider text-[var(--color-brand-ivory,#f7f3ea)]"
            onClick={() => apply(true)}
          >
            {t("accept")}
          </button>
          <button
            type="button"
            className="rounded-xl border border-black/20 px-4 py-2 text-xs font-semibold uppercase tracking-wider"
            onClick={() => apply(false)}
          >
            {t("decline")}
          </button>
        </div>
      </div>
    </div>
  );
}
