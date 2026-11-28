/**
 * The leaderboards on screen (P34): one board at a time, as the server ranks it. Global
 * boards may be up to a minute old (the server caches them); the caller's row is fresh.
 */
import { type Leaderboard, type LeaderboardQuery, leaderboardSchema } from "@tornika/protocol";
import { create } from "zustand";

interface LeaderboardState {
  query: LeaderboardQuery;
  board: Leaderboard | null;
  loading: boolean;
}

export const useLeaderboard = create<LeaderboardState>()(() => ({
  query: { board: "weekly", scope: "global" },
  board: null,
  loading: false,
}));

/** Shows `query`'s board, fetching it; offline keeps what is shown. */
export async function showBoard(query: LeaderboardQuery): Promise<void> {
  useLeaderboard.setState({ query, loading: true });
  try {
    const response = await fetch(`/api/leaderboards?board=${query.board}&scope=${query.scope}`, {
      cache: "no-store",
    });
    const parsed = leaderboardSchema.safeParse(await response.json());
    const current = useLeaderboard.getState().query;
    // A later choice wins over a slower earlier answer.
    if (current.board !== query.board || current.scope !== query.scope) return;
    useLeaderboard.setState({ board: parsed.success ? parsed.data : null, loading: false });
  } catch {
    useLeaderboard.setState({ loading: false });
  }
}
