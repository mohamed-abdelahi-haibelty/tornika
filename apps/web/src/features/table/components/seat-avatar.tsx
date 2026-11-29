import { Bot, LoaderCircle, Mic, MicOff, Moon, WifiOff } from "lucide-react";
import { Avatar, AvatarBadge, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { avatarSrc, type CharacterKey, type Expression } from "@/lib/characters";
import { cn } from "@/lib/utils";

const SIZE = { top: "size-17", side: "size-17.5", me: "size-11", small: "size-12" } as const;

export interface SeatAvatarLabels {
  micOn?: string;
  micOff?: string;
  noMic?: string;
  connecting?: string;
  silent?: string;
  away?: string;
  offline?: string;
  asleep?: string;
}

interface SeatAvatarProps {
  character: CharacterKey;
  expression?: Expression;
  /** The player's name, used as the image's text alternative. */
  name: string;
  size?: keyof typeof SIZE;
  /** Your team copper, the opponents blue-grey; neutral in 1v1 and lobbies. */
  team?: "a" | "b" | "neutral";
  /** Whose turn it is: a turning ring and a breathing halo (section 3). */
  turn?: boolean;
  /** The ring's colour: copper for you and your partner, cool for the others. */
  cue?: "copper" | "cool";
  /** Speaking on voice: sage ring. */
  speaking?: boolean;
  /** Under an Ace attack: red ring. */
  attacked?: boolean;
  mic?: "on" | "off" | "noMic" | "connecting";
  /** Silent mode on: moon badge (takes the mic badge's place). */
  silent?: boolean;
  presence?: "connected" | "away" | "offline";
  asleep?: boolean;
  /** Text of the "Last card!" tag, shown when the player called it. */
  lastCard?: string;
  labels?: SeatAvatarLabels;
  className?: string;
}

function badgeA11y(label: string | undefined) {
  return label === undefined ? { "aria-hidden": true } : { role: "img", "aria-label": label };
}

/**
 * A seated player's avatar with every state the table shows: team frame, turn glow,
 * speaking ring, attack ring, mic or moon badge, away/offline, asleep (Zz), Last card! tag.
 */
export function SeatAvatar({
  character,
  expression = "neutral",
  name,
  size = "side",
  team = "neutral",
  turn = false,
  cue = "copper",
  speaking = false,
  attacked = false,
  mic,
  silent = false,
  presence = "connected",
  asleep = false,
  lastCard,
  labels = {},
  className,
}: SeatAvatarProps) {
  const state = attacked ? "hit" : speaking ? "talk" : turn ? "glow" : "idle";
  const dim = asleep || presence !== "connected";
  return (
    // A table piece: badges keep their physical corner even when shown in Arabic chrome.
    <div dir="ltr" className={cn("relative inline-flex shrink-0 flex-col items-center", className)}>
      {turn && <TurnCue cue={cue} />}
      <Avatar team={team} state={state} dim={dim} className={SIZE[size]}>
        <AvatarImage src={avatarSrc(character, expression)} alt={name} width={256} height={256} />
        {presence === "away" && (
          <AvatarBadge {...badgeA11y(labels.away)}>
            <Bot />
          </AvatarBadge>
        )}
        {presence === "offline" && (
          <AvatarBadge className="text-red-text" {...badgeA11y(labels.offline)}>
            <WifiOff />
          </AvatarBadge>
        )}
        {presence === "connected" && silent && (
          <AvatarBadge className="text-gold-text" {...badgeA11y(labels.silent)}>
            <Moon />
          </AvatarBadge>
        )}
        {presence === "connected" && !silent && mic === "on" && (
          <AvatarBadge {...badgeA11y(labels.micOn)}>
            <Mic />
          </AvatarBadge>
        )}
        {presence === "connected" && !silent && mic === "connecting" && (
          <AvatarBadge className="text-muted" {...badgeA11y(labels.connecting)}>
            <LoaderCircle className="motion-safe:animate-spin" />
          </AvatarBadge>
        )}
        {presence === "connected" && !silent && (mic === "off" || mic === "noMic") && (
          <AvatarBadge
            className="text-muted"
            {...badgeA11y(mic === "noMic" ? labels.noMic : labels.micOff)}
          >
            <MicOff />
          </AvatarBadge>
        )}
      </Avatar>
      {asleep && (
        <span
          {...badgeA11y(labels.asleep)}
          className="absolute -end-1 -top-2 font-display text-title leading-none text-copper-text italic"
        >
          Zz
        </span>
      )}
      {lastCard !== undefined && (
        <>
          <span
            aria-hidden
            data-last-card-count=""
            className="num absolute -end-1.5 -top-1.5 grid size-6 place-items-center rounded-full border-2 border-background bg-copper text-small font-bold text-background"
          >
            1
          </span>
          <Badge dir="auto" variant="copper" className="absolute -bottom-3 whitespace-nowrap">
            {lastCard}
          </Badge>
        </>
      )}
    </div>
  );
}

/**
 * The active seat's cue: a halo that breathes behind the avatar and a ring of light that
 * turns around it. Both stop under reduced motion (the static ring stays).
 */
function TurnCue({ cue }: { cue: "copper" | "cool" }) {
  const colour = cue === "copper" ? "var(--color-copper)" : "var(--color-team-b)";
  return (
    <span aria-hidden data-turn-cue={cue} className="pointer-events-none absolute inset-0">
      <span
        className="tk-turn-halo absolute -inset-3 rounded-full"
        style={{
          background: `radial-gradient(circle, ${colour} 0%, transparent 68%)`,
          opacity: 0.8,
        }}
      />
      <span
        className="tk-turn-ring absolute -inset-1.5 rounded-full"
        style={{
          background: `conic-gradient(from 0deg, transparent 0deg, ${colour} 120deg, transparent 200deg, ${colour} 300deg, transparent 360deg)`,
          mask: "radial-gradient(farthest-side, transparent calc(100% - 3px), black calc(100% - 3px))",
        }}
      />
    </span>
  );
}
