import { PRODUCT_NAME } from "@/lib/config";

/**
 * Where the table's sound effects come from (`public/sfx/`, source list in
 * `design/sfx/CREDITS.txt`). Shown on About as written by their authors, not translated.
 */
export const SOUND_CREDITS: readonly { source: string; licence: string }[] = [
  { source: "Kenney “Casino Audio” (kenney.nl)", licence: "CC0 1.0" },
  { source: "“uisfx” pack “soft”", licence: "MIT" },
  { source: "“Win Jingle”, OpenGameArt", licence: "CC0 1.0" },
  { source: "“coin-spill-105867”, Pixabay", licence: "Pixabay Content Licence" },
  {
    source: "Artlist, Ocular Sounds, Nitrozme, Phil Michalski",
    licence: "“100+ Sound FX” collection",
  },
  { source: `Made for ${PRODUCT_NAME}`, licence: "—" },
];
