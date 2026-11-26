import { Check } from "lucide-react";
import { avatarSrc, CHARACTERS, type CharacterKey } from "@/lib/characters";
import { cn } from "@/lib/utils";

interface CharacterPickerProps {
  value: CharacterKey;
  onChange: (key: CharacterKey) => void;
  /** Accessible name of the group, e.g. "All characters". */
  label: string;
  className?: string;
}

/** The 15 characters in a 5-column grid; the chosen one has a copper ring and a check. */
export function CharacterPicker({ value, onChange, label, className }: CharacterPickerProps) {
  return (
    <div role="radiogroup" aria-label={label} className={cn("grid grid-cols-5 gap-3", className)}>
      {CHARACTERS.map(({ key, name }) => {
        const selected = key === value;
        return (
          <button
            key={key}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={name}
            onClick={() => {
              onChange(key);
            }}
            className={cn(
              "relative aspect-square w-full rounded-full p-0.75 outline-none focus-visible:ring-3 focus-visible:ring-copper/60",
              selected ? "bg-linear-160 from-copper to-copper-deep shadow-glow-copper" : "bg-line",
            )}
          >
            <img
              src={avatarSrc(key)}
              alt=""
              width={256}
              height={256}
              className="size-full rounded-full border-2 border-background bg-surface object-cover"
            />
            {selected && (
              <span className="absolute -end-0.5 -bottom-0.5 grid size-5.5 place-items-center rounded-full bg-copper text-background">
                <Check aria-hidden className="size-3.5" strokeWidth={3} />
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
