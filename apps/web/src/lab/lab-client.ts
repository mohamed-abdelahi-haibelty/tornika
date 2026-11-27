/**
 * The staging voice lab's client: the room socket, one publishing and one receiving
 * `RTCPeerConnection` (each with its own SFU session), and the measurements. A
 * throwaway: the production voice client is written separately.
 */
import {
  type LabClientMessage,
  type LabError,
  type LabPeer,
  type LabServerMessage,
  labServerMessageSchema,
} from "@tornika/protocol/lab";
import {
  type RecoveryState,
  initialRecovery,
  onAudioSample,
  onHidden,
  onVisible,
} from "./recovery";
import { type OpusSettings, applyOpusSettings } from "@/lib/voice/sdp";
import { type LabSample, type StatsEntry, type StatsReading, readStats } from "./stats";

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [{ urls: "stun:stun.cloudflare.com:3478" }],
  bundlePolicy: "max-bundle",
};
const AUDIO_CONSTRAINTS: MediaTrackConstraints = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
  channelCount: 1,
};
/** Audio elements unlocked inside the Sit tap, one per remote track. */
const AUDIO_POOL = 9;
const SAMPLES_KEPT = 900;

export interface LabState {
  status: "connecting" | "joined" | "reconnecting" | "closed";
  peerId: string | null;
  peers: LabPeer[];
  sitting: boolean;
  publishing: boolean;
  muted: boolean;
  mic: "none" | "live" | "ended" | "denied";
  wakeLock: "none" | "on" | "released" | "unsupported";
  audioSession: string;
  pubIce: string;
  recvIce: string;
  sample: LabSample | null;
  samples: LabSample[];
  iceLog: string[];
  recovery: RecoveryState;
  lastError: LabError | null;
  /** The Opus settings of the current (or next) publication. */
  settings: OpusSettings;
}

export interface LabOptions {
  room: string;
  name: string;
  listenOnly: boolean;
  settings: OpusSettings;
  onChange: (state: LabState) => void;
}

type Reply =
  Extract<LabServerMessage, { requestId: string }> | Extract<LabServerMessage, { type: "error" }>;

/** A short silent WAV: playing it inside the tap unlocks an audio element for later. */
function silentWavUrl(): string {
  const samples = 800;
  const view = new DataView(new ArrayBuffer(44 + samples * 2));
  const text = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i));
  };
  text(0, "RIFF");
  view.setUint32(4, 36 + samples * 2, true);
  text(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, 8000, true);
  view.setUint32(28, 16000, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, "data");
  view.setUint32(40, samples * 2, true);
  return URL.createObjectURL(new Blob([view.buffer], { type: "audio/wav" }));
}

/** Copies the stats fields the lab reads out of a browser stats object. */
function toEntry(stats: RTCStats): StatsEntry {
  const entry: StatsEntry = { type: stats.type, id: stats.id };
  const numbers = [
    "currentRoundTripTime",
    "packetsReceived",
    "packetsLost",
    "jitter",
    "concealedSamples",
    "totalSamplesReceived",
    "audioLevel",
  ] as const;
  for (const key of numbers) {
    const value: unknown = Reflect.get(stats, key);
    if (typeof value === "number") entry[key] = value;
  }
  const kind: unknown = Reflect.get(stats, "kind");
  if (typeof kind === "string") entry.kind = kind;
  const state: unknown = Reflect.get(stats, "state");
  if (typeof state === "string") entry.state = state;
  const nominated: unknown = Reflect.get(stats, "nominated");
  if (typeof nominated === "boolean") entry.nominated = nominated;
  return entry;
}

async function gathered(pc: RTCPeerConnection): Promise<void> {
  if (pc.iceGatheringState === "complete") return;
  await new Promise<void>((resolve) => {
    const done = () => {
      if (pc.iceGatheringState === "complete") resolve();
    };
    pc.addEventListener("icegatheringstatechange", done);
    setTimeout(resolve, 1500);
  });
}

export class VoiceLab {
  private state: LabState;
  private socket: WebSocket | null = null;
  private stopped = false;
  private retries = 0;
  private pending = new Map<string, (reply: Reply) => void>();
  private nextRequest = 0;
  private mic: MediaStreamTrack | null = null;
  private pubPc: RTCPeerConnection | null = null;
  private recvPc: RTCPeerConnection | null = null;
  private subscribed = new Set<string>();
  private syncing = false;
  /** Counts subscription syncs asked for; a running sync repeats until it saw the last. */
  private syncRequests = 0;
  private audios: HTMLAudioElement[] = [];
  private wakeLock: WakeLockSentinel | null = null;
  private statsTimer: ReturnType<typeof setInterval> | null = null;
  private lastReading: StatsReading | null = null;
  private readonly startedAt = performance.now();
  constructor(private readonly options: LabOptions) {
    this.state = {
      status: "connecting",
      peerId: null,
      peers: [],
      sitting: false,
      publishing: false,
      muted: false,
      mic: "none",
      wakeLock: "none",
      audioSession: "not set",
      pubIce: "none",
      recvIce: "none",
      sample: null,
      samples: [],
      iceLog: [],
      recovery: initialRecovery,
      lastError: null,
      settings: options.settings,
    };
    document.addEventListener("visibilitychange", this.onVisibility);
    this.connect();
  }

  get current(): LabState {
    return this.state;
  }

  /** The Sit tap: unlock audio, set the iPhone audio session, capture, keep awake, publish. */
  async sit(): Promise<void> {
    if (this.state.sitting) return;
    const unlock = silentWavUrl();
    this.audios = Array.from({ length: AUDIO_POOL }, () => {
      const audio = new Audio(unlock);
      audio.autoplay = true;
      void audio.play().catch(() => undefined);
      return audio;
    });
    const session: unknown = Reflect.get(navigator, "audioSession");
    if (typeof session === "object" && session !== null) {
      Reflect.set(session, "type", "play-and-record");
      const type: unknown = Reflect.get(session, "type");
      this.set({ audioSession: typeof type === "string" ? type : "set" });
    } else {
      this.set({ audioSession: "unsupported" });
    }
    this.set({ sitting: true });
    await this.requestWakeLock();
    if (!this.options.listenOnly) {
      await this.capture();
      await this.publish();
    }
    this.startStats();
    void this.syncSubscriptions();
  }

  setMuted(muted: boolean): void {
    if (this.mic) this.mic.enabled = !muted;
    this.set({ muted });
    this.send({ type: "mute", muted });
  }

  /** New Opus settings take effect with a new publication (recaptures an ended mic). */
  async republish(settings: OpusSettings): Promise<void> {
    this.set({ settings });
    if (!this.state.sitting || this.options.listenOnly) return;
    if (this.mic?.readyState !== "live") await this.capture();
    await this.publish();
  }

  /** Listen-only check: asks to publish anyway; the server must refuse. */
  async forcePublish(): Promise<void> {
    await this.publish();
  }

  stop(): void {
    this.stopped = true;
    document.removeEventListener("visibilitychange", this.onVisibility);
    if (this.statsTimer) clearInterval(this.statsTimer);
    this.socket?.close(1000, "left");
    this.pubPc?.close();
    this.recvPc?.close();
    this.mic?.stop();
    void this.wakeLock?.release().catch(() => undefined);
    for (const audio of this.audios) audio.srcObject = null;
  }

  private connect(): void {
    const scheme = location.protocol === "https:" ? "wss" : "ws";
    const socket = new WebSocket(
      `${scheme}://${location.host}/api/lab/rooms/${this.options.room}/ws`,
    );
    this.socket = socket;
    socket.addEventListener("open", () => {
      this.send({
        type: "hello",
        name: this.options.name,
        listenOnly: this.options.listenOnly,
        ...(this.state.peerId === null ? {} : { peerId: this.state.peerId }),
      });
    });
    socket.addEventListener("message", (event) => {
      const parsed = labServerMessageSchema.safeParse(JSON.parse(String(event.data)));
      if (parsed.success) this.onMessage(parsed.data);
    });
    socket.addEventListener("close", () => {
      if (this.socket !== socket) return;
      for (const resolve of this.pending.values()) resolve({ type: "error", code: "SFU_FAILED" });
      this.pending.clear();
      if (this.stopped) {
        this.set({ status: "closed" });
        return;
      }
      this.set({ status: "reconnecting" });
      this.retries += 1;
      setTimeout(
        () => {
          this.connect();
        },
        Math.min(5000, 500 * this.retries),
      );
    });
  }

  private onMessage(message: LabServerMessage): void {
    switch (message.type) {
      case "welcome": {
        const rejoined = this.state.peerId !== null;
        this.retries = 0;
        this.set({ status: "joined", peerId: message.peerId, peers: message.snapshot.peers });
        if (rejoined && this.state.sitting) void this.afterReconnect();
        return;
      }
      case "peers":
        this.set({ peers: message.peers });
        void this.syncSubscriptions();
        return;
      case "echo":
      case "broadcast":
        return;
      case "error":
        if (message.requestId !== undefined) {
          this.resolve(message.requestId, message);
        } else {
          this.set({ lastError: message.code });
        }
        return;
      case "published":
      case "subscribed":
      case "answered":
      case "unpublished":
        this.resolve(message.requestId, message);
        return;
    }
  }

  /** The server forgets a closed socket's sessions: republish and resubscribe. */
  private async afterReconnect(): Promise<void> {
    this.recvPc?.close();
    this.recvPc = null;
    this.subscribed.clear();
    if (!this.options.listenOnly) {
      if (this.mic?.readyState !== "live") await this.capture();
      await this.publish();
    }
    void this.syncSubscriptions();
  }

  private resolve(requestId: string, reply: Reply): void {
    const resolve = this.pending.get(requestId);
    this.pending.delete(requestId);
    resolve?.(reply);
  }

  private request(message: Extract<LabClientMessage, { requestId: string }>): Promise<Reply> {
    return new Promise((resolve) => {
      this.pending.set(message.requestId, resolve);
      this.send(message);
    });
  }

  private send(message: LabClientMessage): void {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message));
  }

  private newRequestId(): string {
    this.nextRequest += 1;
    return `r${String(this.nextRequest)}`;
  }

  private async capture(): Promise<void> {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: AUDIO_CONSTRAINTS });
      this.mic?.stop();
      const track = stream.getAudioTracks()[0] ?? null;
      this.mic = track;
      if (track) {
        track.enabled = !this.state.muted;
        track.addEventListener("ended", () => {
          this.set({ mic: "ended" });
        });
      }
      this.set({ mic: track ? "live" : "none" });
    } catch {
      this.set({ mic: "denied" });
    }
  }

  private async publish(): Promise<void> {
    const pc = new RTCPeerConnection(RTC_CONFIG);
    const transceiver = pc.addTransceiver(this.mic ?? "audio", { direction: "sendonly" });
    this.watchIce(pc, "publish");
    const offer = await pc.createOffer();
    await pc.setLocalDescription({
      type: "offer",
      sdp: applyOpusSettings(offer.sdp ?? "", this.state.settings),
    });
    await gathered(pc);
    const sdp = pc.localDescription?.sdp ?? "";
    const reply = await this.request({
      type: "publish",
      requestId: this.newRequestId(),
      offer: { type: "offer", sdp },
      mid: transceiver.mid ?? "0",
    });
    if (reply.type !== "published") {
      pc.close();
      this.set({ lastError: reply.type === "error" ? reply.code : "SFU_FAILED" });
      return;
    }
    await pc.setRemoteDescription({
      type: "answer",
      sdp: applyOpusSettings(reply.answer.sdp, this.state.settings),
    });
    const parameters = transceiver.sender.getParameters();
    const encoding = parameters.encodings[0];
    if (encoding) {
      encoding.maxBitrate = this.state.settings.bitrateKbps * 1000;
      await transceiver.sender.setParameters(parameters).catch(() => undefined);
    }
    this.pubPc?.close();
    this.pubPc = pc;
    this.set({ publishing: true, lastError: null });
  }

  /** Subscribes to new publishers, one SDP exchange at a time. */
  private async syncSubscriptions(): Promise<void> {
    if (!this.state.sitting) return;
    this.syncRequests += 1;
    if (this.syncing) return;
    this.syncing = true;
    try {
      let seen: number;
      do {
        seen = this.syncRequests;
        const wanted = this.state.peers
          .filter((p) => p.publishing && p.peerId !== this.state.peerId)
          .map((p) => p.peerId);
        for (const id of this.subscribed) if (!wanted.includes(id)) this.subscribed.delete(id);
        const fresh = wanted.filter((id) => !this.subscribed.has(id));
        if (fresh.length > 0) await this.subscribe(fresh);
      } while (seen !== this.syncRequests);
    } finally {
      this.syncing = false;
    }
  }

  private async subscribe(peerIds: string[]): Promise<void> {
    const pc = this.recvPc ?? this.newReceiver();
    const requestId = this.newRequestId();
    const reply = await this.request({ type: "subscribe", requestId, peerIds });
    if (reply.type !== "subscribed") {
      this.set({ lastError: reply.type === "error" ? reply.code : "SFU_FAILED" });
      return;
    }
    await pc.setRemoteDescription(reply.offer);
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    await gathered(pc);
    const accepted = await this.request({
      type: "answer",
      requestId,
      answer: { type: "answer", sdp: pc.localDescription?.sdp ?? "" },
    });
    if (accepted.type !== "answered") {
      this.set({ lastError: accepted.type === "error" ? accepted.code : "SFU_FAILED" });
      return;
    }
    for (const id of peerIds) this.subscribed.add(id);
  }

  private newReceiver(): RTCPeerConnection {
    const pc = new RTCPeerConnection(RTC_CONFIG);
    this.watchIce(pc, "receive");
    pc.addEventListener("track", (event) => {
      const audio = this.audios.find((a) => a.srcObject === null) ?? new Audio();
      if (!this.audios.includes(audio)) this.audios.push(audio);
      audio.srcObject = new MediaStream([event.track]);
      void audio.play().catch(() => undefined);
    });
    this.recvPc = pc;
    return pc;
  }

  private watchIce(pc: RTCPeerConnection, which: "publish" | "receive"): void {
    pc.addEventListener("iceconnectionstatechange", () => {
      if (pc !== this.pubPc && pc !== this.recvPc && pc.iceConnectionState !== "checking") return;
      const at = ((performance.now() - this.startedAt) / 1000).toFixed(1);
      this.set({
        ...(which === "publish"
          ? { pubIce: pc.iceConnectionState }
          : { recvIce: pc.iceConnectionState }),
        iceLog: [...this.state.iceLog, `${at}s ${which} ${pc.iceConnectionState}`].slice(-40),
      });
    });
  }

  private startStats(): void {
    if (this.statsTimer) return;
    this.statsTimer = setInterval(() => {
      void this.sampleStats();
    }, 1000);
  }

  private async sampleStats(): Promise<void> {
    const entries: StatsEntry[] = [];
    for (const pc of [this.recvPc, this.pubPc]) {
      if (pc === null) continue;
      const report = await pc.getStats();
      report.forEach((stats: RTCStats) => entries.push(toEntry(stats)));
    }
    const reading = readStats(entries, this.lastReading);
    this.lastReading = reading;
    const sample: LabSample = {
      rttMs: reading.rttMs,
      jitterMs: reading.jitterMs,
      lossPct: reading.lossPct,
      concealedPct: reading.concealedPct,
      audioLevel: reading.audioLevel,
      remoteTracks: reading.remoteTracks,
      flowing: reading.flowing,
    };
    this.set({
      sample,
      samples: [...this.state.samples, sample].slice(-SAMPLES_KEPT),
      recovery: onAudioSample(this.state.recovery, Date.now(), reading.flowing),
      mic: this.mic === null ? this.state.mic : this.mic.readyState === "live" ? "live" : "ended",
    });
  }

  private readonly onVisibility = (): void => {
    if (document.visibilityState === "hidden") {
      if (this.state.sitting) this.set({ recovery: onHidden(this.state.recovery, Date.now()) });
      return;
    }
    this.set({ recovery: onVisible(this.state.recovery, Date.now()) });
    if (this.state.sitting) void this.requestWakeLock();
  };

  private async requestWakeLock(): Promise<void> {
    // Older Safari has no Wake Lock API, although the DOM types always declare it.
    const api: unknown = Reflect.get(navigator, "wakeLock");
    if (api === undefined) {
      this.set({ wakeLock: "unsupported" });
      return;
    }
    try {
      this.wakeLock = await navigator.wakeLock.request("screen");
      this.set({ wakeLock: "on" });
      this.wakeLock.addEventListener("release", () => {
        this.set({ wakeLock: "released" });
      });
    } catch {
      this.set({ wakeLock: "released" });
    }
  }

  private set(fields: Partial<LabState>): void {
    this.state = { ...this.state, ...fields };
    this.options.onChange(this.state);
  }
}
