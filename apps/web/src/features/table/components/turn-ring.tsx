import { useId } from "react";
import type { SeatPosition } from "../seats";

/** Screen angle of each seat around the ring (SVG degrees: 0 is right, 90 is down). */
const ANGLE: Record<SeatPosition, number> = { bottom: 90, right: 0, top: -90, left: -180 };
/** The arcs stop short of each seat by this many degrees. */
const GAP = 20;
const R = 84;
const C = 88;

function point(degrees: number) {
  const radians = (degrees * Math.PI) / 180;
  return `${(C + R * Math.cos(radians)).toFixed(2)} ${(C + R * Math.sin(radians)).toFixed(2)}`;
}

/**
 * The turn ring around the piles: one arc from each seat to the next in turn order
 * (bottom → right → top → left, never mirrored), with an arrowhead; the arc into the
 * active seat is copper, the others sage. Four arcs in 2v2, two in 1v1.
 */
export function TurnRing({
  order,
  active,
  className,
}: {
  /** Seat positions in turn order. */
  order: readonly SeatPosition[];
  active: SeatPosition | null;
  className?: string;
}) {
  const id = useId();
  return (
    <svg viewBox="0 0 176 176" aria-hidden className={className}>
      <defs>
        {(["copper", "sage"] as const).map((tone) => (
          <marker
            key={tone}
            id={`${id}-${tone}`}
            viewBox="0 0 10 10"
            refX="6"
            refY="5"
            markerWidth="5"
            markerHeight="5"
            orient="auto-start-reverse"
          >
            <path d="M0 0L10 5L0 10z" className={tone === "copper" ? "fill-copper" : "fill-sage"} />
          </marker>
        ))}
      </defs>
      <circle cx={C} cy={C} r={R - 22} className="fill-none stroke-line" strokeDasharray="3 5" />
      {order.map((from, index) => {
        const to = order[(index + 1) % order.length] ?? from;
        let end = ANGLE[to];
        const start = ANGLE[from];
        // Turn order runs counter-clockwise on screen: angles decrease from seat to seat.
        while (end >= start) end -= 360;
        const tone = to === active ? "copper" : "sage";
        return (
          <path
            key={from}
            d={`M${point(start - GAP)}A${String(R)} ${String(R)} 0 0 0 ${point(end + GAP)}`}
            markerEnd={`url(#${id}-${tone})`}
            strokeWidth={tone === "copper" ? 2.5 : 1.75}
            strokeLinecap="round"
            className={tone === "copper" ? "fill-none stroke-copper" : "fill-none stroke-sage/70"}
          />
        );
      })}
    </svg>
  );
}
