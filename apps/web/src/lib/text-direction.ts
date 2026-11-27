/** Arabic letters (the basic block), which make a short text read right to left. */
const ARABIC = /[؀-ۿ]/;

/**
 * The direction of a short typed text such as a username: right to left when it holds an
 * Arabic letter. Fields with an end icon set it on their wrapper, so the icon and the
 * padding follow the text, not the page.
 */
export function textDirection(text: string): "rtl" | "ltr" {
  return ARABIC.test(text) ? "rtl" : "ltr";
}
