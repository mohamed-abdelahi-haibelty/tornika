import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { changedFiles } from "./changes.ts";

let repo: string;

function git(...args: string[]): void {
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], {
    cwd: repo,
    stdio: "ignore",
  });
}

function write(path: string, content = path): void {
  writeFileSync(join(repo, path), content);
}

beforeEach(() => {
  repo = mkdtempSync(join(tmpdir(), "gate-changes-"));
  git("init", "-q", "-b", "main");
  for (const f of ["a.ts", "b.ts", "c.ts", "d.ts"]) write(f);
  git("add", ".");
  git("commit", "-qm", "base");
});

afterEach(() => {
  rmSync(repo, { recursive: true, force: true });
});

describe("changedFiles", () => {
  it("includes committed, staged, unstaged, untracked and deleted files", () => {
    git("switch", "-qc", "feat/x");
    write("a.ts", "committed");
    git("commit", "-qam", "change a");
    write("b.ts", "staged");
    git("add", "b.ts");
    write("c.ts", "unstaged");
    write("new.ts");
    rmSync(join(repo, "d.ts"));

    const changes = changedFiles(repo);
    expect(changes.files).toEqual(["a.ts", "b.ts", "c.ts", "d.ts", "new.ts"]);
    expect(changes.base).toMatch(/^[0-9a-f]{40}$/);
  });

  it("reports an unknown base when there is no main branch, so callers select everything", () => {
    git("branch", "-m", "main", "trunk");
    write("c.ts", "unstaged");
    const changes = changedFiles(repo);
    expect(changes.base).toBeNull();
    expect(changes.files).toEqual(["c.ts"]);
  });
});
