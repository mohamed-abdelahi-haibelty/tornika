"use client";

import { LAB_ROOM_CODE } from "@tornika/protocol/lab";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Panel } from "@/components/panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { type LabState, VoiceLab } from "./lab-client";
import { type LaunchMode, formatResults } from "./results";
import type { OpusSettings } from "@/lib/voice/sdp";

/**
 * The staging voice lab (`/lab`, exported only when built with `TORNIKA_LAB=1`). A
 * developer measurement tool, not a player screen: English only, never in production.
 */

function randomRoom(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return [...bytes].map((b) => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[b % 32]).join("");
}

function Metric({ label, value, id }: { label: string; value: string; id: string }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-caption text-muted">{label}</span>
      <span className="text-body text-ink tabular-nums" data-testid={id}>
        {value}
      </span>
    </div>
  );
}

const show = (value: number | string | null | undefined, unit = "") =>
  value === null || value === undefined ? "—" : `${String(value)}${unit}`;

const noSubscription = () => () => undefined;

/** iOS Safari reports the Home Screen web app through `navigator.standalone`, others through the media query. */
function launchMode(): LaunchMode {
  const iosStandalone = "standalone" in navigator && navigator.standalone === true;
  return iosStandalone || matchMedia("(display-mode: standalone)").matches
    ? "installed app"
    : "browser tab";
}

/** Renders on the client only: the URL pre-fills the form (`?room=ABC123&name=A&listen=1`). */
export function LabScreen() {
  const search = useSyncExternalStore(
    noSubscription,
    () => location.search,
    () => null,
  );
  return search === null ? null : <Lab search={search} />;
}

function Lab({ search }: { search: string }) {
  const params = new URLSearchParams(search);
  const [room, setRoom] = useState(() => {
    const fromUrl = (params.get("room") ?? "").toUpperCase();
    return LAB_ROOM_CODE.test(fromUrl) ? fromUrl : randomRoom();
  });
  const [name, setName] = useState(() => params.get("name") ?? "tester");
  const [listenOnly, setListenOnly] = useState(() => params.get("listen") === "1");
  const [settings, setSettings] = useState<OpusSettings>({ dtx: false, bitrateKbps: 32 });
  const [state, setState] = useState<LabState | null>(null);
  const [copied, setCopied] = useState(false);
  const lab = useRef<VoiceLab | null>(null);

  useEffect(
    () => () => {
      lab.current?.stop();
    },
    [],
  );

  const join = () => {
    lab.current = new VoiceLab({ room, name, listenOnly, settings, onChange: setState });
  };

  const copyResults = async () => {
    if (lab.current === null) return;
    const s = lab.current.current;
    await navigator.clipboard.writeText(
      formatResults({
        at: new Date(),
        userAgent: navigator.userAgent,
        launch: launchMode(),
        room,
        mode: listenOnly ? "listener" : "player",
        settings: s.settings,
        samples: s.samples,
        iceLog: s.iceLog,
        recoveries: s.recovery.results,
      }),
    );
    setCopied(true);
  };

  const sample = state?.sample ?? null;
  const running = state?.recovery.running ?? null;

  return (
    <main dir="ltr" lang="en" className="mx-auto flex min-h-dvh max-w-120 flex-col gap-3 p-4">
      <h1 className="text-h2 text-ink">Voice lab (staging)</h1>

      {state === null ? (
        <Panel className="flex flex-col gap-3">
          <label className="flex flex-col gap-1 text-small text-muted">
            Room code
            <Input
              value={room}
              onChange={(e) => {
                setRoom(e.target.value.toUpperCase());
              }}
              data-testid="lab-room"
            />
          </label>
          <label className="flex flex-col gap-1 text-small text-muted">
            Name
            <Input
              value={name}
              maxLength={24}
              onChange={(e) => {
                setName(e.target.value);
              }}
            />
          </label>
          <label className="flex items-center justify-between text-body text-ink">
            Listen only
            <Switch checked={listenOnly} onCheckedChange={setListenOnly} />
          </label>
          <label className="flex items-center justify-between text-body text-ink">
            Opus DTX (silence suppression)
            <Switch
              checked={settings.dtx}
              onCheckedChange={(dtx) => {
                setSettings({ ...settings, dtx });
              }}
            />
          </label>
          <ToggleGroup
            type="single"
            value={String(settings.bitrateKbps)}
            onValueChange={(value) => {
              if (value === "24" || value === "32") {
                setSettings({ ...settings, bitrateKbps: value === "24" ? 24 : 32 });
              }
            }}
          >
            <ToggleGroupItem value="32">32 kbps</ToggleGroupItem>
            <ToggleGroupItem value="24">24 kbps</ToggleGroupItem>
          </ToggleGroup>
          <Button
            onClick={join}
            disabled={!LAB_ROOM_CODE.test(room) || name.length === 0}
            data-testid="lab-join"
          >
            Join room {room}
          </Button>
        </Panel>
      ) : (
        <>
          <Panel className="flex flex-col gap-2">
            <p className="text-small text-muted">
              Room <span className="text-ink">{room}</span> · {listenOnly ? "listener" : "player"} ·
              Opus {state.settings.bitrateKbps} kbps, FEC on, DTX{" "}
              {state.settings.dtx ? "on" : "off"}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                disabled={state.sitting || state.status !== "joined"}
                onClick={() => {
                  void lab.current?.sit();
                }}
                data-testid="lab-sit"
              >
                Sit (start voice)
              </Button>
              {!listenOnly && (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={!state.publishing}
                  onClick={() => {
                    lab.current?.setMuted(!state.muted);
                  }}
                >
                  {state.muted ? "Unmute" : "Mute"}
                </Button>
              )}
              {!listenOnly && (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={!state.sitting}
                  onClick={() => {
                    void lab.current?.republish(settings);
                  }}
                >
                  Apply settings (republish)
                </Button>
              )}
              {listenOnly && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    void lab.current?.forcePublish();
                  }}
                  data-testid="lab-force-publish"
                >
                  Try to publish (must be refused)
                </Button>
              )}
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  void copyResults();
                }}
                data-testid="lab-copy"
              >
                {copied ? "Copied" : "Copy results"}
              </Button>
            </div>
          </Panel>

          <Panel className="grid grid-cols-3 gap-3">
            <Metric id="lab-status" label="Room" value={state.status} />
            <Metric id="lab-pub-ice" label="ICE publish" value={state.pubIce} />
            <Metric id="lab-recv-ice" label="ICE receive" value={state.recvIce} />
            <Metric id="lab-rtt" label="RTT" value={show(sample?.rttMs, " ms")} />
            <Metric id="lab-jitter" label="Jitter" value={show(sample?.jitterMs, " ms")} />
            <Metric id="lab-loss" label="Packet loss" value={show(sample?.lossPct, "%")} />
            <Metric id="lab-concealed" label="Concealed" value={show(sample?.concealedPct, "%")} />
            <Metric
              id="lab-audio-level"
              label="Audio level"
              value={show(sample?.audioLevel === null ? null : sample?.audioLevel.toFixed(2))}
            />
            <Metric
              id="lab-remote-tracks"
              label="Remote tracks"
              value={String(sample?.remoteTracks ?? 0)}
            />
            <Metric id="lab-mic" label="Microphone" value={state.mic} />
            <Metric id="lab-wake-lock" label="Wake Lock" value={state.wakeLock} />
            <Metric id="lab-audio-session" label="Audio session" value={state.audioSession} />
          </Panel>

          <Panel className="flex flex-col gap-1">
            <span className="text-caption text-muted">Time to recover</span>
            <span className="text-body text-ink" data-testid="lab-recovery">
              {running === null
                ? `${String(state.recovery.results.length)} measured`
                : running.visibleAt === null
                  ? "running: page hidden"
                  : "running: waiting for audio"}
            </span>
            {state.recovery.results.map((r, i) => (
              <span key={i} className="text-small text-ink-2 tabular-nums">
                hidden {(r.hiddenMs / 1000).toFixed(1)} s → audio after{" "}
                {(r.recoveryMs / 1000).toFixed(1)} s ({(r.afterVisibleMs / 1000).toFixed(1)} s after
                visible)
              </span>
            ))}
          </Panel>

          <Panel className="flex flex-col gap-1">
            <span className="text-caption text-muted">
              Peers · last error:{" "}
              <span data-testid="lab-last-error">{state.lastError ?? "none"}</span>
            </span>
            {state.peers.map((peer) => (
              <span key={peer.peerId} className="text-small text-ink-2">
                {peer.name}
                {peer.peerId === state.peerId ? " (you)" : ""} ·{" "}
                {peer.listenOnly ? "listener" : peer.publishing ? "publishing" : "not publishing"}
                {peer.muted ? " · muted" : ""}
              </span>
            ))}
          </Panel>
        </>
      )}
    </main>
  );
}
