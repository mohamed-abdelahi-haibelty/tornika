import { audioContext } from "@/lib/audio";
import type { Seat } from "@tornika/engine";
import type {
  MicAvailability,
  TableClientMessage,
  TableServerMessage,
  VoiceTransport,
} from "@tornika/protocol";
import { iceGathered, RTC_CONFIG } from "./rtc";
import { applyOpusSettings } from "./sdp";

type ClientVoice = Extract<TableClientMessage, { type: `voice.${string}` }>;
type ServerVoice = Extract<TableServerMessage, { type: `voice.${string}` }>;
const OPUS = { bitrateKbps: 32, dtx: false } as const;
const LIVE = new Set<RTCIceConnectionState>(["connected", "completed"]);

interface VoiceOptions {
  send(message: ClientVoice): boolean;
  ice(state: RTCIceConnectionState): void;
  blocked(): void;
  failed(): void;
}

interface AudioMeter {
  context: AudioContext;
  source: MediaStreamAudioSourceNode;
  analyser: AnalyserNode;
  samples: Float32Array<ArrayBuffer>;
}

interface RemoteAudio {
  element: HTMLAudioElement;
  receiver: RTCRtpReceiver;
  stream: MediaStream;
  meter?: AudioMeter;
}

function audible(audio: RemoteAudio, now: number): boolean {
  const sources = audio.receiver.getSynchronizationSources();
  const fresh = sources.filter((source) => now - source.timestamp <= 300);
  if (fresh.some((source) => (source.audioLevel ?? 0) >= 0.025)) return true;

  // Some browsers and SFU tracks omit the RTP audio-level extension. Sample the
  // remote stream with the existing AudioContext without routing it to speakers again.
  const context = audioContext();
  if (context?.state !== "running") return false;
  if (audio.meter?.context !== context) {
    audio.meter?.source.disconnect();
    const source = context.createMediaStreamSource(audio.stream);
    const analyser = context.createAnalyser();
    analyser.fftSize = 256;
    source.connect(analyser);
    audio.meter = { context, source, analyser, samples: new Float32Array(analyser.fftSize) };
  }
  const { analyser, samples } = audio.meter;
  analyser.getFloatTimeDomainData(samples);
  let energy = 0;
  for (const value of samples) energy += value * value;
  return Math.sqrt(energy / samples.length) >= 0.025;
}

/** The media peers can keep playing when the table socket reconnects. */
export class CloudflareVoiceTransport implements VoiceTransport<MediaStreamTrack> {
  private readonly audio = new Map<string, RemoteAudio>();
  private readonly locallyMuted = new Set<Seat>();
  private readonly moderationMuted = new Set<Seat>();
  private readonly idleAudio: HTMLAudioElement[] = [];
  private track: MediaStreamTrack | null = null;
  private publisher: RTCPeerConnection | null = null;
  private receiver: RTCPeerConnection | null = null;
  private publishAllowed = false;
  private publication: string | null = null;
  private resume: string | undefined;
  private tracks: readonly { mid: string; seat: Seat }[] = [];
  private muted = false;
  private incomingMuted = false;

  constructor(private readonly options: VoiceOptions) {}

  /** Prepare playback in the same gesture as Sit or Watch. */
  unlock(): void {
    if (this.idleAudio.length === 0 && this.audio.size === 0) {
      for (let i = 0; i < 4; i++) {
        const element = new Audio();
        element.autoplay = true;
        this.idleAudio.push(element);
      }
    }
    for (const { element } of this.audio.values()) this.play(element);
  }

  join(): void {
    this.options.send({ type: "voice.join" });
  }

  async publish(track: MediaStreamTrack): Promise<void> {
    this.track = track;
    track.enabled = !this.muted;
    if (!this.publishAllowed || this.publisher !== null) return;
    try {
      const pc = this.peer("publish");
      const transceiver = pc.addTransceiver(track, {
        direction: "sendonly",
        sendEncodings: [{ maxBitrate: OPUS.bitrateKbps * 1_000 }],
      });
      const offer = await pc.createOffer();
      await pc.setLocalDescription({
        type: "offer",
        sdp: applyOpusSettings(offer.sdp ?? "", OPUS),
      });
      await iceGathered(pc);
      if (!this.isPublisher(pc)) return;
      const sdp = pc.localDescription?.sdp;
      if (
        sdp === undefined ||
        transceiver.mid === null ||
        !this.options.send({ type: "voice.offer", session: "publish", sdp, mid: transceiver.mid })
      )
        this.options.failed();
    } catch {
      this.options.failed();
    }
  }

  subscribe(message: ServerVoice): void {
    switch (message.type) {
      case "voice.joined":
        if (this.resume !== undefined && this.resume !== message.resume) this.resetPeers();
        this.resume = message.resume;
        this.publishAllowed = message.publish;
        if (this.track !== null) void this.publish(this.track);
        return;
      case "voice.subscriptions":
        this.tracks = message.tracks;
        for (const [mid, { element }] of this.audio) {
          if (this.tracks.some((track) => track.mid === mid)) continue;
          this.detach(mid, element);
        }
        this.updatePlayback();
        return;
      case "voice.offer":
      case "voice.answer":
        void this.signal(message).catch(() => {
          this.options.failed();
        });
        return;
      case "voice.silent":
      case "voice.away":
      case "voice.muted":
        return;
    }
  }

  mute(muted: boolean, availability?: MicAvailability): void {
    this.muted = muted;
    if (this.track !== null) this.track.enabled = !muted;
    if (this.resume !== undefined)
      this.options.send({
        type: "voice.muted",
        muted,
        ...(availability === undefined ? {} : { availability }),
      });
  }

  muteSeat(seat: Seat, muted: boolean): void {
    if (muted) this.locallyMuted.add(seat);
    else this.locallyMuted.delete(seat);
    this.updatePlayback();
  }

  muteFromModeration(seat: Seat, muted: boolean): void {
    if (muted) this.moderationMuted.add(seat);
    else this.moderationMuted.delete(seat);
    this.updatePlayback();
  }

  muteIncoming(muted: boolean): void {
    this.incomingMuted = muted;
    this.updatePlayback();
  }

  /** `false` when the table socket is down (nothing was reset). */
  restartIce(): boolean {
    if (!this.options.send({ type: "voice.restart" })) return false;
    this.resetPeers();
    return true;
  }

  leave(): void {
    this.options.send({ type: "voice.leave" });
    this.resetPeers();
    this.track?.stop();
    this.track = null;
    this.muted = false;
    this.incomingMuted = false;
    this.resume = undefined;
    this.locallyMuted.clear();
    this.moderationMuted.clear();
  }

  diagnosticState(): "waiting" | "joined" | "live" {
    if (this.resume === undefined) return "waiting";
    return this.iceIsLive() ? "live" : "joined";
  }

  resumeKey(): string | undefined {
    return this.resume;
  }

  statsPeers(): readonly RTCPeerConnection[] {
    return [this.publisher, this.receiver].filter((pc) => pc !== null);
  }

  iceIsLive(): boolean {
    return this.statsPeers().some((pc) => LIVE.has(pc.iceConnectionState));
  }

  /** MTU and UI independent. Samples from the RTP receiver, with no audio storage. */
  speakingSeats(now = performance.now()): Seat[] {
    return this.tracks.flatMap(({ seat, mid }) => {
      const audio = this.audio.get(mid);
      if (audio === undefined || audio.element.muted) return [];
      return audible(audio, now) ? [seat] : [];
    });
  }

  private peer(kind: "publish" | "receive"): RTCPeerConnection {
    const pc = new RTCPeerConnection(RTC_CONFIG);
    if (kind === "publish") this.publisher = pc;
    else {
      this.receiver = pc;
      pc.addEventListener("track", (event) => {
        if (pc !== this.receiver || event.transceiver.mid === null) return;
        const mid = event.transceiver.mid;
        const old = this.audio.get(mid);
        old?.meter?.source.disconnect();
        const element = old?.element ?? this.idleAudio.pop() ?? new Audio();
        const stream = new MediaStream([event.track]);
        element.autoplay = true;
        element.srcObject = stream;
        this.audio.set(mid, { element, receiver: event.receiver, stream });
        this.updatePlayback();
        this.play(element);
      });
    }
    pc.addEventListener("iceconnectionstatechange", () => {
      if (pc !== this.publisher && pc !== this.receiver) return;
      if (pc === this.publisher && LIVE.has(pc.iceConnectionState)) this.announce();
      this.options.ice(pc.iceConnectionState);
    });
    return pc;
  }

  private isPublisher(pc: RTCPeerConnection): boolean {
    return pc === this.publisher;
  }

  private announce(): void {
    if (
      this.publication !== null &&
      this.options.send({
        type: "voice.published",
        exchange: this.publication,
      })
    )
      this.publication = null;
  }

  private async signal(
    message: Extract<ServerVoice, { type: "voice.offer" | "voice.answer" }>,
  ): Promise<void> {
    if (message.exchange === undefined) return;
    if (message.type === "voice.answer" && message.session === "publish") {
      const pc = this.publisher;
      if (pc === null) return;
      await pc.setRemoteDescription({ type: "answer", sdp: applyOpusSettings(message.sdp, OPUS) });
      if (pc !== this.publisher) return;
      this.publication = message.exchange;
      if (LIVE.has(pc.iceConnectionState)) this.announce();
    } else if (message.type === "voice.offer" && message.session === "receive") {
      const pc = this.receiver ?? this.peer("receive");
      await pc.setRemoteDescription({ type: "offer", sdp: message.sdp });
      await pc.setLocalDescription(await pc.createAnswer());
      await iceGathered(pc);
      if (pc !== this.receiver) return;
      const sdp = pc.localDescription?.sdp;
      if (
        sdp === undefined ||
        !this.options.send({
          type: "voice.answer",
          session: "receive",
          sdp,
          exchange: message.exchange,
        })
      )
        this.options.failed();
    }
  }

  private play(element: HTMLAudioElement): void {
    void element.play().catch(() => {
      if (element.srcObject !== null && !element.muted) this.options.blocked();
    });
  }

  private updatePlayback(): void {
    for (const [mid, { element }] of this.audio) {
      const track = this.tracks.find((item) => item.mid === mid);
      element.muted =
        this.incomingMuted ||
        track === undefined ||
        this.locallyMuted.has(track.seat) ||
        this.moderationMuted.has(track.seat);
    }
  }

  private detach(mid: string, element: HTMLAudioElement): void {
    this.audio.get(mid)?.meter?.source.disconnect();
    element.pause();
    element.srcObject = null;
    this.audio.delete(mid);
    this.idleAudio.push(element);
  }

  private resetPeers(): void {
    const { publisher, receiver } = this;
    this.publisher = null;
    this.receiver = null;
    this.publication = null;
    this.publishAllowed = false;
    publisher?.close();
    receiver?.close();
    for (const [mid, { element }] of this.audio) this.detach(mid, element);
    this.tracks = [];
  }
}
