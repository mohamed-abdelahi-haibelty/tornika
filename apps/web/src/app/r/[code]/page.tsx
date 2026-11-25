import { PlaceholderScreen } from "@/screens/placeholder-screen";

/**
 * A static export needs at least one known parameter. Real invite codes are not known at
 * build time: the Worker's single-page-app fallback serves the app shell for any
 * `/r/<CODE>`, and the app reads the code from the address on entry.
 */
export function generateStaticParams() {
  return [{ code: "_" }];
}

export default function InviteEntry() {
  return <PlaceholderScreen />;
}
