/**
 * The machine-wide lock for heavy steps (build, e2e, Lighthouse). One file shared by
 * every project on the machine; whoever holds it runs, everyone else waits.
 */
import { linkSync, mkdirSync, readFileSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

export interface LockInfo {
  pid: number;
  project: string;
  command: string;
  startedAt: string;
}

export interface LockDeps {
  /** Whether a process with this ID is still running. */
  isAlive: (pid: number) => boolean;
  sleep: (ms: number) => Promise<void>;
  /** Called once per distinct holder while waiting (the parsed lock, or its raw text). */
  onWait: (holder: LockInfo | string) => void;
  pollMs?: number;
}

function readHolder(path: string): LockInfo | string | null {
  let raw: string;
  try {
    raw = readFileSync(path, "utf8");
  } catch {
    return null; // Released between our attempt and this read.
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      "pid" in parsed &&
      typeof parsed.pid === "number"
    ) {
      return parsed as LockInfo;
    }
  } catch {
    // Not ours: fall through and report the raw text.
  }
  return raw.trim();
}

/** Writes the lock atomically: a complete file appears, or nothing does. */
function tryCreate(path: string, info: LockInfo): boolean {
  const temp = `${path}.${String(info.pid)}.tmp`;
  writeFileSync(temp, JSON.stringify(info));
  try {
    linkSync(temp, path);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") return false;
    throw error;
  } finally {
    rmSync(temp, { force: true });
  }
}

/**
 * Waits until the lock is free, then takes it. A lock whose holder process is dead is
 * cleared; a lock that cannot be read is never cleared, only waited on.
 */
export async function acquireLock(path: string, info: LockInfo, deps: LockDeps): Promise<void> {
  mkdirSync(dirname(path), { recursive: true });
  let lastReported = "";
  for (;;) {
    if (tryCreate(path, info)) return;
    const holder = readHolder(path);
    if (holder === null) continue;
    if (typeof holder !== "string" && !deps.isAlive(holder.pid)) {
      // Stale. Re-read just before removing, so a lock retaken meanwhile is kept.
      const again = readHolder(path);
      if (again !== null && typeof again !== "string" && again.pid === holder.pid) {
        rmSync(path, { force: true });
      }
      continue;
    }
    const key = typeof holder === "string" ? holder : JSON.stringify(holder);
    if (key !== lastReported) {
      deps.onWait(holder);
      lastReported = key;
    }
    await deps.sleep(deps.pollMs ?? 2000);
  }
}

/** Removes the lock only if `pid` holds it. */
export function releaseLock(path: string, pid: number): void {
  const holder = readHolder(path);
  if (holder !== null && typeof holder !== "string" && holder.pid === pid) {
    unlinkSync(path);
  }
}

export function isProcessAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // EPERM: the process exists but belongs to another user.
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}
