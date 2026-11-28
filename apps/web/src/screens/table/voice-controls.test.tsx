import { render, screen } from "@testing-library/react";
import { IntlProvider } from "use-intl";
import { expect, it } from "vitest";
import { useTableVoice } from "@/lib/voice/table-voice";
import type { VoiceState } from "@/lib/voice/state";
import en from "@/i18n/en.json";
import { VoiceButton } from "./voice-controls";

const cases: [VoiceState, boolean, string][] = [
  ["live", false, en.voice.micOn],
  ["live", true, en.voice.micOff],
  ["noMic", false, en.voice.noMic],
  ["connecting", false, en.voice.connecting],
  ["interrupted", false, en.voice.away],
];

it.each(cases)("shows the %s microphone state (muted=%s)", (state, muted, label) => {
  useTableVoice.setState({ state, muted });
  render(
    <IntlProvider locale="en" messages={en} timeZone="UTC">
      <VoiceButton />
    </IntlProvider>,
  );
  expect(screen.getByRole("button", { name: label }).getAttribute("aria-pressed")).toBe(
    String(muted),
  );
});
