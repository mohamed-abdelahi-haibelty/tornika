/**
 * The table and hub socket protocol's version (semver). A `hello` from a different major
 * is refused: messages may have changed shape. Minor and patch changes stay compatible.
 */
export const PROTOCOL_VERSION = "4.0.0";

const SEMVER = /^(\d+)\.(\d+)\.(\d+)$/;

export function isSupportedProtocol(version: string): boolean {
  const theirs = SEMVER.exec(version);
  const ours = SEMVER.exec(PROTOCOL_VERSION);
  return theirs !== null && ours !== null && theirs[1] === ours[1];
}
