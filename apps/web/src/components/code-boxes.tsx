import { TABLE_CODE_LENGTH } from "@tornika/protocol/config";
import { cn } from "@/lib/utils";

/**
 * A table code as six letter boxes, always left to right (codes are never mirrored).
 * `active` outlines the box being typed into.
 */
export function CodeBoxes({
  code,
  active,
  className,
}: {
  code: string;
  active?: number;
  className?: string;
}) {
  return (
    <span aria-hidden dir="ltr" className={cn("flex justify-center gap-2", className)}>
      {Array.from({ length: TABLE_CODE_LENGTH }, (_, index) => (
        <span
          key={index}
          className={cn(
            "grid h-14 w-11 place-items-center rounded-md border bg-background/60 font-display text-h1 leading-none",
            index === active ? "border-copper ring-2 ring-copper/25" : "border-line-2",
          )}
        >
          {code[index] ?? ""}
        </span>
      ))}
    </span>
  );
}
