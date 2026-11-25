/** Catalogue parity: every locale has the same keys and the same ICU arguments. */
import {
  isLiteralElement,
  isPluralElement,
  isPoundElement,
  isSelectElement,
  isTagElement,
  type MessageFormatElement,
  parse,
} from "@formatjs/icu-messageformat-parser";

export interface Catalogue {
  /** Repository-relative path, used in reports. */
  file: string;
  /** The parsed JSON: nested objects of messages. */
  messages: unknown;
}

export interface ParityProblem {
  file: string;
  key: string;
  problem: string;
}

/** Flattens nested messages into dot-separated keys. */
function flatten(value: unknown, prefix: string, out: Map<string, unknown>): Map<string, unknown> {
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    for (const [key, child] of Object.entries(value)) {
      flatten(child, prefix ? `${prefix}.${key}` : key, out);
    }
  } else {
    out.set(prefix, value);
  }
  return out;
}

/** Argument names (`{name}`) and rich-text tags (`<b>`) used anywhere in a message. */
function argumentsOf(elements: readonly MessageFormatElement[], out: Set<string>): Set<string> {
  for (const element of elements) {
    if (isLiteralElement(element) || isPoundElement(element)) continue;
    if (isTagElement(element)) {
      out.add(`<${element.value}>`);
      argumentsOf(element.children, out);
      continue;
    }
    out.add(`{${element.value}}`);
    if (isPluralElement(element) || isSelectElement(element)) {
      for (const option of Object.values(element.options)) argumentsOf(option.value, out);
    }
  }
  return out;
}

export function checkParity(catalogues: readonly Catalogue[]): ParityProblem[] {
  const problems: ParityProblem[] = [];
  const flat = catalogues.map((c) => ({
    file: c.file,
    messages: flatten(c.messages, "", new Map()),
  }));
  const allKeys = [...new Set(flat.flatMap((c) => [...c.messages.keys()]))].sort();

  for (const key of allKeys) {
    const args = new Map<string, Set<string>>();
    for (const { file, messages } of flat) {
      if (!messages.has(key)) {
        problems.push({ file, key, problem: "missing key" });
        continue;
      }
      const message = messages.get(key);
      if (typeof message !== "string") {
        problems.push({ file, key, problem: "not a string" });
        continue;
      }
      try {
        args.set(file, argumentsOf(parse(message), new Set()));
      } catch {
        problems.push({ file, key, problem: "invalid ICU message" });
      }
    }
    const union = new Set([...args.values()].flatMap((set) => [...set]));
    for (const [file, own] of args) {
      for (const arg of [...union].sort()) {
        if (!own.has(arg)) problems.push({ file, key, problem: `missing argument ${arg}` });
      }
    }
  }
  return problems;
}
