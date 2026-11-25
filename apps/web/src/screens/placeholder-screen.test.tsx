import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PRODUCT_NAME } from "@/lib/config";
import { PlaceholderScreen } from "./placeholder-screen";

describe("PlaceholderScreen", () => {
  it("names the product in the page heading", () => {
    render(<PlaceholderScreen />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(PRODUCT_NAME);
  });
});
