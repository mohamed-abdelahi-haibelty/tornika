import { createCn } from "cn/config";

/**
 * Class merging that knows the design's own type scale, so `text-caption` (a size) and
 * `text-ink` (a colour) never cancel each other out.
 */
export const cn = createCn({
  extend: {
    classGroups: {
      "font-size": [{ text: ["caption", "small", "body", "body-lg", "title", "h2", "h1", "hero"] }],
    },
  },
});
