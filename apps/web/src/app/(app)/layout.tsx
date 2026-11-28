import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { INSTALL_CAPTURE_SCRIPT } from "@/features/pwa/install-capture";
import { PRODUCT_NAME } from "@/lib/config";
import { LOCALE_BOOT_SCRIPT } from "@/lib/locale";
import "../globals.css";

export const metadata: Metadata = {
  title: PRODUCT_NAME,
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, statusBarStyle: "black-translucent" },
  icons: {
    icon: { url: "/icons/favicon-32.png", sizes: "32x32", type: "image/png" },
    apple: { url: "/icons/apple-touch-icon-180.png", sizes: "180x180" },
  },
};

export const viewport: Viewport = { viewportFit: "cover", themeColor: "#151922" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // The boot script may change `lang` and `dir` before React hydrates.
    <html lang="ar" dir="rtl" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{ __html: `${LOCALE_BOOT_SCRIPT};${INSTALL_CAPTURE_SCRIPT}` }}
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
