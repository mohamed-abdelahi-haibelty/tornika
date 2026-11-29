import { REF_PATTERN } from "@tornika/protocol";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { IntlProvider } from "use-intl";
import en from "@/i18n/en.json";
import { reportBrowserError } from "@/lib/monitoring";
import { ScreenErrorBoundary } from "./screen-error-boundary";

vi.mock("@/lib/monitoring", () => ({ reportBrowserError: vi.fn() }));

let broken = true;
function Fragile() {
  if (broken) throw new TypeError("secret detail");
  return <p>Recovered</p>;
}

function renderBoundary(onHome = vi.fn()) {
  return render(
    <IntlProvider locale="en" messages={en} timeZone="UTC">
      <ScreenErrorBoundary screen="home" onHome={onHome}>
        <Fragile />
      </ScreenErrorBoundary>
    </IntlProvider>,
  );
}

describe("screen error boundary", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    broken = true;
  });

  it("shows the friendly error screen with a reference ID instead of a blank page", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null));
    renderBoundary();

    expect(screen.getByRole("heading", { name: "Something went wrong" })).toBeTruthy();
    expect(screen.queryByText(/secret detail/)).toBeNull();
    const reference = screen.getByText(/^Reference/).textContent.replace("Reference ", "");
    expect(reference).toMatch(REF_PATTERN);
    expect(reportBrowserError).toHaveBeenCalledWith(expect.any(TypeError), {
      ref: reference,
      screen: "home",
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe("/api/telemetry");
    expect(JSON.parse(typeof init?.body === "string" ? init.body : "")).toEqual({
      kind: "error",
      ref: reference,
      screen: "home",
      name: "TypeError",
    });
  });

  it("renders the screen again on Try again, and goes Home on Home", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null));
    const onHome = vi.fn();
    renderBoundary(onHome);

    fireEvent.click(screen.getByRole("button", { name: "Home" }));
    expect(onHome).toHaveBeenCalledTimes(1);

    broken = false;
    act(() => {
      fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    });
    expect(screen.getByText("Recovered")).toBeTruthy();
  });
});
