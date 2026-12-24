import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { dictionaries } from "@chiya/i18n";
import "./globals.css";
import Pwa from "./pwa";

export const metadata: Metadata = {
  title: dictionaries.en["app.name"],
  description: dictionaries.en["app.tagline"],
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icon.svg" },
};

export const viewport: Viewport = { themeColor: "#238b43" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body suppressHydrationWarning>{children}<Pwa /></body>
    </html>
  );
}
