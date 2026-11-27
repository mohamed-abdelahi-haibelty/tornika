import { LANGUAGES } from "@tornika/protocol/config";

/** The interface languages a profile can hold (data model: `profile.language`). */
export type Language = (typeof LANGUAGES)[number];

function isLanguage(tag: string): tag is Language {
  return (LANGUAGES as readonly string[]).includes(tag);
}

/**
 * The device's language for a new profile, from `Accept-Language`: the supported
 * language with the highest weight (ties keep the header's order), else Arabic.
 */
export function languageFromHeader(header: string | null): Language {
  let best: { language: Language; weight: number } | null = null;
  for (const part of (header ?? "").split(",")) {
    const [range = "", ...params] = part.trim().split(";");
    const language = range.trim().toLowerCase().split("-")[0] ?? "";
    const q = params.map((p) => p.trim()).find((p) => p.startsWith("q="));
    const weight = q === undefined ? 1 : Number(q.slice(2));
    if (!isLanguage(language) || !(weight > 0)) continue;
    if (best === null || weight > best.weight) best = { language, weight };
  }
  return best?.language ?? "ar";
}
