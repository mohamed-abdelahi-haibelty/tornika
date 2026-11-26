import { useId } from "react";
import { cn } from "@/lib/utils";

/** Seigaiha wave rows: overlapping arcs on a 40 × 20 tile. */
const TILE_CENTRES = [
  [0, 0],
  [40, 0],
  [20, 10],
  [0, 20],
  [40, 20],
] as const;
const ARC_RADII = [20, 15.5, 11, 6.5] as const;

function WaveCorner({ corner }: { corner: "top-start" | "bottom-end" }) {
  const id = useId();
  const fadeFrom = corner === "top-start" ? "0" : "1";
  return (
    <svg
      viewBox="0 0 260 220"
      aria-hidden
      className={cn(
        "absolute h-55 w-65",
        corner === "top-start"
          ? "start-0 top-0 rtl:-scale-x-100"
          : "end-0 bottom-0 rtl:-scale-x-100",
      )}
    >
      <defs>
        <pattern id={`${id}-tile`} width="40" height="20" patternUnits="userSpaceOnUse">
          {TILE_CENTRES.map(([cx, cy]) => (
            <g key={`${String(cx)}-${String(cy)}`}>
              <circle cx={cx} cy={cy} r={20} className="fill-background" />
              {ARC_RADII.map((r) => (
                <circle
                  key={r}
                  cx={cx}
                  cy={cy}
                  r={r}
                  fill="none"
                  strokeWidth={0.8}
                  className="stroke-line"
                />
              ))}
            </g>
          ))}
        </pattern>
        <radialGradient id={`${id}-fade`} cx={fadeFrom} cy={fadeFrom} r="1">
          <stop offset="0" stopColor="white" stopOpacity={0.9} />
          <stop offset="1" stopColor="white" stopOpacity={0} />
        </radialGradient>
        <mask id={`${id}-mask`}>
          <rect width="260" height="220" fill={`url(#${id}-fade)`} />
        </mask>
      </defs>
      <rect width="260" height="220" fill={`url(#${id}-tile)`} mask={`url(#${id}-mask)`} />
    </svg>
  );
}

/**
 * The ground of every screen: the night gradient, seigaiha waves in two corners and a
 * faint diagonal sheen. Purely decorative; place it first inside a `relative` container.
 */
export function Backdrop({ className }: { className?: string }) {
  return (
    <div
      aria-hidden
      className={cn(
        "pointer-events-none absolute inset-0 -z-10 overflow-hidden bg-radial-[120%_80%_at_70%_0%] from-background-2 via-background via-55% to-background",
        className,
      )}
    >
      <WaveCorner corner="top-start" />
      <WaveCorner corner="bottom-end" />
      <div className="absolute inset-0 bg-linear-115 from-transparent from-30% via-ink/3 via-45% to-transparent to-60%" />
    </div>
  );
}
