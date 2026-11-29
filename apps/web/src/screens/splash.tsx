import { Backdrop } from "@/components/backdrop";
import { CreditLink } from "@/components/credit-link";
import { Wordmark } from "@/components/wordmark";
import ar from "@/i18n/ar.json";
import en from "@/i18n/en.json";
import fr from "@/i18n/fr.json";

/**
 * Critical CSS, inline so the splash paints with the HTML: it shows only the tagline of
 * `<html lang>` (set before paint by the boot script) and fades out when the app marks
 * `<html data-ready>`, never on a timer, and leaves layout (`data-splash="gone"`) once
 * faded, so no browser can hit-test it. The cards paint first; the wordmark and tagline
 * fade in a moment later in space reserved for them, so their web fonts download after
 * the first paint instead of competing with it (browsers that cannot animate `display`
 * show them at once).
 */
const SPLASH_CSS = `
#splash{position:fixed;inset:0;z-index:60;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;transition:opacity .25s var(--ease-out),visibility 0s linear .25s}
html[data-ready] #splash{opacity:0;visibility:hidden;pointer-events:none}
html[data-splash=gone] #splash{display:none}
#splash .cards{position:relative;width:170px;height:150px}
#splash .cards img{position:absolute;width:84px;height:122px;border-radius:var(--radius-sm);box-shadow:var(--shadow-card)}
#splash .words{height:88px}
#splash .reveal{display:flex;flex-direction:column;align-items:center;gap:18px;animation:splash-reveal .3s var(--ease-out) .15s both}
@keyframes splash-reveal{from{display:none;opacity:0}to{opacity:1}}
#splash .tagline{display:none;font-size:15px;color:var(--color-muted)}
html[lang=ar] #splash .tagline[lang=ar],html[lang=fr] #splash .tagline[lang=fr],html[lang=en] #splash .tagline[lang=en]{display:block}
#splash .credit{position:absolute;inset-inline:16px;bottom:max(env(safe-area-inset-bottom),28px);display:none}
html[lang=ar] #splash .credit[lang=ar],html[lang=fr] #splash .credit[lang=fr],html[lang=en] #splash .credit[lang=en]{display:block}
@media (prefers-reduced-motion:reduce){#splash{transition:none}#splash .reveal{animation-duration:0s}}
`;

/** The three splash cards: a back, the Ace of spades and the Jack of hearts, fanned. */
const CARDS = [
  { src: "/cards/card_back.webp", left: 18, top: 14, turn: -14 },
  { src: "/cards/A_spades.webp", left: 46, top: 4, turn: -2 },
  { src: "/cards/J_hearts.webp", left: 76, top: 14, turn: 12 },
] as const;

/** First paint: the logo on the table background, in the HTML itself, before any script. */
export function Splash() {
  return (
    <div id="splash" aria-hidden className="isolate">
      <style dangerouslySetInnerHTML={{ __html: SPLASH_CSS }} />
      <Backdrop />
      <div className="cards" dir="ltr">
        {CARDS.map(({ src, left, top, turn }) => (
          <img
            key={src}
            src={src}
            alt=""
            width={84}
            height={122}
            fetchPriority="high"
            style={{ left, top, transform: `rotate(${String(turn)}deg)` }}
          />
        ))}
      </div>
      <div className="words">
        <div className="reveal">
          <Wordmark className="text-hero" />
          {[ar, fr, en].map((messages, index) => {
            const lang = (["ar", "fr", "en"] as const)[index];
            return (
              <p key={lang} lang={lang} className="tagline">
                {messages.app.tagline}
              </p>
            );
          })}
          {/* The splash is a hidden layer once the app shows: its link takes no focus. */}
          {[ar, fr, en].map((messages, index) => {
            const lang = (["ar", "fr", "en"] as const)[index];
            return (
              <div key={lang} lang={lang} className="credit">
                <CreditLink label={messages.about.by} tabIndex={-1} />
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
