import type { Seat } from "@tornika/engine";
import {
  micAvailabilitySchema,
  type TableClientMessage,
  type TableServerMessage,
} from "@tornika/protocol";
import { z } from "zod";
import { isMonitoringActive, reportVoiceProblem } from "../../lib/monitoring";
import { logError, logWarn } from "../../lib/log";
import { SfuError, TRACK_NOT_FOUND, type Sfu } from "./sfu-client";

export type VoiceMessage = Exclude<
  Extract<TableClientMessage, { type: `voice.${string}` }>,
  { type: "voice.silent" | "voice.problem" }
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

type VoiceMetrics = Omit<Extract<VoiceMessage, { type: "voice.telemetry" }>, "type">;

interface BrokerOptions {
  sockets(): WebSocket[];
  role(socket: WebSocket): Role | null;
  read(socket: WebSocket): VoiceState | null;
  save(socket: WebSocket, state: VoiceState | null): void;
  send(socket: WebSocket, message: TableServerMessage): void;
  waitUntil(work: Promise<void>): void;
  sfu: Sfu | null;
  spectatorAudio: boolean;
  allowSpectatorAudio?(): Promise<boolean>;
  parked(): { seat: Seat; state: VoiceState }[];
  report(metrics: VoiceMetrics): void;
}

/** Which SFU call failed, so a log line says the step and not only the provider's code. */
export class VoiceStepError extends Error {
  constructor(
    readonly step: keyof Sfu,
    readonly failure: unknown,
  ) {
    super(`voice ${step} failed`);
    this.name = "VoiceStepError";
  }
}

function tagged(sfu: Sfu): Sfu {
  const step = async <T>(name: keyof Sfu, work: Promise<T>): Promise<T> => {
    try {
      return await work;
    } catch (error) {
      throw new VoiceStepError(name, error);
    }
  };
  return {
    newSession: () => step("newSession", sfu.newSession()),
    publish: (...args) => step("publish", sfu.publish(...args)),
    subscribe: (...args) => step("subscribe", sfu.subscribe(...args)),
    renegotiate: (...args) => step("renegotiate", sfu.renegotiate(...args)),
    closeTracks: (...args) => step("closeTracks", sfu.closeTracks(...args)),
  };
}

/** The fields of a voice failure log line: no session IDs, SDP or secrets. */
export function failureFields(operation: string, error: unknown) {
  const step = error instanceof VoiceStepError ? error.step : "broker";
  const cause = error instanceof VoiceStepError ? error.failure : error;
  return {
    operation,
    step,
    status: cause instanceof SfuError ? cause.status : 0,
    code: cause instanceof SfuError ? cause.code : cause instanceof Error ? cause.name : "THROWN",
  };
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
  private readonly latestMetrics = new WeakMap<WebSocket, VoiceMetrics>();
  private readonly refreshQueued = new Set<WebSocket>();
  private readonly sfu: Sfu | null;

  constructor(private readonly options: BrokerOptions) {
    this.sfu = options.sfu === null ? null : tagged(options.sfu);
  }

  handle(socket: WebSocket, message: VoiceMessage): Promise<void> {
    return this.enqueue(socket, message.type, async () => {
      const role = this.options.role(socket);
      if (role === null) {
        this.options.send(socket, { type: "error", code: "FORBIDDEN" });
        return;
      }
      const sfu = this.sfu;
      if (sfu === null) {
        this.refuse(socket, message.type, "noProvider");
        return;
      }
      const state = this.options.read(socket);
      if (
        message.type === "voice.telemetry" &&
        role.type === "spectator" &&
        state?.receive != null &&
        !(await this.canListenAsSpectator())
      ) {
        await this.cleanup(socket, sfu);
        return;
      }
      if (message.type === "voice.join" || message.type === "voice.restart") {
        if (state !== null && message.type === "voice.restart") await this.cleanup(socket, sfu);
        await this.join(socket, sfu, role);
        return;
      }
      if (state === null) {
        // The phone believes it has voice but the table holds no session for this socket.
        this.refuse(socket, message.type, "noSession");
        return;
      }
      switch (message.type) {
        case "voice.telemetry": {
          const { rttMs, jitterMs, packetsLost, concealedSamples, recoveryMs } = message;
          const metrics = { rttMs, jitterMs, packetsLost, concealedSamples, recoveryMs };
          if (isMonitoringActive()) this.latestMetrics.set(socket, metrics);
          this.options.report(metrics);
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
    if (this.sfu !== null) await this.closeState(state, this.sfu);
  }

  private broadcastPresence(
    message: Extract<TableServerMessage, { type: "voice.away" | "voice.muted" }>,
  ): void {
    for (const peer of this.options.sockets()) {
      if (this.options.role(peer) !== null) this.options.send(peer, message);
    }
  }

  drop(socket: WebSocket): Promise<void> {
    const sfu = this.sfu;
    if (sfu === null || (this.options.read(socket) === null && !this.queues.has(socket))) {
      return Promise.resolve();
    }
    return this.enqueue(socket, "drop", () => this.cleanup(socket, sfu));
  }

  private enqueue(socket: WebSocket, operation: string, work: () => Promise<void>): Promise<void> {
    const previous = this.queues.get(socket) ?? Promise.resolve();
    const next = previous.then(work).catch(async (error: unknown) => {
      const fields = failureFields(operation, error);
      this.monitor(
        socket,
        `voice.sfu.failed.${operation}.${fields.step}`,
        fields,
        fields.step === "newSession",
      );
      logError("table_voice_failed", fields);
      this.unavailable(socket);
      if (this.sfu !== null) await this.cleanup(socket, this.sfu);
    });
    this.queues.set(socket, next);
    return next.finally(() => {
      if (this.queues.get(socket) === next) this.queues.delete(socket);
    });
  }

  private unavailable(socket: WebSocket): void {
    this.options.send(socket, { type: "error", code: "VOICE_UNAVAILABLE" });
  }

  /** Refused without an SFU call: logged apart from provider failures. */
  private refuse(socket: WebSocket, operation: string, reason: string): void {
    this.monitor(
      socket,
      `voice.sfu.refused.${reason}`,
      { operation, reason },
      reason === "noProvider",
    );
    logWarn("table_voice_refused", { operation, reason });
    this.unavailable(socket);
  }

  private monitor(
    socket: WebSocket,
    event: string,
    fields: Record<string, string | number>,
    fatal = false,
  ): void {
    if (!isMonitoringActive()) return;
    const state = this.options.read(socket);
    const metrics = this.latestMetrics.get(socket);
    reportVoiceProblem(
      event,
      {
        ...fields,
        "sfu.state":
          state === null ? "none" : state.pendingAnswer === null ? "joined" : "negotiating",
        rttMs: metrics?.rttMs ?? null,
        jitterMs: metrics?.jitterMs ?? null,
        packetsLost: metrics?.packetsLost ?? null,
      },
      fatal ? "error" : "warning",
    );
  }

  private async canListenAsSpectator(): Promise<boolean> {
    return this.options.spectatorAudio && ((await this.options.allowSpectatorAudio?.()) ?? true);
  }

  private async join(socket: WebSocket, sfu: Sfu, role: Role): Promise<void> {
    let state = this.options.read(socket);
    if (state === null) {
      const publish = role.type === "player" ? await sfu.newSession() : null;
      const canReceive = role.type === "player" || (await this.canListenAsSpectator());
      const receive = canReceive ? await sfu.newSession() : null;
      const current = this.options.role(socket);
      if (
        current?.type !== role.type ||
        (current.type === "player" && role.type === "player" && current.seat !== role.seat)
      ) {
        // The socket's next `welcome` makes the phone join again for its new role.
        this.monitor(socket, "voice.sfu.refused.roleChanged", { operation: "voice.join" });
        logWarn("table_voice_refused", { operation: "voice.join", reason: "roleChanged" });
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
    const refusal =
      state.publish === null
        ? "noPublishSession"
        : state.publication !== null
          ? "alreadyPublished"
          : message.session !== "publish" ||
              message.mid === undefined ||
              !isAudioOffer(message.sdp, message.mid)
            ? "badOffer"
            : null;
    if (refusal !== null || state.publish === null || message.mid === undefined) {
      this.refuse(socket, message.type, refusal ?? "badOffer");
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
    const sfu = this.sfu;
    if (sfu === null) return;
    for (const socket of this.options.sockets()) {
      if (this.options.read(socket)?.receive == null || this.refreshQueued.has(socket)) continue;
      this.refreshQueued.add(socket);
      this.options.waitUntil(
        this.enqueue(socket, "refresh", async () => {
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

    const result = await this.subscribeAvailable(socket, state.receive, sfu, missing);
    if (result === null) {
      if (removed.length > 0) this.sendTracks(socket, active);
      return;
    }
    const added = result.wanted.map(({ seat, trackName }) => {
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

  /**
   * Subscribes to every track the SFU still has. A publisher whose session ended (a phone
   * that dropped) leaves a track the SFU no longer knows; it is skipped, so one stale
   * track never silences the others, and it is tried again on the next refresh. Returns
   * `null` when none of the tracks exists any more.
   */
  private async subscribeAvailable<Track extends { sessionId: string; trackName: string }>(
    socket: WebSocket,
    receive: string,
    sfu: Sfu,
    tracks: Track[],
  ) {
    let wanted = tracks;
    let result = await sfu.subscribe(receive, wanted);
    if (result.missing.length > 0) {
      this.monitor(socket, "voice.sfu.trackMissing", { count: result.missing.length });
      logWarn("table_voice_track_missing", { count: result.missing.length });
      const gone = new Set(result.missing);
      wanted = wanted.filter((track) => !gone.has(track.trackName));
      if (result.offer === null) {
        // No offer came back: release whatever was allocated and ask for the rest only.
        if (result.tracks.length > 0) {
          await sfu
            .closeTracks(
              receive,
              result.tracks.map((track) => track.mid),
            )
            .catch(() => undefined);
        }
        if (wanted.length === 0) return null;
        result = await sfu.subscribe(receive, wanted);
        if (result.missing.length > 0) throw new SfuError(200, TRACK_NOT_FOUND);
      }
    }
    if (result.offer === null) throw new SfuError(200, "NO_OFFER");
    return { wanted, tracks: result.tracks, offer: result.offer };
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
