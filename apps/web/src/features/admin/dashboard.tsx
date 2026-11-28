"use client";

import Link from "next/link";
import { Bell, Coins, Flag, Users } from "lucide-react";
import { useEffect, useState } from "react";
import { CreditLink } from "@/components/credit-link";
import { Wordmark } from "@/components/wordmark";
import { cn } from "@/lib/utils";
import { alertsReply, ledgerReply, playersReply, reportsReply, sessionReply } from "./api";
import { CoinCorrection, PlayerDetail, ReportDetail } from "./details";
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

const tabs = [
  { id: "players", label: "Players", Icon: Users },
  { id: "reports", label: "Reports", Icon: Flag },
  { id: "corrections", label: "Coin corrections", Icon: Coins },
  { id: "alerts", label: "Alerts", Icon: Bell },
] as const;

type Tab = (typeof tabs)[number]["id"];
type Detail = { kind: "player" | "report" | "ledger"; id: string } | null;

function Pagination({
  previous,
  next,
}: {
  previous?: (() => void) | undefined;
  next?: (() => void) | undefined;
}) {
  if (previous === undefined && next === undefined) return null;
  return (
    <div className="mt-4 flex gap-2">
      <button className={buttonClass} disabled={previous === undefined} onClick={previous}>
        Previous
      </button>
      <button className={buttonClass} disabled={next === undefined} onClick={next}>
        Next
      </button>
    </div>
  );
}

function Players({ open }: { open: (id: string) => void }) {
  const [q, setQ] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [page, setPage] = useState(0);
  const path = `/players?${new URLSearchParams({ q: search, filter, page: String(page) })}`;
  return (
    <>
      <h1 className="font-display text-h1 font-bold">Players</h1>
      <form
        className="flex flex-wrap gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          setSearch(q);
          setPage(0);
        }}
      >
        <input
          className={fieldClass}
          aria-label="Search username"
          placeholder="Search username"
          value={q}
          onChange={(event) => {
            setQ(event.target.value);
          }}
        />
        <button className={buttonClass}>Search</button>
      </form>
      <div className="flex flex-wrap gap-2" aria-label="Player filters">
        {["all", "reported", "muted", "banned", "guests"].map((value) => (
          <button
            key={value}
            className={cn(filter === value ? primaryClass : buttonClass, "capitalize")}
            aria-pressed={filter === value}
            onClick={() => {
              setFilter(value);
              setPage(0);
            }}
          >
            {value}
          </button>
        ))}
      </div>
      <RequestData key={path} path={path} schema={playersReply}>
        {({ players, nextPage }) => (
          <>
            <AdminTable
              labels={["Player", "Level", "Coins", "Matches", "Open reports", "Status"]}
              rows={players.map((player) => [
                <button
                  type="button"
                  className="flex min-h-11 flex-col justify-center text-start text-copper-text"
                  onClick={() => {
                    open(player.id);
                  }}
                  key={player.id}
                >
                  {player.name}
                  {player.username && <small className="text-muted">@{player.username}</small>}
                </button>,
                number(player.level),
                number(player.coins),
                number(player.matches),
                number(player.reports),
                player.status,
              ])}
            />
            <Pagination
              previous={
                page > 0
                  ? () => {
                      setPage(page - 1);
                    }
                  : undefined
              }
              next={
                nextPage === null
                  ? undefined
                  : () => {
                      setPage(nextPage);
                    }
              }
            />
          </>
        )}
      </RequestData>
    </>
  );
}

function Reports({ open }: { open: (id: string) => void }) {
  const [status, setStatus] = useState("open");
  const [page, setPage] = useState(0);
  const path = `/reports?status=${status}&page=${String(page)}`;
  return (
    <>
      <h1 className="font-display text-h1 font-bold">Reports</h1>
      <div className="flex gap-2">
        {["open", "closed"].map((value) => (
          <button
            key={value}
            className={cn(status === value ? primaryClass : buttonClass, "capitalize")}
            aria-pressed={status === value}
            onClick={() => {
              setStatus(value);
              setPage(0);
            }}
          >
            {value}
          </button>
        ))}
      </div>
      <RequestData key={path} path={path} schema={reportsReply}>
        {({ reports }) => (
          <>
            <AdminTable
              labels={["Reported", "By", "Reason", "Note", "Status", "When"]}
              rows={reports.map((item) => [
                <button
                  className="min-h-11 text-copper-text"
                  onClick={() => {
                    open(item.id);
                  }}
                  key={item.id}
                >
                  {item.reportedName ?? "Guest"}
                </button>,
                item.reporterName ?? "Guest",
                reasonLabel[item.reason] ?? item.reason,
                item.note,
                item.status,
                date(item.createdAt),
              ])}
            />
            <Pagination
              previous={
                page > 0
                  ? () => {
                      setPage(page - 1);
                    }
                  : undefined
              }
              next={
                reports.length === 30
                  ? () => {
                      setPage(page + 1);
                    }
                  : undefined
              }
            />
          </>
        )}
      </RequestData>
    </>
  );
}

function Alerts() {
  const [page, setPage] = useState(0);
  const path = `/alerts?page=${String(page)}`;
  return (
    <>
      <h1 className="font-display text-h1 font-bold">Alerts</h1>
      <RequestData key={path} path={path} schema={alertsReply}>
        {({ reconciliation, pairs }) => (
          <>
            <AdminTable
              labels={["Alert", "Detail", "Status"]}
              rows={[
                ...reconciliation.map((run) => [
                  "Reconciliation failed",
                  <details key={run.id}>
                    <summary>{date(run.ranAt)}</summary>
                    <pre className="whitespace-pre-wrap break-all">{run.details}</pre>
                  </details>,
                  "Open",
                ]),
                ...pairs.map((pair) => [
                  "Quick-play pair over 5 a day",
                  `${pair.lowName ?? pair.userLow} + ${pair.highName ?? pair.userHigh} · ${String(pair.count)} matches · ${pair.utcDay}`,
                  "Review",
                ]),
              ]}
            />
            <Pagination
              previous={
                page > 0
                  ? () => {
                      setPage(page - 1);
                    }
                  : undefined
              }
              next={
                reconciliation.length === 30 || pairs.length === 30
                  ? () => {
                      setPage(page + 1);
                    }
                  : undefined
              }
            />
          </>
        )}
      </RequestData>
    </>
  );
}

function Ledger({ id }: { id: string }) {
  const [cursor, setCursor] = useState("");
  const path = `/players/${id}/ledger?cursor=${encodeURIComponent(cursor)}`;
  return (
    <>
      <h1 className="font-display text-h1 font-bold">Coin movements</h1>
      <RequestData key={path} path={path} schema={ledgerReply}>
        {({ items, nextCursor }) => (
          <>
            <AdminTable
              labels={["Movement", "Amount", "When"]}
              rows={items.map((item) => [
                item.kind.replaceAll("_", " "),
                number(item.amount),
                date(item.createdAt),
              ])}
            />
            <Pagination
              previous={
                cursor
                  ? () => {
                      setCursor("");
                    }
                  : undefined
              }
              next={
                nextCursor === null
                  ? undefined
                  : () => {
                      setCursor(nextCursor);
                    }
              }
            />
          </>
        )}
      </RequestData>
    </>
  );
}

function Dashboard({ expiresAt }: { expiresAt: number }) {
  const [tab, setTab] = useState<Tab>("players");
  const [detail, setDetail] = useState<Detail>(null);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(Date.now());
    }, 1000);
    return () => {
      window.clearInterval(timer);
    };
  }, []);
  if (expiresAt <= now)
    return (
      <main className="p-8">
        <h1>Session expired</h1>
        <Link className="text-copper-text underline" href="/">
          Sign in with your passkey again
        </Link>
      </main>
    );
  const go = (id: Tab) => {
    setTab(id);
    setDetail(null);
  };
  return (
    <div className="mx-auto grid min-h-dvh max-w-320 md:grid-cols-[calc(var(--spacing)*55)_1fr]">
      <aside className="flex flex-col gap-2 border-b border-line px-4 py-6 md:border-e md:border-b-0">
        <Wordmark className="mb-2 text-title" />
        <nav aria-label="Admin" className="flex flex-wrap gap-1 md:flex-col">
          {tabs.map(({ id, label, Icon }) => (
            <button
              className={cn(
                "flex min-h-11 items-center gap-2 rounded-md px-3 py-2 text-start text-ink-2",
                tab === id && "bg-copper/15 text-copper-text",
              )}
              key={id}
              aria-current={tab === id ? "page" : undefined}
              onClick={() => {
                go(id);
              }}
            >
              <Icon aria-hidden className="size-4" />
              {label}
            </button>
          ))}
        </nav>
        <p className="mt-3 text-small text-muted">
          Passkey session · {Math.ceil((expiresAt - now) / 60_000)} min left
        </p>
        <CreditLink label="Designed & built by" className="mt-auto hidden text-start md:block" />
      </aside>
      <main className="flex min-w-0 flex-col gap-4 px-4 py-6 md:px-8">
        {detail !== null ? (
          <>
            <button
              className={cn(buttonClass, "self-start")}
              onClick={() => {
                setDetail(detail.kind === "ledger" ? { kind: "player", id: detail.id } : null);
              }}
            >
              Back
            </button>
            {detail.kind === "player" && (
              <PlayerDetail
                key={detail.id}
                id={detail.id}
                openReport={(id) => {
                  setDetail({ kind: "report", id });
                }}
                openLedger={() => {
                  setDetail({ kind: "ledger", id: detail.id });
                }}
              />
            )}
            {detail.kind === "report" && (
              <ReportDetail
                key={detail.id}
                id={detail.id}
                openPlayer={(id) => {
                  setDetail({ kind: "player", id });
                }}
              />
            )}
            {detail.kind === "ledger" && <Ledger key={detail.id} id={detail.id} />}
          </>
        ) : (
          <>
            {tab === "players" && (
              <Players
                open={(id) => {
                  setDetail({ kind: "player", id });
                }}
              />
            )}
            {tab === "reports" && (
              <Reports
                open={(id) => {
                  setDetail({ kind: "report", id });
                }}
              />
            )}
            {tab === "corrections" && <CoinCorrection />}
            {tab === "alerts" && <Alerts />}
          </>
        )}
      </main>
    </div>
  );
}

export function AdminDashboard() {
  return (
    <RequestData path="" schema={sessionReply}>
      {({ expiresAt }) => <Dashboard expiresAt={expiresAt} />}
    </RequestData>
  );
}
