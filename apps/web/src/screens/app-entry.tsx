import { LazyApp } from "./lazy-app";
import { Splash } from "./splash";

/** What both entry routes render: the inline splash, then the client app. */
export function AppEntry() {
  return (
    <>
      <Splash />
      <LazyApp />
    </>
  );
}
