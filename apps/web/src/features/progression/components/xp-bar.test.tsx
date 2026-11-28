import { render, screen } from "@testing-library/react";
import { IntlProvider } from "use-intl";
import { describe, expect, it } from "vitest";
import en from "@/i18n/en.json";
import { XpBar } from "./xp-bar";

function show(level: number, xpIntoLevel: number, xpForNext: number) {
  render(
    <IntlProvider locale="en" messages={en}>
      <XpBar level={level} xpIntoLevel={xpIntoLevel} xpForNext={xpForNext} />
    </IntlProvider>,
  );
  const bar = screen.getByRole("progressbar");
  return { bar, fill: screen.getByTestId("xp-fill") };
}

describe("XP bar (P30)", () => {
  it("at 0 XP into level 1: empty, level 1, 0 / 100 XP", () => {
    const { bar, fill } = show(1, 0, 100);
    expect(screen.getByText("Level 1")).toBeDefined();
    expect(screen.getByText("0 / 100 XP")).toBeDefined();
    expect(bar.getAttribute("aria-valuenow")).toBe("0");
    expect(fill.style.width).toBe("0%");
  });

  it("midway through level 3: half full", () => {
    const { fill } = show(3, 150, 300);
    expect(screen.getByText("Level 3")).toBeDefined();
    expect(screen.getByText("150 / 300 XP")).toBeDefined();
    expect(fill.style.width).toBe("50%");
  });

  it("just below the next level: still the current level, nearly full, with grouping", () => {
    const { bar, fill } = show(49, 4_899, 4_900);
    expect(screen.getByText("Level 49")).toBeDefined();
    expect(screen.getByText("4,899 / 4,900 XP")).toBeDefined();
    expect(bar.getAttribute("aria-valuemax")).toBe("4900");
    expect(Number.parseFloat(fill.style.width)).toBeGreaterThan(99);
    expect(Number.parseFloat(fill.style.width)).toBeLessThan(100);
  });
});
