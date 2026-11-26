import { useNavigator } from "./navigator";

/**
 * Android's back gesture closes the top sheet instead of leaving the app. Each open sheet
 * adds one history entry with the same URL (so the address never changes); back pops it
 * and closes the sheet. A sheet closed by a tap removes its entry again. Other platforms
 * get no history entries at all. Returns the unbind function.
 */
export function bindAndroidBack(win: Window = window): () => void {
  if (!/Android/i.test(win.navigator.userAgent)) return () => undefined;

  /** History entries this module pushed and still owns. */
  let owned = 0;
  /** Pops caused by our own `history.go`, to ignore. */
  let ignoredPops = 0;
  /** True while a back press is closing a sheet, so its entry is not removed twice. */
  let closingByBack = false;

  const unsubscribe = useNavigator.subscribe((state, previous) => {
    const opened = state.sheets.length - previous.sheets.length;
    if (opened > 0) {
      for (let i = 0; i < opened; i++) win.history.pushState({ sheet: true }, "");
      owned += opened;
    } else if (opened < 0 && !closingByBack) {
      const drop = Math.min(-opened, owned);
      if (drop > 0) {
        owned -= drop;
        ignoredPops += 1;
        win.history.go(-drop);
      }
    }
  });

  const onPopState = () => {
    if (ignoredPops > 0) {
      ignoredPops -= 1;
      return;
    }
    if (owned === 0 || useNavigator.getState().sheets.length === 0) return;
    owned -= 1;
    closingByBack = true;
    useNavigator.getState().closeSheet();
    closingByBack = false;
  };
  win.addEventListener("popstate", onPopState);

  return () => {
    unsubscribe();
    win.removeEventListener("popstate", onPopState);
  };
}
