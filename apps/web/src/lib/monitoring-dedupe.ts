const key = "tornika.monitoring.fingerprints";

/** Session storage survives a reload in this tab, including in an installed app. */
export function createSessionDedupe(
  storage: Pick<Storage, "getItem" | "setItem"> | undefined,
  limit = 100,
): (fingerprint: string) => boolean {
  const fingerprints = new Set<string>();
  try {
    const previous: unknown = JSON.parse(storage?.getItem(key) ?? "[]");
    if (Array.isArray(previous)) {
      for (const item of previous.slice(0, limit)) {
        if (typeof item === "string") fingerprints.add(item);
      }
    }
  } catch {
    // Private browsing and storage corruption both use the in-memory fallback.
  }
  return (fingerprint) => {
    if (fingerprints.has(fingerprint) || fingerprints.size >= limit) return false;
    fingerprints.add(fingerprint);
    try {
      storage?.setItem(key, JSON.stringify([...fingerprints]));
    } catch {
      // The in-memory limit still applies when storage is unavailable.
    }
    return true;
  };
}
