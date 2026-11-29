import type { Metadata } from "next";
import { CopyReview } from "@/lab/copy-review";

export const metadata: Metadata = {
  title: "مراجعة النصوص",
  robots: { index: false, follow: false },
};

/** Staging only, like `/lab`: exported only with the `lab.tsx` page extension (`TORNIKA_LAB=1`). */
export default function CopyEntry() {
  return <CopyReview />;
}
