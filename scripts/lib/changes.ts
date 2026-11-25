/** Which files changed: committed on the branch, staged, unstaged and untracked. */
import { execFileSync } from "node:child_process";

function git(cwd: string, args: readonly string[]): string | null {
  try {
    return execFileSync("git", args, {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return null;
  }
}

function lines(text: string | null): string[] {
  return (text ?? "").split("\n").filter(Boolean);
}

export interface Changes {
  /** Repository-relative paths, sorted; deleted files included. */
  files: string[];
  /**
   * The commit the branch is compared with, or null when no `main` or `origin/main`
   * exists. Callers treat null as "anything may have changed" and select everything.
   */
  base: string | null;
}

export function changedFiles(cwd: string): Changes {
  const base =
    git(cwd, ["merge-base", "main", "HEAD"]) ?? git(cwd, ["merge-base", "origin/main", "HEAD"]);
  // `git diff <base>` compares the working tree with the base: committed, staged and
  // unstaged changes together. Without a base, only the working tree against HEAD.
  const diff = git(cwd, ["diff", "--name-only", base ?? "HEAD"]);
  const untracked = git(cwd, ["ls-files", "--others", "--exclude-standard"]);
  const files = [...new Set([...lines(diff), ...lines(untracked)])].sort();
  return { files, base };
}
