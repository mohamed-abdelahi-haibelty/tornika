import { fireEvent, render, screen } from "@testing-library/react";
import { IntlProvider } from "use-intl";
import { afterEach, expect, it, vi } from "vitest";
import { effectsGain } from "@/lib/audio";
import en from "@/i18n/en.json";
import { DEFAULT_SETTINGS, useSettings } from "@/lib/settings";
import {
  leaveTableVoice,
  receiveTableVoice,
  requestTableMicrophone,
} from "@/lib/voice/table-voice";
import { CloudflareVoiceTransport } from "@/lib/voice/transport";
import { useNavigator } from "../navigator";
import { SilentButton } from "./silent-button";

afterEach(() => {
  leaveTableVoice();
  useSettings.setState(DEFAULT_SETTINGS);
  useNavigator.setState({ sheets: [] });
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
});

it("mutes the captured microphone and effects, and opens chat with focus requested", async () => {
  const track = {
    readyState: "live",
    enabled: true,
    muted: false,
    addEventListener: vi.fn(),
    stop: vi.fn(),
  };
  const mediaDevices = {
    getUserMedia: vi.fn().mockResolvedValue({ getAudioTracks: () => [track] }),
  };
  vi.stubGlobal("navigator", { mediaDevices });
  receiveTableVoice({ type: "welcome", protocol: "4.0.0", seat: 0, role: "player" });
  await requestTableMicrophone();
  render(
    <IntlProvider locale="en" messages={en} timeZone="UTC">
      <SilentButton />
    </IntlProvider>,
  );
  const toggle = screen.getByRole("button", { name: en.silent.title });
  fireEvent.click(toggle);
  expect(track.enabled).toBe(false);
  expect(effectsGain(useSettings.getState())).toBe(0);
  expect(useSettings.getState().haptics).toBe(true);
  expect(useNavigator.getState().sheets.at(-1)).toEqual({ name: "chat", focusComposer: true });
  fireEvent.click(toggle);
  expect(track.enabled).toBe(true);
  expect(effectsGain(useSettings.getState())).toBeGreaterThan(0);
});

it("includes incoming audio when the full mute gesture is used", () => {
  const incoming = vi.spyOn(CloudflareVoiceTransport.prototype, "muteIncoming");
  render(
    <IntlProvider locale="en" messages={en} timeZone="UTC">
      <SilentButton />
    </IntlProvider>,
  );
  fireEvent.keyDown(screen.getByRole("button", { name: en.silent.title }), {
    key: "Enter",
    shiftKey: true,
  });
  expect(incoming).toHaveBeenCalledWith(true);
  expect(useSettings.getState().silentMode).toBe("all");
});
