"use client";

import { type ReactNode, useEffect, useState } from "react";
import type { z } from "zod";
import { cn } from "@/lib/utils";
import { adminRequest } from "./api";

export const fieldClass = "min-h-11 min-w-0 rounded-md border border-line-2 bg-surface px-3 py-2";
export const buttonClass =
  "inline-flex min-h-11 items-center justify-center rounded-md border border-line-2 bg-surface px-3 py-2 text-ink hover:border-copper disabled:opacity-50";
export const primaryClass = cn(buttonClass, "border-copper/60 bg-copper/15 text-copper-text");
export const reasonLabel: Readonly<Record<string, string>> = {
  abuse: "Abusive chat",
  cheating: "Cheating claim",
  offensive_name: "Offensive name",
  spam: "Spam",
  other: "Other",
};

export const number = (value: number) => new Intl.NumberFormat("en").format(value);
export const date = (value: number) =>
  new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(value);

export function RequestData<S extends z.ZodType>({
  path,
  schema,
  children,
}: {
  path: string;
  schema: S;
  children: (value: z.infer<S>) => ReactNode;
}) {
  const [state, setState] = useState<{ value: z.infer<S> } | { error: string }>();
  useEffect(() => {
    const controller = new AbortController();
    void adminRequest(path, schema, { signal: controller.signal }).then(
      (value) => {
        if (!controller.signal.aborted) setState({ value });
      },
      (error: unknown) => {
        if (!controller.signal.aborted) {
          setState({ error: error instanceof Error ? error.message : "The request failed." });
        }
      },
    );
    return () => {
      controller.abort();
    };
  }, [path, schema]);
  if (state === undefined) return <p role="status">Loading…</p>;
  if ("error" in state) return <p role="alert">{state.error}</p>;
  return children(state.value);
}

export function AdminTable({ labels, rows }: { labels: string[]; rows: ReactNode[][] }) {
  if (rows.length === 0) return <p className="text-muted">No results.</p>;
  return (
    <div className="max-w-full overflow-auto" role="region" aria-label="Results table" tabIndex={0}>
      <table className="w-full border-collapse text-start text-body">
        <thead>
          <tr>
            {labels.map((label) => (
              <th
                key={label}
                scope="col"
                className="border-b border-line px-3 py-2 text-start text-small font-medium tracking-wide text-muted uppercase"
              >
                {label === "Open player" ? <span className="sr-only">{label}</span> : label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((cells, row) => (
            <tr key={row}>
              {cells.map((cell, column) => (
                <td className="border-b border-line px-3 py-2 align-middle" key={column}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
