import { card } from "@tornika/engine";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { IntlProvider } from "use-intl";
import en from "@/i18n/en.json";
import { HOWTO_STORAGE_KEY } from "@/features/howto/flag";
import { useNavigator } from "../navigator";
import { WalkthroughScreen } from "./walkthrough-screen";

vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

function renderAt(start: number) {
  render(
    <IntlProvider locale="en" messages={en} timeZone="UTC">
      <WalkthroughScreen start={start} />
    </IntlProvider>,
  );
}

const next = () => screen.getByRole("button", { name: en.howto.coach.next });
const stepTitle = () => screen.getByRole("heading", { level: 2 }).textContent;

function tap(element: HTMLElement) {
  fireEvent.pointerDown(element, { pointerId: 1, clientX: 100, clientY: 600 });
  fireEvent.pointerUp(element, { pointerId: 1, clientX: 100, clientY: 600 });
}

/** The hand's card button for an engine card code, by its catalogue label. */
function handCard(code: string) {
  const { cards } = en;
  const c = card(code);
  const rank = cards.ranks[String(c % 13) as keyof typeof cards.ranks];
  const suit = cards.suits[String(Math.floor(c / 13)) as keyof typeof cards.suits];
  return screen.getByRole("button", {
    name: cards.name.replace("{rank}", rank).replace("{suit}", suit),
  });
}

beforeEach(() => {
  localStorage.clear();
  useNavigator.setState({ stack: [], sheets: [] });
});

describe("walkthrough", () => {
  it("moves on with Next in a plain step", () => {
    renderAt(0);
    expect(stepTitle()).toBe(en.howto.steps["1"].title);
    fireEvent.click(next());
    expect(stepTitle()).toBe(en.howto.steps["2"].title);
  });

  it("step 2 waits for lift-then-play of a legal card", () => {
    renderAt(1);
    // No Next: the coach says to try it on the table, and a finger points at a legal card.
    expect(screen.queryByRole("button", { name: en.howto.coach.next })).toBeNull();
    expect(screen.getByText(en.howto.coach.tryIt)).toBeTruthy();
    // A wrong card (9 of Pique on the 5 of Carreau) drops back; the step stays.
    tap(handCard("9S"));
    tap(handCard("9S"));
    expect(stepTitle()).toBe(en.howto.steps["2"].title);
    expect(screen.getByText(en.howto.hint.tapCard)).toBeTruthy();
    // A single tap only lifts; the finger then asks for the second tap.
    tap(handCard("2D"));
    expect(stepTitle()).toBe(en.howto.steps["2"].title);
    expect(screen.getByText(en.howto.hint.tapAgain)).toBeTruthy();
    tap(handCard("2D"));
    expect(stepTitle()).toBe(en.howto.steps["3"].title);
  });

  it("step 7 waits for the Last card tap", () => {
    renderAt(6);
    expect(screen.queryByRole("button", { name: en.howto.coach.next })).toBeNull();
    expect(screen.getByText(en.howto.coach.tryIt)).toBeTruthy();
    expect(screen.getByText(en.howto.hint.tapLastCard)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: new RegExp(en.table.lastCard) }));
    expect(screen.getByRole("heading", { name: en.howto.ready.title })).toBeTruthy();
  });

  it("Skip ends it and remembers the device saw the walkthrough offer", () => {
    renderAt(2);
    fireEvent.click(screen.getByRole("button", { name: en.howto.coach.skip }));
    expect(localStorage.getItem(HOWTO_STORAGE_KEY)).not.toBeNull();
    expect(useNavigator.getState().stack.at(-1)?.screen.name).not.toBe("walkthrough");
  });
});
