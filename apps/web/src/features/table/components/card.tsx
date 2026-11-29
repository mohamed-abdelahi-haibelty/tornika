import { cn } from "@/lib/utils";
import { CardIndex } from "./card-index";
import { CARD_BACK_SRC, cardFaceSrc, type CardBack, type Rank, type Suit } from "../deck";

/**
 * Sizes (table v2, task 047): hand fan, hand row, hand strip, discard top and the two
 * under it, draw pile, examples, seat backs. `fill` takes its parent's size (the hand row
 * narrows its cards for 11–12 cards).
 */
const SIZE = {
  hand: "w-26 h-38",
  row: "w-23.5 h-34.25",
  strip: "w-22 h-32",
  pile: "w-28 h-40.75",
  "pile-under": "w-28 h-40.75",
  draw: "w-25 h-36.5",
  example: "w-11 h-16",
  "seat-top": "w-10.5 h-15.25",
  "seat-side": "w-7.5 h-11",
  fill: "size-full",
} as const;
export type CardSize = keyof typeof SIZE;

/** Lifted rises 30 px with a 3 px copper outline; new is sage; a misplay is red. */
const STATE = {
  normal: "",
  lifted: "-translate-y-7.5 ring-3 ring-copper shadow-glow-copper",
  new: "ring-2 ring-sage shadow-glow-sage",
  misplay: "ring-2 ring-red shadow-glow-red",
} as const;
export type CardState = keyof typeof STATE;

/** Shop backs other than the classic one are hue-tinted placeholders of the classic art. */
const BACK_TINT: Record<CardBack, string> = {
  classic: "saturate-110",
  midnight: "hue-rotate-200 saturate-110",
  sage: "hue-rotate-110 saturate-110",
  ember: "hue-rotate-330 saturate-110",
};

interface CommonProps {
  size?: CardSize;
  state?: CardState;
  className?: string;
  style?: React.CSSProperties;
}

interface FaceProps extends CommonProps {
  rank: Rank;
  suit: Suit;
  /** Screen-reader name, e.g. "Valet Cœur" or «فالي كير». Never hints at legality. */
  label: string;
  back?: never;
}

interface BackProps extends CommonProps {
  back: CardBack;
  rank?: never;
  suit?: never;
  label?: never;
}

/** A playing card: the owner's deck art, face or back, with the big index on faces. Faces never mirror. */
export function Card(props: FaceProps | BackProps) {
  const { size = "hand", state = "normal", className, style } = props;
  const common = cn(
    "block shrink-0 select-none object-cover shadow-card",
    SIZE[size],
    STATE[state],
    className,
  );

  if (props.back !== undefined) {
    return (
      <img
        src={CARD_BACK_SRC}
        alt=""
        width={240}
        height={350}
        draggable={false}
        data-back={props.back}
        className={cn("rounded-xs", BACK_TINT[props.back], common)}
        style={style}
      />
    );
  }

  return (
    <span
      data-suit={props.suit}
      data-rank={props.rank}
      data-state={state}
      className={cn("tk-card relative rounded-sm", common)}
      style={style}
    >
      <img
        src={cardFaceSrc(props.rank, props.suit)}
        alt={props.label}
        width={240}
        height={350}
        draggable={false}
        className="block size-full rounded-sm object-cover"
      />
      <CardIndex rank={props.rank} suit={props.suit} />
    </span>
  );
}
