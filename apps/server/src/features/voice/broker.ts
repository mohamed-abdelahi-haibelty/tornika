import type { Seat } from "@tornika/engine";
import {
  micAvailabilitySchema,
  type TableClientMessage,
  type TableServerMessage,
} from "@tornika/protocol";
import { z } from "zod";
import { logError } from "../../lib/log";
import { SfuError, type Sfu } from "./sfu-client";

export type VoiceMessage = Exclude<
  Extract<TableClientMessage, { type: `voice.${string}` }>,
  { type: "voice.silent" }
>;

const session = z.string();
const subscription = z.object({
  seat: z.literal([0, 1, 2, 3]),
  trackName: z.string(),
  mid: z.string(),
});
export const voiceStateSchema = z.object({
  resume: z.uuid(),
  publish: session.nullable(),
  receive: session.nullable(),
  publication: z
    .object({ mid: z.string(), trackName: z.uuid(), announced: z.boolean() })
    .nullable(),
  subscriptions: z.array(subscription).max(4),
  pendingAnswer: z.uuid().nullable(),
  muted: z.boolean(),
  availability: micAvailabilitySchema.optional(),
  away: z.boolean(),
});
export type VoiceState = z.infer<typeof voiceStateSchema>;
type Subscription = z.infer<typeof subscription>;
type Role = { type: "player"; seat: Seat } | { type: "spectator" };

interface BrokerOptions {
  sockets(): WebSocket[];
  role(socket: WebSocket): Role | null;
  read(socket: WebSocket): VoiceState | null;
  save(socket: WebSocket, state: VoiceState | null): void;
  send(socket: WebSocket, message: TableServerMessage): void;
  waitUntil(work: Promise<void>): void;
  sfu: Sfu | null;
  spectatorAudio: boolean;
  parked(): { seat: Seat; state: VoiceState }[];
  report(metrics: Omit<Extract<VoiceMessage, { type: "voice.telemetry" }>, "type">): void;
}

function isAudioOffer(sdp: string, mid: string): boolean {
  const media = sdp.split(/\r?\n/).filter((line) => line.startsWith("m="));
  return (
    media.length === 1 &&
    media[0]?.startsWith("m=audio ") === true &&
    sdp.split(/\r?\n/).includes(`a=mid:${mid}`)
  );
}

/**
 * Each socket owns two dedicated SFU sessions. The queue serializes its mutations;
 * attachment state also keeps a receiving exchange pending across WebSocket hibernation.
 */
export class VoiceBroker {
  private readonly queues = new Map<WebSocket, Promise<void>>();
  private readonly refreshQueued = new Set<WebSocket>();

  constructor(private readonly options: BrokerOptions) {}

  handle(socket: WebSocket, message: VoiceMessage): Promise<void> {
    return this.enqueue(socket, async () => {
      const role = this.options.role(socket);
      if (role === null) {
        this.options.send(socket, { type: "error", code: "FORBIDDEN" });
        return;
      }
      const sfu = this.options.sfu;
      if (sfu === null) {
        this.unavailable(socket);
        return;
      }
      const state = this.options.read(socket);
      if (message.type === "voice.join" || message.type === "voice.restart") {
        if (state !== null && message.type === "voice.restart") await this.cleanup(socket, sfu);
        await this.join(socket, sfu, role);
        return;
      }
      if (state === null) {
        this.unavailable(socket);
        return;
      }
      switch (message.type) {
        case "voice.telemetry": {
          const { rttMs, jitterMs, packetsLost, concealedSamples, recoveryMs } = message;
          this.options.report({ rttMs, jitterMs, packetsLost, concealedSamples, recoveryMs });
          return;
        }
        case "voice.away":
          if (role.type !== "player") return;
          this.options.save(socket, { ...state, away: message.away });
          this.broadcastPresence({ ...message, seat: role.seat });
          return;
        case "voice.leave":
          await this.cleanup(socket, sfu);
          return;
        case "voice.offer":
          if (role.type !== "player") {
            this.options.send(socket, { type: "error", code: "FORBIDDEN" });
            return;
          }
          await this.publish(socket, sfu, state, message);
          return;
        case "voice.published":
          if (
            role.type === "player" &&
            state.publication?.trackName === message.exchange &&
            !state.publication.announced
          ) {
            this.options.save(socket, {
              ...state,
              publication: { ...state.publication, announced: true },
            });
            this.refreshAll();
          }
          return;
        case "voice.answer":
          if (
            message.session !== "receive" ||
            state.receive === null ||
            state.pendingAnswer === null ||
            message.exchange !== state.pendingAnswer
          ) {
            return;
          }
          await sfu.renegotiate(state.receive, { type: "answer", sdp: message.sdp });
          this.options.save(socket, { ...state, pendingAnswer: null });
          await this.reconcile(socket, sfu);
          return;
        case "voice.muted":
          if (role.type !== "player") return;
          this.options.save(socket, {
            ...state,
            muted: message.muted,
            availability: message.availability,
          });
          this.broadcastPresence({ ...message, seat: role.seat });
          return;
        case "voice.subscriptions":
          // The broker derives the subscription list from table membership.
          this.options.send(socket, { type: "error", code: "VALIDATION" });
          return;
      }
    });
  }

  /** Only completed exchanges can be attached to another signaling socket. */
  detach(socket: WebSocket): VoiceState | null {
    const state = this.options.read(socket);
    if (state === null || state.pendingAnswer !== null || this.queues.has(socket)) return null;
    if (state.publication !== null && !state.publication.announced) return null;
    this.options.save(socket, null);
    return state;
  }

  async expire(state: VoiceState): Promise<void> {
    if (this.options.sfu !== null) await this.closeState(state, this.options.sfu);
  }

  private broadcastPresence(
    message: Extract<TableServerMessage, { type: "voice.away" | "voice.muted" }>,
  ): void {
    for (const peer of this.options.sockets()) {
      if (this.options.role(peer) !== null) this.options.send(peer, message);
    }
  }

  drop(socket: WebSocket): Promise<void> {
    const sfu = this.options.sfu;
    if (sfu === null || (this.options.read(socket) === null && !this.queues.has(socket))) {
      return Promise.resolve();
    }
    return this.enqueue(socket, () => this.cleanup(socket, sfu));
  }

  private enqueue(socket: WebSocket, work: () => Promise<void>): Promise<void> {
    const previous = this.queues.get(socket) ?? Promise.resolve();
    const next = previous.then(work).catch(async (error: unknown) => {
      logError("table_voice_failed", {
        status: error instanceof SfuError ? error.status : 0,
        code: error instanceof SfuError ? error.code : "THROWN",
      });
      this.unavailable(socket);
      if (this.options.sfu !== null) await this.cleanup(socket, this.options.sfu);
    });
    this.queues.set(socket, next);
    return next.finally(() => {
      if (this.queues.get(socket) === next) this.queues.delete(socket);
    });
  }

  private unavailable(socket: WebSocket): void {
    this.options.send(socket, { type: "error", code: "VOICE_UNAVAILABLE" });
  }

  private async join(socket: WebSocket, sfu: Sfu, role: Role): Promise<void> {
    let state = this.options.read(socket);
    if (state === null) {
      const publish = role.type === "player" ? await sfu.newSession() : null;
      const canReceive = role.type === "player" || this.options.spectatorAudio;
      const receive = canReceive ? await sfu.newSession() : null;
      const current = this.options.role(socket);
      if (
        current?.type !== role.type ||
        (current.type === "player" && role.type === "player" && current.seat !== role.seat)
      ) {
        return;
      }
      state = {
        resume: crypto.randomUUID(),
        publish,
        receive,
        publication: null,
        subscriptions: [],
        pendingAnswer: null,
        muted: false,
        away: false,
      };
      this.options.save(socket, state);
    }
    this.options.send(socket, {
      type: "voice.joined",
      publish: state.publish !== null,
      receive: state.receive !== null,
      resume: state.resume,
    });
    for (const peer of this.options.sockets()) {
      const member = this.options.role(peer);
      const status = this.options.read(peer);
      if (member?.type !== "player" || status === null) continue;
      this.options.send(socket, {
        type: "voice.muted",
        seat: member.seat,
        muted: status.muted,
        ...(status.availability === undefined ? {} : { availability: status.availability }),
      });
      if (status.away)
        this.options.send(socket, { type: "voice.away", seat: member.seat, away: true });
    }
    await this.reconcile(socket, sfu);
  }

  private async publish(
    socket: WebSocket,
    sfu: Sfu,
    state: VoiceState,
    message: Extract<VoiceMessage, { type: "voice.offer" }>,
  ): Promise<void> {
    if (
      state.publish === null ||
      state.publication !== null ||
      message.session !== "publish" ||
      message.mid === undefined ||
      !isAudioOffer(message.sdp, message.mid)
    ) {
      this.unavailable(socket);
      return;
    }
    const trackName = crypto.randomUUID();
    const mid = message.mid;
    // Save the MID before the request so cleanup can also handle an uncertain allocation.
    const publication = { mid, trackName, announced: false };
    this.options.save(socket, { ...state, publication });
    const answer = await sfu.publish(state.publish, { type: "offer", sdp: message.sdp }, [
      { mid, trackName },
    ]);
    if (this.options.role(socket)?.type === "player") {
      this.options.send(socket, {
        type: "voice.answer",
        session: "publish",
        sdp: answer.sdp,
        exchange: trackName,
      });
    }
  }

  private refreshAll(): void {
    const sfu = this.options.sfu;
    if (sfu === null) return;
    for (const socket of this.options.sockets()) {
      if (this.options.read(socket)?.receive == null || this.refreshQueued.has(socket)) continue;
      this.refreshQueued.add(socket);
      this.options.waitUntil(
        this.enqueue(socket, async () => {
          this.refreshQueued.delete(socket);
          await this.reconcile(socket, sfu);
        }),
      );
    }
  }

  private publications(socket: WebSocket) {
    const connected = this.options.sockets().flatMap((peer) => {
      if (peer === socket) return [];
      const role = this.options.role(peer);
      const state = this.options.read(peer);
      return role?.type === "player" && state !== null ? [{ seat: role.seat, state }] : [];
    });
    return [...connected, ...this.options.parked()].flatMap(({ seat, state }) =>
      state.publish !== null && state.publication?.announced === true
        ? [{ seat, sessionId: state.publish, trackName: state.publication.trackName }]
        : [],
    );
  }

  private async reconcile(socket: WebSocket, sfu: Sfu): Promise<void> {
    const state = this.options.read(socket);
    if (
      state?.receive == null ||
      state.pendingAnswer !== null ||
      this.options.role(socket) === null
    )
      return;

    const tracks = this.publications(socket);
    const active = state.subscriptions.filter((old) =>
      tracks.some((t) => t.trackName === old.trackName),
    );
    const removed = state.subscriptions.filter((old) => !active.includes(old));
    if (removed.length > 0) {
      await sfu.closeTracks(
        state.receive,
        removed.map((track) => track.mid),
      );
      this.options.save(socket, { ...state, subscriptions: active });
    }
    const missing = tracks.filter(
      (track) => !active.some((old) => old.trackName === track.trackName),
    );
    if (missing.length === 0) {
      if (removed.length > 0) this.sendTracks(socket, active);
      return;
    }

    const result = await sfu.subscribe(state.receive, missing);
    const added = missing.map(({ seat, trackName }) => {
      const track = result.tracks.find((candidate) => candidate.trackName === trackName);
      if (track === undefined) throw new Error("SFU did not return a requested track");
      return { seat, trackName, mid: track.mid };
    });
    const subscriptions = [...active, ...added];
    const pendingAnswer = crypto.randomUUID();
    this.options.save(socket, { ...state, subscriptions, pendingAnswer });
    this.sendTracks(socket, subscriptions);
    this.options.send(socket, {
      type: "voice.offer",
      session: "receive",
      sdp: result.offer.sdp,
      exchange: pendingAnswer,
    });
  }

  private sendTracks(socket: WebSocket, subscriptions: Subscription[]): void {
    this.options.send(socket, {
      type: "voice.subscriptions",
      tracks: subscriptions.map(({ seat, mid }) => ({ seat, mid })),
    });
  }

  private async cleanup(socket: WebSocket, sfu: Sfu): Promise<void> {
    const state = this.options.read(socket);
    if (state === null) return;
    this.options.save(socket, null);
    await this.closeState(state, sfu);
  }

  private async closeState(state: VoiceState, sfu: Sfu): Promise<void> {
    const operations: Promise<void>[] = [];
    if (state.publish !== null && state.publication !== null) {
      operations.push(sfu.closeTracks(state.publish, [state.publication.mid]));
    }
    if (state.receive !== null && state.subscriptions.length > 0) {
      operations.push(
        sfu.closeTracks(
          state.receive,
          state.subscriptions.map((track) => track.mid),
        ),
      );
    }
    await Promise.allSettled(operations);
    if (state.publication?.announced === true) this.refreshAll();
  }
}
