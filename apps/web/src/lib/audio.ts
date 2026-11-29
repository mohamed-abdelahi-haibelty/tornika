import { type Settings, useSettings } from "./settings";

/** The app's one Web Audio context: game sounds and voice levels share it. */
let context: AudioContext | null = null;
/** The window that unlocked audio, to rebuild the context on it. */
let owner: (Window & typeof globalThis) | null = null;
/** The effects bus: every effect goes through this gain (volume, mute, ducking). */
let bus: GainNode | null = null;
let ducked = false;

interface AudioSessionNavigator {
  /** Safari 16.4+: how the page's audio mixes with the phone's (voice-and-platform). */
  audioSession?: { type: string };
}

/**
 * The loudest the effects bus goes, as a gain. Voice plays at full gain (1), so even at
 * full slider the effects stay well under it; the default slider (0.5) gives 0.125.
 */
export const EFFECTS_MAX_GAIN = 0.25;
/** How far effects drop while someone speaks (the voice client calls `duckEffects`). */
export const DUCK_FACTOR = 0.35;

/** The effects bus gain for the given settings. */
export function effectsGain(
  settings: Pick<Settings, "effectsVolume" | "effectsMuted"> &
    Partial<Pick<Settings, "silentMode">>,
  duck = false,
): number {
  if (settings.effectsMuted || (settings.silentMode !== undefined && settings.silentMode !== "off"))
    return 0;
  return settings.effectsVolume * EFFECTS_MAX_GAIN * (duck ? DUCK_FACTOR : 1);
}

function applyGain(): void {
  if (bus === null || context === null) return;
  bus.gain.setTargetAtTime(effectsGain(useSettings.getState(), ducked), context.currentTime, 0.03);
}

/** Lowers the effects while anyone speaks on voice (wired by the voice client). */
export function duckEffects(on: boolean): void {
  ducked = on;
  applyGain();
}

/**
 * Coming back to the app: a suspended or interrupted context resumes; a closed one (iOS
 * can close it in the background) is rebuilt, with a fresh bus. Decoded buffers are not
 * tied to a context, so they are kept.
 */
export function reviveAudio(): void {
  if (owner === null || context === null) return;
  if (context.state === "closed") {
    context = new owner.AudioContext();
    bus = null;
  }
  if (context.state !== "running") context.resume().catch(() => undefined);
}

let listening = false;

/**
 * Must run synchronously inside a tap: browsers allow audio only after a user gesture,
 * and iPhone sets its audio session for the page here. Creates the context on first use,
 * resumes it, and starts decoding the effect files once.
 */
export function unlockAudio(win: Window & typeof globalThis = window): void {
  const session = (win.navigator as Navigator & AudioSessionNavigator).audioSession;
  if (session !== undefined) session.type = "play-and-record";
  if (typeof win.AudioContext !== "function") return;
  const unlocked = context ?? new win.AudioContext();
  context = unlocked;
  owner = win;
  // The promise settles later; the call itself is what counts as inside the gesture.
  unlocked.resume().catch(() => undefined);
  if (!listening) {
    listening = true;
    win.document.addEventListener("visibilitychange", () => {
      if (win.document.visibilityState === "visible") reviveAudio();
    });
    useSettings.subscribe(applyGain);
  }
  if (typeof win.fetch === "function") void loadSounds(unlocked, win.fetch.bind(win));
}

/** The shared context, once a tap has unlocked it. */
export function audioContext(): AudioContext | null {
  return context;
}

/** Every file in `public/sfx/` (task 047, section 6). */
export const SFX_FILES = [
  "lift",
  "place-1",
  "place-2",
  "place-3",
  "place-4",
  "slide-1",
  "slide-2",
  "slide-3",
  "slide-4",
  "slide-5",
  "slide-6",
  "slide-7",
  "shuffle",
  "fan",
  "flip",
  "opp-card-whip",
  "your-turn",
  "opp-turn",
  "misplay",
  "misplay-stamp",
  "penalty",
  "ace",
  "ko",
  "sleep",
  "suit",
  "suit-shimmer",
  "pass",
  "last-card",
  "win-jingle",
  "win-cheers",
  "lose",
  "coins",
] as const;
export type SfxFile = (typeof SFX_FILES)[number];

const PLACE: readonly SfxFile[] = ["place-1", "place-2", "place-3", "place-4"];
const SLIDE: readonly SfxFile[] = [
  "slide-1",
  "slide-2",
  "slide-3",
  "slide-4",
  "slide-5",
  "slide-6",
  "slide-7",
];

/** One sound of a cue: a file (or a set of variations), its gain, and its delay. */
interface Layer {
  files: readonly SfxFile[];
  gain: number;
  /** Seconds after the cue starts. */
  delay?: number;
  /** A card sound: playback rate 0.95–1.05. */
  card?: boolean;
}

/** The table moments with a sound, and their files and gains (task 047, section 6). */
const CUES = {
  lift: [{ files: ["lift"], gain: 0.35, card: true }],
  place: [{ files: PLACE, gain: 0.9, card: true }],
  slide: [{ files: SLIDE, gain: 0.65, card: true }],
  deal: [{ files: SLIDE, gain: 0.55, card: true }],
  shuffle: [{ files: ["shuffle"], gain: 0.9 }],
  fan: [{ files: ["fan"], gain: 0.7 }],
  flip: [{ files: ["flip"], gain: 0.55, card: true }],
  oppWhip: [{ files: ["opp-card-whip"], gain: 0.45, card: true }],
  yourTurn: [{ files: ["your-turn"], gain: 0.75 }],
  oppTurn: [{ files: ["opp-turn"], gain: 0.35 }],
  misplay: [
    { files: ["misplay"], gain: 0.8 },
    { files: ["misplay-stamp"], gain: 0.6 },
  ],
  penalty: [{ files: ["penalty"], gain: 0.55 }],
  ace: [{ files: ["ace"], gain: 0.85 }],
  ko: [{ files: ["ko"], gain: 1 }],
  sleep: [{ files: ["sleep"], gain: 0.75 }],
  suit: [
    { files: ["suit"], gain: 0.7 },
    { files: ["suit-shimmer"], gain: 0.5 },
  ],
  pass: [{ files: ["pass"], gain: 0.55 }],
  lastCard: [{ files: ["last-card"], gain: 0.8 }],
  win: [
    { files: ["win-jingle"], gain: 0.8 },
    { files: ["win-cheers"], gain: 0.6, delay: 0.7 },
  ],
  lose: [{ files: ["lose"], gain: 0.6 }],
  coins: [{ files: ["coins"], gain: 0.7 }],
} as const satisfies Record<string, readonly Layer[]>;

export type SfxCue = keyof typeof CUES;

/** A source to start: what `playCue` hands to Web Audio. */
export interface PlannedSound {
  file: SfxFile;
  gain: number;
  rate: number;
  /** Seconds after now. */
  delay: number;
}

/**
 * Picks one of the variations at random, never the one played last (with more than one
 * to choose from).
 */
export function pickVariation(
  files: readonly SfxFile[],
  last: SfxFile | undefined,
  random: () => number,
): SfxFile {
  const choices = files.length > 1 ? files.filter((file) => file !== last) : files;
  const index = Math.min(choices.length - 1, Math.floor(random() * choices.length));
  const file = choices[index];
  if (file === undefined) throw new RangeError("a cue needs at least one file");
  return file;
}

/** A card sound's playback rate: 0.95–1.05. */
export function cardRate(random: () => number): number {
  return 0.95 + random() * 0.1;
}

/** R7 combo (task 047): the n-th sleep in a row plays faster and louder, capped. */
export function sleepComboTuning(combo: number): { rate: number; gain: number } {
  const step = Math.max(0, Math.floor(combo) - 1);
  return { rate: Math.min(1.36, 1 + 0.12 * step), gain: Math.min(1, 0.75 + 0.1 * step) };
}

/**
 * The sources one cue starts. `last` remembers the variation each set played last; it is
 * updated so the next call never repeats it.
 */
export function planCue(
  cue: SfxCue,
  options: { combo?: number },
  random: () => number,
  last: Map<readonly SfxFile[], SfxFile>,
): PlannedSound[] {
  const layers: readonly Layer[] = CUES[cue];
  return layers.map((layer) => {
    const file = pickVariation(layer.files, last.get(layer.files), random);
    if (layer.files.length > 1) last.set(layer.files, file);
    let { gain } = layer;
    let rate = layer.card === true ? cardRate(random) : 1;
    if (cue === "sleep") ({ rate, gain } = sleepComboTuning(options.combo ?? 1));
    return { file, gain, rate, delay: layer.delay ?? 0 };
  });
}

const buffers = new Map<SfxFile, AudioBuffer>();
let loading: Promise<void> | null = null;
const lastPlayed = new Map<readonly SfxFile[], SfxFile>();

/**
 * Fetches and decodes every effect once. A file that fails (offline, tests) stays silent;
 * this never throws.
 */
export function loadSounds(
  ctx: Pick<BaseAudioContext, "decodeAudioData">,
  fetcher: (url: string) => Promise<Pick<Response, "ok" | "arrayBuffer">>,
): Promise<void> {
  loading ??= Promise.all(
    SFX_FILES.map(async (file) => {
      try {
        const response = await fetcher(`/sfx/${file}.mp3`);
        if (!response.ok) return;
        buffers.set(file, await ctx.decodeAudioData(await response.arrayBuffer()));
      } catch {
        // A missing effect is silent; the visual cue and caption still carry the moment.
      }
    }),
  ).then(() => undefined);
  return loading;
}

/** How many effect files are decoded (diagnostics and tests). */
export function loadedSoundCount(): number {
  return buffers.size;
}

function effectsBus(ctx: AudioContext): GainNode {
  if (bus === null) {
    bus = ctx.createGain();
    bus.gain.value = effectsGain(useSettings.getState(), ducked);
    bus.connect(ctx.destination);
  }
  return bus;
}

/**
 * Plays one table moment's sound (task 047, section 6) through the effects bus, so the
 * effects volume, mute, silent mode and voice ducking apply. Silent until a tap unlocked
 * audio, while the context is not running, before the files are decoded, and when muted.
 * `combo` is the sleep combo count (1 for a single sleep).
 */
export function playCue(cue: SfxCue, options: { combo?: number } = {}): void {
  const ctx = context;
  if (ctx?.state !== "running") return;
  if (effectsGain(useSettings.getState()) === 0) return;
  const out = effectsBus(ctx);
  const now = ctx.currentTime + 0.005;
  for (const sound of planCue(cue, options, Math.random, lastPlayed)) {
    const buffer = buffers.get(sound.file);
    if (buffer === undefined) continue;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = sound.rate;
    const gain = ctx.createGain();
    gain.gain.value = sound.gain;
    source.connect(gain).connect(out);
    source.start(now + sound.delay);
  }
}

/**
 * The earlier effect names, still used by the table's event effects and game view; each
 * maps to its task 047 cue.
 */
export type Effect = "deal" | "place" | "draw" | "sleep" | "attack" | "win" | "tap" | "turn";

const EFFECT_CUES: Record<Effect, SfxCue> = {
  deal: "deal",
  place: "place",
  draw: "slide",
  sleep: "sleep",
  attack: "ace",
  win: "win",
  tap: "lift",
  turn: "yourTurn",
};

/** Plays an earlier-named effect as its recorded cue (see `playCue`). */
export function playEffect(effect: Effect): void {
  playCue(EFFECT_CUES[effect]);
}
