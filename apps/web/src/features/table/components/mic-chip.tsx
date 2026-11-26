import { Mic, MicOff } from "lucide-react";
import { cn } from "@/lib/utils";

/** Waveform bar heights (in spacing steps) while talking. */
const BARS = [1.5, 3, 4, 2.5, 3.5] as const;
const BAR_HEIGHT = { 1.5: "h-1.5", 2.5: "h-2.5", 3: "h-3", 3.5: "h-3.5", 4: "h-4" } as const;

interface MicChipProps {
  talking: boolean;
  muted?: boolean;
  /** Accessible name, e.g. "Mika is talking" or "Mic off". */
  label: string;
  className?: string;
}

/** The 26-high mic chip on a seat: sage waveform while talking, muted mic otherwise. */
export function MicChip({ talking, muted = false, label, className }: MicChipProps) {
  return (
    <span
      role="img"
      aria-label={label}
      className={cn(
        "inline-flex h-6.5 items-center gap-1.5 rounded-sm border border-line bg-background/70 px-2.25 [&_svg]:size-3.75",
        muted ? "text-muted" : "text-ink-2",
        className,
      )}
    >
      {muted ? <MicOff aria-hidden /> : <Mic aria-hidden />}
      {talking && !muted && (
        <span className="inline-flex h-4 items-center gap-0.5">
          {BARS.map((height, index) => (
            <i key={index} className={cn("block w-0.5 rounded-full bg-sage", BAR_HEIGHT[height])} />
          ))}
        </span>
      )}
    </span>
  );
}
