import { PRODUCT_NAME } from "@/lib/config";

/** Shown until the first real screens exist. */
export function PlaceholderScreen() {
  return (
    <main>
      <h1>{PRODUCT_NAME}</h1>
    </main>
  );
}
