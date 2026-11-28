import type { ErrorCode, QuickNotice } from "@tornika/protocol";
import { create } from "zustand";

type Of<T extends QuickNotice["type"]> = Extract<QuickNotice, { type: T }>;

interface QuickState {
  searching: Of<"quick.searching"> | null;
  offered: boolean;
  pending: boolean;
  matched: Of<"quick.matched"> | null;
  error: ErrorCode | null;
}

export const useQuickPlay = create<QuickState>()(() => ({
  searching: null,
  offered: false,
  pending: false,
  matched: null,
  error: null,
}));

export function resetQuickPlay(): void {
  useQuickPlay.setState(useQuickPlay.getInitialState());
}

export function receiveQuickNotice(notice: QuickNotice): void {
  switch (notice.type) {
    case "quick.searching":
      useQuickPlay.setState({ searching: notice, pending: false, error: null });
      break;
    case "quick.offer":
      useQuickPlay.setState({ offered: true });
      break;
    case "quick.matched":
      useQuickPlay.setState({
        searching: null,
        offered: false,
        pending: false,
        matched: notice,
        error: null,
      });
      break;
    case "quick.cancelled":
      resetQuickPlay();
      break;
    case "quick.error":
      useQuickPlay.setState({
        searching: null,
        offered: false,
        pending: false,
        error: notice.code,
      });
      break;
  }
}
