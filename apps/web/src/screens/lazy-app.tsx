"use client";

import dynamic from "next/dynamic";

/**
 * The client app as its own chunk, requested only once the runtime has started: the
 * splash (in the HTML) paints without competing with the app's code for bandwidth, and
 * it covers the short wait. There is nothing to render on the server.
 */
export const LazyApp = dynamic(() => import("./app").then((module) => module.App), {
  ssr: false,
});
