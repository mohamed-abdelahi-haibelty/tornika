import { DEFAULT_AVATAR } from "@tornika/protocol/config";
import { avatarSrc, isCharacterKey } from "@/lib/characters";
import { cn } from "@/lib/utils";

/** A character in the copper frame (the default frame; others arrive with the shop). */
export function AvatarRing({ character, className }: { character: string; className?: string }) {
  return (
    <span
      className={cn(
        "block shrink-0 rounded-full bg-linear-160 from-copper to-copper-deep p-1",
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
