import type { Metadata } from "next";
import type { ReactNode } from "react";
import { PRODUCT_NAME } from "@/lib/config";
import "./globals.css";

export const metadata: Metadata = {
  title: PRODUCT_NAME,
  icons: {
    icon: { url: "/icons/favicon-32.png", sizes: "32x32", type: "image/png" },
    apple: { url: "/icons/apple-touch-icon-180.png", sizes: "180x180" },
  },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ar" dir="rtl">
      <body>{children}</body>
    </html>
  );
}
