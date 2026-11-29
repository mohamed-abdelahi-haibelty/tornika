import { type Settings, useSettings } from "./settings";

/** The app's one Web Audio context: game sounds (and later voice levels) share it. */
let context: AudioContext | null = null;
/** The window that unlocked audio, to rebuild the context on it. */
let owner: (Window & typeof globalThis) | null = null;
/** The effects bus: every effect goes through this gain (volume, mute, ducking). */
let bus: GainNode | null = null;
let noise: AudioBuffer | null = null;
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
 * can close it in the background) is rebuilt, with a fresh bus.
 */
export function reviveAudio(): void {
  if (owner === null || context === null) return;
  if (context.state === "closed") {
    context = new owner.AudioContext();
    bus = null;
    noise = null;
  }
  if (context.state !== "running") context.resume().catch(() => undefined);
}

let listening = false;

/**
 * Must run synchronously inside a tap: browsers allow audio only after a user gesture,
 * and iPhone sets its audio session for the page here. Creates the context on first use
 * and resumes it (a suspended or interrupted context comes back too).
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
}

/** The shared context, once a tap has unlocked it. */
export function audioContext(): AudioContext | null {
  return context;
}

/** The short game effects (game-ux "Sound"); coins join with the wallet. */
export type Effect = "deal" | "place" | "draw" | "sleep" | "attack" | "win" | "tap" | "turn";

function effectsBus(ctx: AudioContext): GainNode {
  if (bus === null) {
    bus = ctx.createGain();
    bus.gain.value = effectsGain(useSettings.getState(), ducked);
    bus.connect(ctx.destination);
  }
  return bus;
}

function noiseBuffer(ctx: AudioContext): AudioBuffer {
  if (noise === null) {
    const length = Math.floor(ctx.sampleRate * 0.25);
    noise = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = noise.getChannelData(0);
    // Deterministic noise (no Math.random): a simple LCG is plenty for a card swish.
    let seed = 22_695_477;
    for (let i = 0; i < length; i++) {
      seed = (seed * 1_103_515_245 + 12_345) >>> 0;
      data[i] = seed / 2_147_483_648 - 1;
    }
  }
  return noise;
}

/** A tone with a fast attack and exponential decay. */
function tone(
  ctx: AudioContext,
  out: AudioNode,
  at: number,
  options: { freq: number; to?: number; length: number; type?: OscillatorType; level?: number },
): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = options.type ?? "sine";
  osc.frequency.setValueAtTime(options.freq, at);
  if (options.to !== undefined)
    osc.frequency.exponentialRampToValueAtTime(options.to, at + options.length);
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(options.level ?? 0.6, at + 0.005);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + options.length);
  osc.connect(gain).connect(out);
  osc.start(at);
  osc.stop(at + options.length + 0.02);
}

/** A filtered noise burst (card swish, felt thump). */
function swish(
  ctx: AudioContext,
  out: AudioNode,
  at: number,
  options: { filter: BiquadFilterType; freq: number; to?: number; length: number; level?: number },
): void {
  const source = ctx.createBufferSource();
  source.buffer = noiseBuffer(ctx);
  const filter = ctx.createBiquadFilter();
  filter.type = options.filter;
  filter.frequency.setValueAtTime(options.freq, at);
  if (options.to !== undefined)
    filter.frequency.exponentialRampToValueAtTime(options.to, at + options.length);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(options.level ?? 0.8, at);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + options.length);
  source.connect(filter).connect(gain).connect(out);
  source.start(at);
  source.stop(at + options.length + 0.02);
}

/**
 * Plays one effect, synthesised on the spot (no audio files to download). Silent until a
 * tap unlocked audio, while the context is not running, and when muted.
 */
export function playEffect(effect: Effect): void {
  const ctx = context;
  if (ctx?.state !== "running") return;
  const settings = useSettings.getState();
  if (effectsGain(settings) === 0) return;
  const out = effectsBus(ctx);
  const at = ctx.currentTime + 0.005;
  switch (effect) {
    case "tap":
      tone(ctx, out, at, { freq: 880, length: 0.04, level: 0.35 });
      return;
    case "place":
      swish(ctx, out, at, { filter: "lowpass", freq: 1800, length: 0.07 });
      tone(ctx, out, at, { freq: 190, to: 120, length: 0.07, level: 0.5 });
      return;
    case "draw":
      swish(ctx, out, at, { filter: "bandpass", freq: 1200, to: 2600, length: 0.12, level: 0.7 });
      return;
    case "deal":
      for (let i = 0; i < 6; i++) {
        swish(ctx, out, at + i * 0.07, {
          filter: "highpass",
          freq: 2400,
          length: 0.045,
          level: 0.5,
        });
      }
      return;
    case "sleep":
      tone(ctx, out, at, { freq: 660, length: 0.14, level: 0.4 });
      tone(ctx, out, at + 0.14, { freq: 440, length: 0.22, level: 0.4 });
      return;
    case "attack":
      tone(ctx, out, at, { freq: 190, to: 110, length: 0.16, type: "square", level: 0.25 });
      tone(ctx, out, at, { freq: 90, length: 0.2, level: 0.6 });
      return;
    case "turn":
      tone(ctx, out, at, { freq: 587, length: 0.12, level: 0.35 });
      tone(ctx, out, at + 0.11, { freq: 880, length: 0.2, level: 0.35 });
      return;
    case "win":
      [523, 659, 784, 1047].forEach((freq, i) => {
        tone(ctx, out, at + i * 0.09, { freq, length: 0.3, level: 0.4 });
      });
      return;
  }
}
