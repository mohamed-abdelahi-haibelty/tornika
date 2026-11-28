"use client";

import { chatEntrySchema } from "@tornika/protocol";
import { type SubmitEvent, useEffect, useRef, useState } from "react";
import { z } from "zod";
import { Panel } from "@/components/panel";
import { cn } from "@/lib/utils";
import {
  actionReply,
  adminRequest,
  correctionReply,
  playerReply,
  playersReply,
  reportReply,
} from "./api";
import {
  AdminTable,
  buttonClass,
  date,
  fieldClass,
  number,
  primaryClass,
  reasonLabel,
  RequestData,
} from "./ui";

type Duration = "7d" | "30d" | "permanent";
type Decision = "dismiss" | "day" | "week" | "ban";
const durations: { value: Duration; label: string }[] = [
  { value: "7d", label: "7 days" },
  { value: "30d", label: "30 days" },
  { value: "permanent", label: "Permanent" },
];
const decisions: { value: Decision; label: string }[] = [
  { value: "dismiss", label: "Keep player" },
  { value: "day", label: "Mute chat 24 h" },
  { value: "week", label: "Mute chat 7 days" },
  { value: "ban", label: "Ban" },
];

function BanFields({
  duration,
  setDuration,
  reason,
  setReason,
}: {
  duration: Duration;
  setDuration: (value: Duration) => void;
  reason: string;
  setReason: (value: string) => void;
}) {
  return (
    <>
      <fieldset className="grid gap-2">
        <legend className="mb-1">Ban length</legend>
        <div className="flex flex-wrap gap-2">
          {durations.map(({ value, label }) => (
            <label
              key={value}
              className={cn(
                "flex min-h-11 items-center gap-2 rounded-md border border-line-2 px-3",
                value === duration && "border-copper text-copper-text",
              )}
            >
              <input
                type="radio"
                name="duration"
                checked={value === duration}
                onChange={() => {
                  setDuration(value);
                }}
              />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="grid gap-1">
        Reason shown to the player
        <textarea
          className={fieldClass}
          maxLength={200}
          required
          value={reason}
          onChange={(event) => {
            setReason(event.target.value);
          }}
        />
      </label>
    </>
  );
}

function useDecision(onSuccess: () => void) {
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async (data: unknown) => {
    if (busy) return;
    setBusy(true);
    setNotice("");
    try {
      await adminRequest("/actions", actionReply, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      setNotice("Decision saved.");
      onSuccess();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "The decision could not be saved.");
    } finally {
      setBusy(false);
    }
  };
  return { save, notice, busy };
}

function ReviewForm({
  reportId,
  name,
  reload,
}: {
  reportId: string;
  name: string;
  reload: () => void;
}) {
  const [decision, setDecision] = useState<Decision>("dismiss");
  const [duration, setDuration] = useState<Duration>("7d");
  const [reason, setReason] = useState("");
  const action = useDecision(reload);
  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data =
      decision === "ban"
        ? { kind: "block_account", duration, reason }
        : decision === "dismiss"
          ? { kind: "dismiss" }
          : { kind: "mute_chat", hours: decision === "day" ? 24 : 168 };
    void action.save({ ...data, reportId });
  };
  return (
    <Panel>
      <form className="grid gap-3" onSubmit={submit}>
        <fieldset>
          <legend className="mb-1 font-display text-h2">Decision</legend>
          <div className="flex flex-wrap gap-2">
            {decisions.map(({ value, label }) => (
              <label
                className={cn(
                  "flex min-h-11 items-center gap-2 rounded-md border border-line-2 px-3",
                  decision === value && "border-copper text-copper-text",
                )}
                key={value}
              >
                <input
                  type="radio"
                  name="decision"
                  checked={decision === value}
                  onChange={() => {
                    setDecision(value);
                  }}
                />
                {label}
              </label>
            ))}
          </div>
        </fieldset>
        {decision === "ban" && (
          <BanFields
            duration={duration}
            setDuration={setDuration}
            reason={reason}
            setReason={setReason}
          />
        )}
        <button className={cn(primaryClass, "justify-self-end")} disabled={action.busy}>
          {decision === "ban"
            ? `Ban ${name}`
            : decision === "dismiss"
              ? "Keep player"
              : "Mute chat"}
        </button>
        {action.notice && <p role="status">{action.notice}</p>}
      </form>
    </Panel>
  );
}

function parseMessages(raw: string) {
  try {
    const parsed = z.array(chatEntrySchema).safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
}

export function ReportDetail({ id, openPlayer }: { id: string; openPlayer: (id: string) => void }) {
  const [revision, setRevision] = useState(0);
  return (
    <RequestData key={revision} path={`/reports/${id}`} schema={reportReply}>
      {({ report, reportedName, reporterName }) => {
        const name = reportedName ?? "Guest";
        const messages = parseMessages(report.messages);
        return (
          <>
            <h1 className="font-display text-h1 font-bold">Report · {name}</h1>
            <p className="capitalize text-muted">
              {report.status} · {reasonLabel[report.reason] ?? report.reason} ·{" "}
              {date(report.createdAt)}
            </p>
            {report.note && <p className="whitespace-pre-wrap break-words">{report.note}</p>}
            <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
              <Panel>
                <h2 className="font-display text-h2">Last messages at the table</h2>
                {messages.length === 0 ? (
                  <p className="text-muted">No messages attached.</p>
                ) : (
                  <ul className="mt-2 divide-y divide-line">
                    {messages.map(({ id: messageId, at, content }) => (
                      <li key={messageId} className="flex flex-wrap gap-2 py-2">
                        <time className="text-muted">{date(at)}</time>
                        <span className="whitespace-pre-wrap break-all">
                          {content.kind === "text" ? content.body : content.kind}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
              <Panel>
                <h2 className="font-display text-h2">{name}</h2>
                <p className="text-muted">Reported by {reporterName ?? "Guest"}</p>
                <button
                  className={cn(buttonClass, "mt-3")}
                  onClick={() => {
                    openPlayer(report.reportedId);
                  }}
                >
                  Open player ›
                </button>
              </Panel>
            </div>
            {report.status === "open" && (
              <ReviewForm
                reportId={id}
                name={name}
                reload={() => {
                  setRevision(revision + 1);
                }}
              />
            )}
          </>
        );
      }}
    </RequestData>
  );
}

function BanDialog({
  userId,
  name,
  cancel,
  reload,
}: {
  userId: string;
  name: string;
  cancel: () => void;
  reload: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [duration, setDuration] = useState<Duration>("7d");
  const [reason, setReason] = useState("");
  const action = useDecision(reload);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby="ban-title"
      onClose={cancel}
      className="m-auto w-[calc(100%-2rem)] max-w-127.5 rounded-xl border border-line-2 bg-surface p-5 text-ink backdrop:bg-background/80"
    >
      <form
        className="grid gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          void action.save({ kind: "block_account", userId, duration, reason });
        }}
      >
        <h2 id="ban-title" className="font-display text-h2 font-bold">
          Ban {name}?
        </h2>
        <BanFields
          duration={duration}
          setDuration={setDuration}
          reason={reason}
          setReason={setReason}
        />
        <p className="text-ink-2">
          This signs the player out and removes them from tables. A bot finishes the match and the
          stake settles normally. Coins and friends are kept.
        </p>
        {action.notice && <p role="status">{action.notice}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <button className={buttonClass} type="button" onClick={cancel}>
            Cancel
          </button>
          <button className={primaryClass} disabled={action.busy}>
            {duration === "permanent"
              ? "Ban permanently"
              : `Ban for ${duration === "7d" ? "7" : "30"} days`}
          </button>
        </div>
      </form>
    </dialog>
  );
}

function PlayerActions({
  id,
  name,
  status,
  reload,
}: {
  id: string;
  name: string;
  status: string;
  reload: () => void;
}) {
  const [ban, setBan] = useState(false);
  const [hours, setHours] = useState(24);
  const action = useDecision(reload);
  return (
    <div className="flex flex-wrap items-end gap-2">
      <form
        className="flex flex-wrap gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void action.save({ kind: "mute_chat", userId: id, hours });
        }}
      >
        <select
          className={fieldClass}
          aria-label="Chat mute length"
          value={hours}
          onChange={(event) => {
            setHours(Number(event.target.value));
          }}
        >
          <option value={24}>24 h</option>
          <option value={168}>7 days</option>
        </select>
        <button className={buttonClass} disabled={action.busy}>
          Mute chat
        </button>
      </form>
      {status === "Banned" ? (
        <button
          className={buttonClass}
          disabled={action.busy}
          onClick={() => {
            void action.save({ kind: "unblock_account", userId: id });
          }}
        >
          Lift ban
        </button>
      ) : (
        <button
          className={primaryClass}
          onClick={() => {
            setBan(true);
          }}
        >
          Ban player
        </button>
      )}
      {action.notice && <p role="status">{action.notice}</p>}
      {ban && (
        <BanDialog
          userId={id}
          name={name}
          cancel={() => {
            setBan(false);
          }}
          reload={reload}
        />
      )}
    </div>
  );
}

export function PlayerDetail({
  id,
  openReport,
  openLedger,
}: {
  id: string;
  openReport: (id: string) => void;
  openLedger: () => void;
}) {
  const [revision, setRevision] = useState(0);
  return (
    <RequestData key={revision} path={`/players/${id}`} schema={playerReply}>
      {({ player, reports, history }) => (
        <>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h1 className="font-display text-h1 font-bold">{player.name}</h1>
              <p className="break-all text-muted">
                {player.username && `@${player.username} · `}user ID {id}
              </p>
            </div>
            <PlayerActions
              id={id}
              name={player.name}
              status={player.status}
              reload={() => {
                setRevision(revision + 1);
              }}
            />
          </div>
          <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
            {[
              ["Level", number(player.level)],
              ["Coins", number(player.coins)],
              ["Matches", number(player.matches)],
              ["Wins", number(player.wins)],
              ["Joined", date(player.joinedAt)],
              ["Last seen", player.lastSeenAt === null ? "—" : date(player.lastSeenAt)],
            ].map(([label, value]) => (
              <Panel key={label}>
                <dt className="text-muted">{label}</dt>
                <dd className="text-title font-semibold">{value}</dd>
              </Panel>
            ))}
          </dl>
          <Panel>
            <h2 className="font-display text-h2">Reports about {player.name}</h2>
            <AdminTable
              labels={["When", "Reason", "Reporter", "Status"]}
              rows={reports.map((item) => [
                date(item.createdAt),
                <button
                  key={item.id}
                  className="min-h-11 text-copper-text"
                  onClick={() => {
                    openReport(item.id);
                  }}
                >
                  {reasonLabel[item.reason] ?? item.reason}
                </button>,
                item.reporterName ?? "Guest",
                item.status,
              ])}
            />
          </Panel>
          <Panel>
            <h2 className="font-display text-h2">History</h2>
            <AdminTable
              labels={["When", "Decision", "Reason"]}
              rows={history.map((item) => [
                date(item.createdAt),
                item.kind.replaceAll("_", " "),
                item.reason,
              ])}
            />
          </Panel>
          <Panel>
            <h2 className="font-display text-h2">Coin movements</h2>
            <button className={cn(buttonClass, "mt-2")} onClick={openLedger}>
              Open ledger ›
            </button>
          </Panel>
        </>
      )}
    </RequestData>
  );
}

export function CoinCorrection() {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [userId, setUserId] = useState("");
  const [amount, setAmount] = useState("");
  const [debit, setDebit] = useState(false);
  const [reason, setReason] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const pending = useRef<{ body: string; key: string } | null>(null);
  const path = `/players?q=${encodeURIComponent(query)}`;
  const submit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy || userId === "") return;
    setBusy(true);
    const body = JSON.stringify({ userId, amount: Number(amount) * (debit ? -1 : 1), reason });
    const key = pending.current?.body === body ? pending.current.key : crypto.randomUUID();
    pending.current = { body, key };
    try {
      const { balance } = await adminRequest("/corrections", correctionReply, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": key },
        body,
      });
      pending.current = null;
      setNotice(
        balance === null
          ? "Correction applied."
          : `Correction applied. Balance after: ${number(balance)}.`,
      );
      setAmount("");
      setReason("");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "The correction could not be applied.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <h1 className="font-display text-h1 font-bold">Coin correction</h1>
      <Panel className="grid max-w-165 gap-3">
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            setQuery(search);
            setUserId("");
          }}
        >
          <label className="grid gap-1">
            Search username
            <input
              className={fieldClass}
              value={search}
              maxLength={64}
              onChange={(event) => {
                setSearch(event.target.value);
              }}
            />
          </label>
          <button className={buttonClass}>Search</button>
        </form>
        <form
          className="grid gap-3"
          onSubmit={(event) => {
            void submit(event);
          }}
        >
          <RequestData key={path} path={path} schema={playersReply}>
            {({ players }) => (
              <label className="grid gap-1">
                Player
                <select
                  required
                  className={fieldClass}
                  value={userId}
                  onChange={(event) => {
                    setUserId(event.target.value);
                  }}
                >
                  <option value="">Choose a player</option>
                  {players.map((player) =>
                    player.username === null ? null : (
                      <option key={player.id} value={player.id}>
                        @{player.username} · {number(player.coins)} coins
                      </option>
                    ),
                  )}
                </select>
              </label>
            )}
          </RequestData>
          <label className="grid gap-1">
            Movement
            <select
              className={fieldClass}
              value={debit ? "remove" : "add"}
              onChange={(event) => {
                setDebit(event.target.value === "remove");
              }}
            >
              <option value="add">Add (mint)</option>
              <option value="remove">Remove (burn)</option>
            </select>
          </label>
          <label className="grid gap-1">
            Amount
            <input
              className={fieldClass}
              type="number"
              min={1}
              max={Number.MAX_SAFE_INTEGER}
              step={1}
              required
              value={amount}
              onChange={(event) => {
                setAmount(event.target.value);
              }}
            />
          </label>
          <label className="grid gap-1">
            Reason stored with your admin ID
            <textarea
              className={fieldClass}
              required
              maxLength={200}
              value={reason}
              onChange={(event) => {
                setReason(event.target.value);
              }}
            />
          </label>
          <p className="text-muted">Recorded as one balanced ledger transaction.</p>
          {notice && <p role="status">{notice}</p>}
          <button className={cn(primaryClass, "justify-self-end")} disabled={busy || userId === ""}>
            Apply correction
          </button>
        </form>
      </Panel>
    </>
  );
}
