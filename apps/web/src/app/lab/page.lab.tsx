import type { Metadata } from "next";
import { LabScreen } from "@/lab/lab-screen";

export const metadata: Metadata = {
  title: "Voice lab",
  robots: { index: false, follow: false },
};

/**
 * Staging only: Next.js treats this file as a page only when the build adds the
 * `lab.tsx` page extension (`TORNIKA_LAB=1`, see next.config.ts). The device test adds
 * it to the Home Screen from this URL, so the installed app opens the lab.
 */
export default function LabEntry() {
  return (
    <>
      {/* Next.js only emits `mobile-web-app-capable`; iOS 18 needs the Apple name to open a
          Home Screen icon as a web app instead of a Safari bookmark. React hoists it. */}
      <meta name="apple-mobile-web-app-capable" content="yes" />
      <LabScreen />
    </>
  );
}
