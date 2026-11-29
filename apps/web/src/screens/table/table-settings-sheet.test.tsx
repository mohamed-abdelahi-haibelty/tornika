import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { IntlProvider } from "use-intl";
import en from "@/i18n/en.json";
import { DEFAULT_SETTINGS, SETTINGS_STORAGE_KEY, useSettings } from "@/lib/settings";
import { useNavigator } from "../navigator";
import { SheetOutlet } from "../sheet-outlet";

// jsdom has no ResizeObserver; the Radix slider measures its thumb with one.
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

function renderSheet() {
  useNavigator.getState().openSheet({ name: "tableSettings" });
  render(
    <IntlProvider locale="en" messages={en} timeZone="UTC">
      <SheetOutlet />
    </IntlProvider>,
  );
}

beforeEach(() => {
  localStorage.clear();
  useSettings.setState(DEFAULT_SETTINGS);
  useNavigator.setState({ sheets: [] });
});

describe("table settings sheet", () => {
  it("has the game sounds' own volume slider and mute, separate from voice", () => {
    renderSheet();
    const slider = screen.getByRole("slider", { name: en.settings.soundsVolume });
    expect(slider.getAttribute("aria-valuenow")).toBe("50");
    fireEvent.keyDown(slider, { key: "ArrowRight" });
    expect(useSettings.getState().effectsVolume).toBeCloseTo(0.55);

    fireEvent.click(screen.getByRole("switch", { name: en.settings.mute }));
    expect(useSettings.getState().effectsMuted).toBe(true);
    // The choice is remembered on the device.
    expect(JSON.parse(localStorage.getItem(SETTINGS_STORAGE_KEY) ?? "{}")).toMatchObject({
      effectsMuted: true,
    });
  });

  it("switches haptics off and overrides the system's motion setting", () => {
    renderSheet();
    fireEvent.click(screen.getByRole("switch", { name: en.settings.haptics }));
    expect(useSettings.getState().haptics).toBe(false);
    fireEvent.click(screen.getByRole("radio", { name: en.settings.motionOptions.reduced }));
    expect(useSettings.getState().motion).toBe("reduced");
    fireEvent.click(screen.getByRole("radio", { name: en.settings.speedOptions.fast }));
    expect(useSettings.getState().animationSpeed).toBe("fast");
  });

  it("keeps the four-colour deck hidden until its art exists", () => {
    renderSheet();
    expect(screen.queryByRole("switch", { name: en.settings.fourColour })).toBeNull();
  });
});
