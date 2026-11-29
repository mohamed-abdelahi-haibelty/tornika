const REDACTED = "[redacted]";
const privateField =
  /password|passphrase|authorization|cookie|token|resume(?:key|secret)|recovery(?:code|key)|credential|secret|privatekey|sdp|audio|^hand$|drawpile|playedaces|^headers$|^body$|^querystring$|^fragment$|^vars$|^precontext$|^postcontext$|^contextline$/i;
const privateLabel = String.raw`(?:[\w-]*(?:password|authorization|cookies?|token|secret|credential|resume[_-]?key|recovery[_-]?code|sdp|private[_-]?key)[\w-]*|code)`;
const quotedAssignment = new RegExp(
  String.raw`((?:["']${privateLabel}["']|\b${privateLabel})\s*[=:]\s*)(["'])(?:\\.|(?!\2).)*\2`,
  "gi",
);
const assignment = new RegExp(
  String.raw`(\b${privateLabel}\s*[=:]\s*)(?![\s"'])[^\r\n,;}"']+?(?=\s+\b${privateLabel}\s*[=:]|[\r\n,;}"']|$)`,
  "gi",
);

/** Preserve source paths while omitting URL credentials, query strings and fragments. */
export function monitoringUrl(value: string): string {
  if (/^(?:data|blob|javascript):/i.test(value)) return REDACTED;
  return value.split(/[?#]/, 1)[0]?.replace(/(\/\/)[^/@\s]+@/, "$1") ?? "";
}

function scrubString(value: string): string {
  return value
    .replace(/(?:^|\n)Failed query:[\s\S]+$/i, "Database query failed")
    .replace(/\bparams:\s*[^\n]+/gi, `params: ${REDACTED}`)
    .replace(/\b(?:https?|wss?):\/\/[^\s"'<>]+/gi, monitoringUrl)
    .replace(quotedAssignment, (_match, prefix: string, quote: string) => {
      return `${prefix}${quote}${REDACTED}${quote}`;
    })
    .replace(assignment, `$1${REDACTED}`)
    .replace(/\b(?:Bearer|Basic)\s+[\w+/=.-]{8,}/gi, REDACTED);
}

/** Sentry events and breadcrumbs are JSON records. Strip private fields at any depth. */
export function scrubMonitoringStrings<T>(data: T): T {
  function visit(value: unknown, field: string): unknown {
    if (typeof value === "string") {
      return /^(url|filename|abs_path|from|to|href|src|referrer)$/.test(field)
        ? scrubString(monitoringUrl(value))
        : scrubString(value);
    }
    if (Array.isArray(value)) return value.map((item: unknown) => visit(item, field));
    if (value === null || typeof value !== "object") return value;
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => {
          const name = key.replace(/[^a-z]/gi, "");
          return !privateField.test(name) && !(field === "request" && name === "data");
        })
        .map(([key, child]: [string, unknown]) => [key, visit(child, key)]),
    );
  }
  return visit(data, "") as T;
}
