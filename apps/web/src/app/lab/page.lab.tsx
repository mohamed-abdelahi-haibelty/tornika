import type { Metadata } from "next";
import { LabScreen } from "@/lab/lab-screen";

export const metadata: Metadata = {
  title: "Voice lab",
  robots: { index: false, follow: false },
};

/**
 * Staging only: Next.js treats this file as a page only when the build adds the
 * `lab.tsx` page extension (`TORNIKA_LAB=1`, see next.config.ts).
 */
export default function LabEntry() {
  return <LabScreen />;
}
