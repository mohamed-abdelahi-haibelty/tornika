/**
 * One JSON line per event, read in Workers Logs. Never pass names, emails, chat text or
 * secrets: identifiers and numbers only (error-handling Rule 5).
 */
type Fields = Readonly<Record<string, string | number | boolean | null>>;

export function logInfo(event: string, fields: Fields): void {
  console.log(JSON.stringify({ level: "info", event, ...fields }));
}

export function logError(event: string, fields: Fields): void {
  console.error(JSON.stringify({ level: "error", event, ...fields }));
}

export function logWarn(event: string, fields: Fields): void {
  console.warn(JSON.stringify({ level: "warn", event, ...fields }));
}
