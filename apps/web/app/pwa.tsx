"use client";

import { useEffect, useState } from "react";
import { createTranslator, isLocale } from "@chiya/i18n";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: string }>;
}

/** Registers the offline-shell service worker and shows an install hint
 *  when the browser offers installation. API/auth responses are never cached. */
export default function Pwa() {
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [locale, setLocale] = useState<"en" | "ne" | "hi">("en");
  const t = createTranslator(locale);

  useEffect(() => {
    const saved = localStorage.getItem("chiya-language");
    if (saved && isLocale(saved)) setLocale(saved);
    if ("serviceWorker" in navigator) {
      if (process.env.NODE_ENV === "production") {
        navigator.serviceWorker.register("/sw.js").catch((error: unknown) => {
          console.error("Service worker registration failed", error);
        });
      } else {
        void (async () => {
          const scriptUrl = new URL("/sw.js", window.location.href).href;
          const registrations = await navigator.serviceWorker.getRegistrations();
          const appRegistrations = registrations.filter((registration) =>
            [registration.active, registration.waiting, registration.installing]
              .some((worker) => worker?.scriptURL === scriptUrl),
          );
          if (appRegistrations.length === 0) return;

          await Promise.all(appRegistrations.map((registration) => registration.unregister()));
          const cacheNames = await caches.keys();
          await Promise.all(
            cacheNames
              .filter((name) => name.startsWith("chiya-shell-"))
              .map((name) => caches.delete(name)),
          );

          if (navigator.serviceWorker.controller?.scriptURL === scriptUrl) {
            window.location.reload();
          }
        })().catch((error: unknown) => {
          console.error("Development service worker cleanup failed", error);
        });
      }
    }
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setInstallEvent(e as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  if (!installEvent || dismissed) return null;
  return (
    <div role="region" aria-label={t("pwa.install")}
      style={{
        position: "fixed", left: 16, right: 16, bottom: 16, zIndex: 50,
        maxWidth: 480, margin: "0 auto", padding: 16, borderRadius: 18,
        background: "var(--surface, #fff)", color: "var(--text, #123)",
        border: "1px solid var(--line, #cfe3d4)", boxShadow: "0 8px 30px rgba(0,0,0,.18)",
      }}>
      <p style={{ fontWeight: 800 }}>{t("pwa.install")}</p>
      <p style={{ marginTop: 4 }}>{t("pwa.install_hint")}</p>
      <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
        <button type="button" className="btn" onClick={async () => {
          await installEvent.prompt();
          await installEvent.userChoice;
          setInstallEvent(null);
        }}>{t("pwa.install")}</button>
        <button type="button" className="btn btn-soft"
          onClick={() => setDismissed(true)}>{t("pwa.dismiss")}</button>
      </div>
    </div>
  );
}
