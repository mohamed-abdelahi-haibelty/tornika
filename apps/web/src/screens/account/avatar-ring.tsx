import { DEFAULT_AVATAR } from "@tornika/protocol/config";
import { avatarSrc, isCharacterKey } from "@/lib/characters";
import { cn } from "@/lib/utils";

/** Each frame's ring (P35): gradient placeholders until the frames' art exists. */
const FRAME_RING: Record<string, string> = {
  "frame-copper": "from-copper to-copper-deep",
  "frame-sage": "from-sage to-sage/50",
  "frame-night": "from-team-b to-background-2",
  "frame-gold": "from-gold-text to-gold",
};

/** A character in its frame: the equipped one, else the copper default. */
export function AvatarRing({
  character,
  frame,
  className,
}: {
  character: string;
  frame?: string | null | undefined;
  className?: string;
}) {
  return (
    <span
      data-frame={frame ?? "frame-copper"}
      className={cn(
        "block shrink-0 rounded-full bg-linear-160 p-1",
        FRAME_RING[frame ?? "frame-copper"] ?? FRAME_RING["frame-copper"],
        className,
      )}
    >
      <img
        src={avatarSrc(isCharacterKey(character) ? character : DEFAULT_AVATAR)}
        alt=""
        width={256}
        height={256}
        className="size-full rounded-full border-2 border-background bg-surface object-cover"
      />
    </span>
  );
}
