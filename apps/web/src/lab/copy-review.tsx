"use client";

import { useMemo, useState } from "react";
import { copyRows } from "./copy-rows";

/**
 * Staging copy review: every string with its key and the screen it belongs to, in
 * Arabic, French and English, so the owner can review the translations in one place.
 */
export function CopyReview() {
  const rows = useMemo(() => copyRows(), []);
  const [query, setQuery] = useState("");
  const shown = rows.filter((row) =>
    [row.key, row.screen, row.en, row.fr, row.ar].some((text) =>
      text.toLowerCase().includes(query.trim().toLowerCase()),
    ),
  );
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-4 px-4 py-6" dir="ltr">
      <h1 className="font-display text-h1 font-bold">Copy review</h1>
      <p className="text-ink-2">
        {rows.length} strings. Each row shows the key, where it appears, and the text in Arabic,
        French and English.
      </p>
      <input
        className="min-h-11 rounded-lg border border-line-2 bg-surface px-3"
        aria-label="Search strings"
        placeholder="Search"
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
        }}
      />
      <div className="overflow-x-auto" role="region" aria-label="Strings" tabIndex={0}>
        <table className="w-full border-collapse text-start text-small">
          <thead>
            <tr className="text-muted">
              {["Key", "Screen", "العربية", "Français", "English"].map((label) => (
                <th key={label} scope="col" className="border-b border-line px-2 py-2 text-start">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((row) => (
              <tr key={row.key} className="align-top">
                <td className="border-b border-line px-2 py-2 font-mono break-all">{row.key}</td>
                <td className="border-b border-line px-2 py-2">{row.screen}</td>
                <td className="border-b border-line px-2 py-2 text-body" dir="rtl" lang="ar">
                  {row.ar}
                </td>
                <td className="border-b border-line px-2 py-2" lang="fr">
                  {row.fr}
                </td>
                <td className="border-b border-line px-2 py-2" lang="en">
                  {row.en}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  );
}
