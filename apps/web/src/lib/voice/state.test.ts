import { expect, it } from "vitest";
import { voiceTransition, type VoiceEvent, type VoiceState } from "./state";

const paths: [string, VoiceEvent[], VoiceState[]][] = [
  [
    "capture and degradation",
    ["request", "granted", "connected", "disconnected", "graceExpired", "connected", "leave"],
    ["requesting", "connecting", "live", "degraded", "reconnecting", "live", "idle"],
  ],
  [
    "transient failure",
    ["request", "granted", "connected", "disconnected", "connected"],
    ["requesting", "connecting", "live", "degraded", "live"],
  ],
  [
    "without permission",
    ["request", "denied", "request", "granted", "connected"],
    ["requesting", "noMic", "requesting", "connecting", "live"],
  ],
  [
    "background recovery needing a tap",
    [
      "request",
      "granted",
      "connected",
      "interrupt",
      "visible",
      "needsTap",
      "request",
      "granted",
      "connected",
    ],
    [
      "requesting",
      "connecting",
      "live",
      "interrupted",
      "resuming",
      "tapNeeded",
      "requesting",
      "connecting",
      "live",
    ],
  ],
  [
    "foreground recovery",
    [
      "request",
      "granted",
      "connected",
      "interrupt",
      "visible",
      "connected",
      "networkChanged",
      "connected",
    ],
    ["requesting", "connecting", "live", "interrupted", "resuming", "live", "reconnecting", "live"],
  ],
  [
    "seated again without a tap (reload, seat change), then the tap",
    ["request", "needsTap", "request", "granted", "connected"],
    ["requesting", "tapNeeded", "requesting", "connecting", "live"],
  ],
  [
    "failed ICE",
    ["request", "granted", "failed", "connected"],
    ["requesting", "connecting", "reconnecting", "live"],
  ],
];

it.each(paths)("%s", (_name, events, states) => {
  let state: VoiceState = "idle";
  expect(
    events.map((event) => {
      state = voiceTransition(state, event);
      return state;
    }),
  ).toEqual(states);
});

it("keeps delayed ICE and permission events from overriding away, no mic or an idle table", () => {
  expect(voiceTransition("interrupted", "connected")).toBe("interrupted");
  expect(voiceTransition("noMic", "connected")).toBe("noMic");
  expect(voiceTransition("idle", "granted")).toBe("idle");
});
