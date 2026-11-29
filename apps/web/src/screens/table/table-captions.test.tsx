import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { IntlProvider } from "use-intl";
import en from "@/i18n/en.json";
import type { AnimationJob } from "@/features/table/animation-queue";
import { useAnimations } from "@/features/table/animations";
import type { Lobby, Projection } from "@/features/table/store";
import { TableCaptions } from "./table-captions";

const view: Projection = {
  mode: "1v1",
  viewer: 0,
  dealerSeat: 1,
  turnSeat: 0,
  hand: [1, 2, 3],
  handCounts: [3, 5],
  drawPileCount: 30,
  topCard: 16,
  // The King of Diamonds is still the card to follow (R14.2).
  requiredSuit: 0,
  requiredRank: 12,
  declaredBy: null,
  openPlay: false,
  pendingAttack: null,
  lastCardCalled: [false, false],
  pendingEmptyHandTurn: null,
  drewThisTurn: false,
  winner: null,
  version: 9,
};

const occupant = (name: string) => ({
  userId: null,
  name,
  avatar: "seira",
  guest: true,
  bot: false,
  ready: true,
  connected: true,
  frame: "frame-copper" as const,
  cardBack: "back-classic" as const,
});
const lobby: Lobby = {
  type: "lobby",
  seats: [occupant("Seira"), occupant("Mika")],
  spectators: 0,
  host: 0,
  settings: { mode: "1v1", stake: "friendly", spectatorChat: true },
};

const job = (spec: Partial<AnimationJob> & Pick<AnimationJob, "kind">): AnimationJob => ({
  id: 1,
  start: 0,
  end: 1000,
  delay: 0,
  ...spec,
});

function show(active: AnimationJob[]) {
  act(() => {
    useAnimations.setState({ jobs: active, active, speed: 1 });
  });
}

describe("TableCaptions", () => {
  afterEach(() => {
    useAnimations.setState({ jobs: [], active: [], speed: 1 });
  });

  it("names the player and the card they played (moment 2)", () => {
    render(
      <IntlProvider locale="en" messages={en} timeZone="UTC">
        <TableCaptions view={view} lobby={lobby} />
      </IntlProvider>,
    );
    show([job({ kind: "play", event: { type: "CardPlayed", seat: 1, card: 4 } })]);
    const caption = screen.getByRole("status");
    expect(caption.textContent).toBe(
      en.table.captions.played.replace("{name}", "Mika").replace("{card}", "5 of Diamonds"),
    );
    expect(caption.dataset["captionTone"]).toBe("default");
  });

  it("a misplay names the wrong card and the card to follow, as an error (moment 7)", () => {
    render(
      <IntlProvider locale="en" messages={en} timeZone="UTC">
        <TableCaptions view={view} lobby={lobby} />
      </IntlProvider>,
    );
    show([
      job({
        id: 2,
        kind: "misplay",
        event: { type: "MisplayPenalized", seat: 1, card: 16, penalty: 1 },
      }),
    ]);
    const caption = screen.getByRole("status");
    expect(caption.textContent).toBe(
      en.table.captions.misplayOther
        .replace("{card}", "4 of Clubs")
        .replace("{top}", "King of Diamonds")
        .replace("{name}", "Mika"),
    );
    expect(caption.dataset["captionTone"]).toBe("error");
  });
});
