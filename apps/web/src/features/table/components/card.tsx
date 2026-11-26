import { cn } from "@/lib/utils";
import { CARD_BACK_SRC, cardFaceSrc, type CardBack, type Rank, type Suit } from "../deck";

/** Sizes from the design: hand, hand strip, discard top, discard under, draw pile, examples, seat backs. */
const SIZE = {
  hand: "w-21.5 h-31.25",
  strip: "w-18 h-26.25",
  pile: "w-15.5 h-22.5",
  "pile-under": "w-14 h-20.5",
  draw: "w-11.5 h-16.75",
  example: "w-11 h-16",
  "seat-top": "w-6.5 h-9.5",
  "seat-side": "w-5 h-7.25",
} as const;
export type CardSize = keyof typeof SIZE;

/** Lifted rises 28 px with a copper outline; new is sage; a misplay is red. */
const STATE = {
  normal: "",
  lifted: "-translate-y-7 ring-2 ring-copper shadow-glow-copper",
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

/** A playing card: the owner's deck art, face or back. Faces never mirror. */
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
    <img
      src={cardFaceSrc(props.rank, props.suit)}
      alt={props.label}
      width={240}
      height={350}
      draggable={false}
      data-suit={props.suit}
      data-rank={props.rank}
      data-state={state}
      className={cn("rounded-sm", common)}
      style={style}
    />
  );
}
