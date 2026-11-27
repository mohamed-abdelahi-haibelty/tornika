import type { Metadata } from "next";
import { ComponentGallery } from "@/dev/component-gallery";

export const metadata: Metadata = {
  title: "Components",
  robots: { index: false, follow: false },
};

/** Hidden fidelity gallery: the Worker serves it only when `E2E=1`; `next dev` always. */
export default function ComponentGalleryEntry() {
  return <ComponentGallery />;
}
