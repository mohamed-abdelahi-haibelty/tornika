import { ExternalLink } from "lucide-react";
import { CREDIT_NAME, CREDIT_URL } from "@/lib/config";
import { cn } from "@/lib/utils";

/**
 * "Designed & built by Mohamed Abdellahi Haibelty": the designer's name links to his
 * website in a new tab. `label` is the translated lead-in, so the static rules page can
 * use it without the app's translations.
 */
export function CreditLink({
  label,
  className,
  tabIndex,
}: {
  label: string;
  className?: string;
  /** -1 where the credit sits inside a hidden layer (the splash). */
  tabIndex?: number;
}) {
  return (
    <p className={cn("text-center text-small text-muted", className)}>
      {label}{" "}
      <a
        href={CREDIT_URL}
        target="_blank"
        rel="noopener noreferrer"
        {...(tabIndex !== undefined && { tabIndex })}
        dir="ltr"
        className="inline-flex items-center gap-1 font-semibold whitespace-nowrap text-copper-text underline decoration-copper/50 underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-copper/50"
      >
        {CREDIT_NAME}
        <ExternalLink aria-hidden className="size-3.5" />
      </a>
    </p>
  );
}
