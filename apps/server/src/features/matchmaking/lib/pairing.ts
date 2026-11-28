import type { Mode } from "@tornika/engine";

/** True when these accounts may not oppose each other. */
export type Opponents = (first: string, second: string) => boolean;

function maySeat(seats: readonly string[], friends: Opponents): boolean {
  return seats.every((player, seat) =>
    seats.every((other, index) => seat % 2 === index % 2 || !friends(player, other)),
  );
}

function arrange(group: readonly string[], friends: Opponents): readonly string[] | null {
  if (maySeat(group, friends)) return group;
  const [first, second, third, fourth] = group;
  if (first === undefined || second === undefined || third === undefined || fourth === undefined)
    return null;
  // Keep the oldest player at seat zero and try the two other possible partners.
  const arrangements = [
    [first, third, second, fourth],
    [first, second, fourth, third],
  ];
  return arrangements.find((seats) => maySeat(seats, friends)) ?? null;
}

/** P21: the first compatible FIFO subset, in physical seat order (partners opposite). */
export function matchPlayers(
  oldestFirst: readonly string[],
  mode: Mode,
  friends: Opponents,
): readonly string[] | null {
  const size = mode === "1v1" ? 2 : 4;
  function search(start: number, group: readonly string[]): readonly string[] | null {
    if (group.length === size) return arrange(group, friends);
    const last = oldestFirst.length - (size - group.length);
    for (const [index, player] of oldestFirst.slice(start, last + 1).entries()) {
      const match = search(start + index + 1, [...group, player]);
      if (match !== null) return match;
    }
    return null;
  }
  if (oldestFirst.length < size) return null;
  return search(0, []);
}
