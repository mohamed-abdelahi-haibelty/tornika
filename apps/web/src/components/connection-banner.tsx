import { WifiOff } from "lucide-react";
import { Alert } from "@/components/ui/alert";

/**
 * Connection notices. With a `body`: the two-line card at the top of Home while the phone
 * is offline. Without: the 40-high banner over the table while its socket reconnects.
 */
export function ConnectionBanner({ title, body }: { title: string; body?: string }) {
  if (body === undefined) {
    return (
      <Alert>
        <WifiOff aria-hidden />
        <span>{title}</span>
      </Alert>
    );
  }
  return (
    <div
      role="status"
      className="flex items-start gap-3.5 rounded-xl border border-copper/40 bg-red/15 px-4 py-3.5 text-ink"
    >
      <WifiOff aria-hidden className="mt-1 size-5.5 shrink-0 text-copper-text" />
      <div className="flex flex-col gap-0.5">
        <span className="text-body-lg leading-tight font-semibold">{title}</span>
        <span className="text-small text-ink-2">{body}</span>
      </div>
    </div>
  );
}
