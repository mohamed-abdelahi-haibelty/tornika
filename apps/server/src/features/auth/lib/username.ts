/** Username rules (Interpretation 18; security-privacy: impersonation). Pure, no I/O. */
import { NAMES } from "@tornika/protocol/config";

/**
 * Latin letters, Western digits, underscore and the basic Arabic letters (U+0621–U+063A,
 * U+0641–U+064A). Tatweel, diacritics, Arabic-Indic digits and invisible characters are
 * left out: they make names that look alike.
 */
const ALLOWED = /^[A-Za-z0-9_ء-غف-ي]+$/;

/** The Arabic forms of the reserved names, written with a bare alef (see `foldArabic`). */
const RESERVED_ARABIC = ["مدير", "ادمن", "مشرف", "دعم", "نظام", "تورنيكا"];

/** One spelling per Arabic letter that has several common forms (alef, final yeh). */
function foldArabic(text: string): string {
  return text.replace(/[أإآ]/g, "ا").replace(/ى/g, "ي");
}

/** The form usernames are unique in: Latin letters lower-cased, Arabic left as typed. */
export function normalizeUsername(username: string): string {
  return username.toLowerCase();
}

/**
 * Whether `username` may be used: 3–20 allowed characters, and no reserved name inside it
 * (Latin ignoring case, Arabic ignoring alef forms), so `admin_1` or `الدعم` are refused.
 */
export function checkUsername(username: string): boolean {
  // Every allowed character is one UTF-16 unit, so `length` counts characters once checked.
  if (!ALLOWED.test(username)) return false;
  if (username.length < NAMES.username.min || username.length > NAMES.username.max) return false;
  const folded = foldArabic(normalizeUsername(username));
  return ![...NAMES.reserved, ...RESERVED_ARABIC].some((word) => folded.includes(word));
}
