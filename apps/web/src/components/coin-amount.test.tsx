import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CoinAmount, formatCoins } from "./coin-amount";

describe("CoinAmount", () => {
  it("prints Western digits in Arabic", () => {
    const text = formatCoins(1234567, "ar");
    expect(text).toMatch(/^1\D?234\D?567$/);
    expect(text).not.toMatch(/[٠-٩۰-۹]/);
  });

  it("uses each locale's grouping", () => {
    expect(formatCoins(12450, "en")).toBe("12,450");
    expect(formatCoins(12450, "fr")).toMatch(/^12\D450$/);
  });

  it("renders as a left-to-right isolate inside right-to-left text", () => {
    const { container } = render(<CoinAmount value={5000} locale="ar" />);
    const amount = container.querySelector("bdi");
    expect(amount?.getAttribute("dir")).toBe("ltr");
    expect(amount?.textContent).toMatch(/^5\D?000$/);
  });
});
