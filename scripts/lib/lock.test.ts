import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { acquireLock, type LockInfo, releaseLock } from "./lock.ts";

let dir: string;
let lockPath: string;

const me: LockInfo = { pid: 1000, project: "tornika", command: "verify", startedAt: "now" };
const other: LockInfo = { pid: 2000, project: "java-app", command: "build", startedAt: "earlier" };

function holder(): LockInfo {
  return JSON.parse(readFileSync(lockPath, "utf8")) as LockInfo;
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "gate-lock-"));
  lockPath = join(dir, "nested", "dev-gate.lock");
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("acquireLock", () => {
  it("takes a free lock at once", async () => {
    let slept = 0;
    await acquireLock(lockPath, me, {
      isAlive: () => true,
      sleep: () => {
        slept += 1;
        return Promise.resolve();
      },
      onWait: () => undefined,
    });
    expect(holder()).toEqual(me);
    expect(slept).toBe(0);
  });

  it("waits while a live process holds the lock, reports the holder, then takes it", async () => {
    await acquireLock(lockPath, other, {
      isAlive: () => true,
      sleep: () => Promise.resolve(),
      onWait: () => undefined,
    });
    const waitedFor: (LockInfo | string)[] = [];
    let slept = 0;
    await acquireLock(lockPath, me, {
      isAlive: () => true,
      sleep: () => {
        slept += 1;
        // The other gate finishes after the third poll.
        if (slept === 3) releaseLock(lockPath, other.pid);
        return Promise.resolve();
      },
      onWait: (h) => waitedFor.push(h),
    });
    expect(slept).toBe(3);
    expect(waitedFor).toEqual([other]);
    expect(holder()).toEqual(me);
  });

  it("clears a stale lock whose process is dead and takes it without waiting", async () => {
    await acquireLock(lockPath, other, {
      isAlive: () => true,
      sleep: () => Promise.resolve(),
      onWait: () => undefined,
    });
    let slept = 0;
    await acquireLock(lockPath, me, {
      isAlive: (pid) => pid !== other.pid,
      sleep: () => {
        slept += 1;
        return Promise.resolve();
      },
      onWait: () => undefined,
    });
    expect(slept).toBe(0);
    expect(holder()).toEqual(me);
  });

  it("never clears a lock it cannot read, and waits instead", async () => {
    await acquireLock(lockPath, other, {
      isAlive: () => true,
      sleep: () => Promise.resolve(),
      onWait: () => undefined,
    });
    writeFileSync(lockPath, "held by another tool");
    const waitedFor: (LockInfo | string)[] = [];
    let slept = 0;
    await acquireLock(lockPath, me, {
      isAlive: () => false,
      sleep: () => {
        slept += 1;
        if (slept === 2) rmSync(lockPath);
        return Promise.resolve();
      },
      onWait: (h) => waitedFor.push(h),
    });
    expect(waitedFor).toEqual(["held by another tool"]);
    expect(holder()).toEqual(me);
  });
});

describe("two gates at once", () => {
  it("never hold the lock at the same time", async () => {
    const events: string[] = [];
    const gate = async (info: LockInfo) => {
      await acquireLock(lockPath, info, {
        isAlive: () => true,
        sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
        onWait: () => undefined,
        pollMs: 5,
      });
      events.push(`start ${String(info.pid)}`);
      await new Promise((resolve) => setTimeout(resolve, 30)); // the heavy step
      events.push(`end ${String(info.pid)}`);
      releaseLock(lockPath, info.pid);
    };
    await Promise.all([gate(me), gate(other)]);
    expect(events).toHaveLength(4);
    expect(events[0]?.startsWith("start")).toBe(true);
    // Whoever starts first ends before the other starts.
    expect(events[1]).toBe(events[0]?.replace("start", "end"));
  });
});

describe("releaseLock", () => {
  it("removes only a lock held by the given process", async () => {
    await acquireLock(lockPath, other, {
      isAlive: () => true,
      sleep: () => Promise.resolve(),
      onWait: () => undefined,
    });
    releaseLock(lockPath, me.pid);
    expect(existsSync(lockPath)).toBe(true);
    releaseLock(lockPath, other.pid);
    expect(existsSync(lockPath)).toBe(false);
  });
});
