import type { Metadata } from "next";
import { GuideScreen } from "@/lab/guide-screen";

export const metadata: Metadata = {
  title: "دليل تجربة الصوت",
  robots: { index: false, follow: false },
};

/** Staging only, like `/lab`: exported only with the `lab.tsx` page extension (`TORNIKA_LAB=1`). */
export default function GuideEntry() {
  return <GuideScreen />;
}
