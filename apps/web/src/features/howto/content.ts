import type { Locale } from "@/lib/locale";

/**
 * The rules of Tornika as players read them, in the app (three screens) and on the
 * public `/how-to-play` page. Every section names the rule IDs of the specification
 * it summarises (`rules`), so the copy can be checked against the game rules.
 */

export type SectionId =
  | "goal"
  | "setup"
  | "turn"
  | "valet"
  | "ace"
  | "sleep"
  | "sameRank"
  | "spentAces"
  | "lastCard"
  | "winning"
  | "misplays"
  | "tableTalk"
  | "cardNames";

export type SectionIcon =
  | "trophy"
  | "cards"
  | "play"
  | "crown"
  | "alert"
  | "moon"
  | "refresh"
  | "eye"
  | "sparkle"
  | "cross"
  | "talk"
  | "book";

export interface RulesSection {
  id: SectionId;
  icon: SectionIcon;
  /** The game-rules IDs this section states. */
  rules: readonly string[];
  /** Example cards as engine card codes (`"7D"`), or `"back"` for a face-down card. */
  examples: readonly string[];
  text: Record<Locale, { title: string; body: string }>;
}

export const SECTIONS: readonly RulesSection[] = [
  {
    id: "goal",
    icon: "trophy",
    // R11.1 winning by emptying the hand (team win in 2v2); R12.1 one hand is a match.
    rules: ["R11.1", "R12.1"],
    examples: [],
    text: {
      en: {
        title: "The goal",
        body: "Be the first to get rid of your cards. In 2v2 you win together: if you or your partner empties a hand, your team wins.",
      },
      fr: {
        title: "Le but",
        body: "Sois le premier à te débarrasser de tes cartes. En 2c2 on gagne ensemble : si toi ou ton partenaire videz votre main, l’équipe gagne.",
      },
      ar: {
        title: "الهدف",
        body: "كن أول من يتخلّص من أوراقه. في 2 ضد 2 تفوزان معاً: إذا أنهى أحدكما أوراقه فاز الفريق.",
      },
    },
  },
  {
    id: "setup",
    icon: "cards",
    // R1.2 five cards each; R1.3 one card up starts the pile, the rest is the draw pile;
    // R1.4 play passes right (Terms: turn order, partners opposite).
    rules: ["R1.2", "R1.3", "R1.4"],
    examples: ["back", "back", "back", "back", "back"],
    text: {
      en: {
        title: "Setup",
        body: "52 cards, no Jokers. Everyone gets 5. One card is turned face up to start the pile; the rest is the draw pile. Play passes to the right. In 2v2, partners sit opposite each other.",
      },
      fr: {
        title: "Mise en place",
        body: "52 cartes, sans Joker. Chacun reçoit 5 cartes. Une carte est retournée pour lancer la pile ; le reste forme la pioche. On joue vers la droite. En 2c2, les partenaires sont face à face.",
      },
      ar: {
        title: "التحضير",
        body: "52 ورقة بلا جوكر. لكل لاعب 5 أوراق. تُقلب ورقة لتبدأ الكومة، والباقي كومة السحب. ينتقل الدور إلى اليمين. في 2 ضد 2 يجلس الشريكان متقابلين.",
      },
    },
  },
  {
    id: "turn",
    icon: "play",
    // R3.1 suit, rank or Valet; R3.2 7 and 9 are one rank; R2.2 draw even when able to play.
    rules: ["R2.1", "R2.2", "R3.1", "R3.2"],
    examples: ["2D", "5D", "5S", "JH"],
    text: {
      en: {
        title: "Your turn",
        body: "Play one card that matches the top card’s suit or rank, or any Valet. 7 and 9 count as the same rank. Or draw one card instead — even if you could play — then play any matching card or pass.",
      },
      fr: {
        title: "Ton tour",
        body: "Joue une carte de la même couleur ou du même rang que la carte du dessus, ou un Valet. Le 7 et le 9 comptent comme le même rang. Ou pioche une carte — même si tu pouvais jouer — puis joue une carte qui va ou passe.",
      },
      ar: {
        title: "دورك",
        body: "العب ورقة من شكل الورقة العليا أو رتبتها، أو أي فالي. الـ7 والـ9 رتبة واحدة. أو اسحب ورقة بدلاً من ذلك — حتى لو كان بإمكانك اللعب — ثم العب ورقة مناسبة أو مرّر.",
      },
    },
  },
  {
    id: "valet",
    icon: "crown",
    // R4.1 on any card, declare a suit; R4.3 cannot answer an attack.
    rules: ["R4.1", "R4.3"],
    examples: ["JD", "JC", "JS", "JH"],
    text: {
      en: {
        title: "Valet: change the suit",
        body: "A Valet can go on any card. Play it and choose the next suit. It cannot answer an Ace attack.",
      },
      fr: {
        title: "Valet : change la couleur",
        body: "Un Valet se pose sur n’importe quelle carte. Joue-le et choisis la couleur suivante. Il ne répond pas à une attaque d’As.",
      },
      ar: {
        title: "الفالي: غيّر الشكل",
        body: "يُلعب الفالي على أي ورقة، ثم تختار الشكل التالي. لا يردّ على هجوم الآس.",
      },
    },
  },
  {
    id: "ace",
    icon: "alert",
    // R5.1 attack the next player; R5.2 counter or draw 3; R5.3 a counter passes it on;
    // R5.4 penalties never add up.
    rules: ["R5.1", "R5.2", "R5.3", "R5.4"],
    examples: ["AS", "AH", "back", "back", "back"],
    text: {
      en: {
        title: "Ace: attack",
        body: "A live Ace attacks the next player. They counter with a live Ace, which passes the attack on, or draw 3 and lose their turn. Penalties never add up: whoever can’t counter draws exactly 3.",
      },
      fr: {
        title: "As : attaque",
        body: "Un As vivant attaque le joueur suivant. Il contre avec un As vivant, qui passe l’attaque, ou pioche 3 et perd son tour. Les pénalités ne s’additionnent jamais : celui qui ne peut pas contrer pioche 3.",
      },
      ar: {
        title: "الآس: هجوم",
        body: "الآس الحيّ يهاجم اللاعب التالي. يردّ بآس حيّ فينتقل الهجوم، أو يسحب 3 أوراق ويخسر دوره. العقوبات لا تتراكم: من لا يستطيع الرد يسحب 3 فقط.",
      },
    },
  },
  {
    id: "sleep",
    icon: "moon",
    // R7.1 the next player is skipped; R7.2 in 1v1 you play again; R7.3 in 2v2 the partner.
    rules: ["R7.1", "R7.2", "R7.3"],
    examples: ["7D", "9S"],
    text: {
      en: {
        title: "7 and 9: sleep",
        body: "The next player is skipped. In 1v1 you play again; in 2v2 your partner plays next.",
      },
      fr: {
        title: "7 et 9 : dodo",
        body: "Le joueur suivant passe son tour. En 1c1 tu rejoues ; en 2c2 ton partenaire joue juste après.",
      },
      ar: {
        title: "7 و 9: النوم",
        body: "يُتخطّى اللاعب التالي. في 1 ضد 1 تلعب مجدداً، وفي 2 ضد 2 يلعب شريكك بعدك.",
      },
    },
  },
  {
    id: "sameRank",
    icon: "refresh",
    // R6.1 a same-rank card may name the suit; R6.4 a 7 or 9 on a 7 or 9 frees the next
    // card; R6.3 no extra turn.
    rules: ["R6.1", "R6.4", "R6.3"],
    examples: ["8C", "8H"],
    text: {
      en: {
        title: "Same rank: pick the suit",
        body: "Play a card of the same rank as the top card and pick the suit the next player follows. A 7 or 9 on a 7 or 9 frees the next card instead: any card may follow.",
      },
      fr: {
        title: "Même rang : choisis la couleur",
        body: "Tu peux jouer une carte du même rang que celle du dessus et choisir la couleur à suivre. Un 7 ou un 9 posé sur un 7 ou un 9 libère la carte suivante : n’importe quelle carte peut suivre.",
      },
      ar: {
        title: "نفس الرقم: اختر النوع",
        body: "يمكنك لعب ورقة بنفس رقم الورقة الظاهرة، ثم تختار نوع الورق الذي يتبعه اللاعب التالي. أما 7 أو 9 فوق 7 أو 9 فتجعل الورقة التالية حرّة: يمكن لعب أي ورقة.",
      },
    },
  },
  {
    id: "spentAces",
    icon: "eye",
    // R9.1 recycling; R9.2 played Aces become spent; R8.1 a spent Ace sleeps, never
    // attacks; R5.5 cannot counter; R8.2 cannot win; R5.7 the app never shows them.
    rules: ["R9.1", "R9.2", "R8.1", "R8.2", "R5.5", "R5.7"],
    examples: ["AD", "AC"],
    text: {
      en: {
        title: "Spent Aces",
        body: "When the draw pile runs out, the pile is shuffled back in. Aces that were already played become spent: they put the next player to sleep, never attack, can’t counter and can’t win. The app never shows which Aces are spent — remember them.",
      },
      fr: {
        title: "As usés",
        body: "Quand la pioche est vide, la pile est remélangée. Les As déjà joués deviennent usés : ils endorment le joueur suivant, n’attaquent plus, ne contrent pas et ne gagnent pas. L’appli ne montre jamais lesquels — à toi de t’en souvenir.",
      },
      ar: {
        title: "الآسات المستعملة",
        body: "عندما تنفد كومة السحب تُخلط الكومة من جديد. الآسات التي لُعبت تصبح مستعملة: تُنيم اللاعب التالي، ولا تهاجم ولا تردّ ولا تُفوز. التطبيق لا يُظهر أيّها مستعمل — تذكّرها بنفسك.",
      },
    },
  },
  {
    id: "lastCard",
    icon: "sparkle",
    // R10.1 announce the last card; R10.2 the Last card button; R10.3 forgetting is a misplay.
    rules: ["R10.1", "R10.2", "R10.3"],
    examples: ["JS"],
    text: {
      en: {
        title: "Last card",
        body: "With one card left, tap Last card before you play it. Forget, and the card is lost and you draw 1.",
      },
      fr: {
        title: "Dernière carte",
        body: "Avec une seule carte, touche Dernière carte avant de la jouer. Si tu oublies, la carte est perdue et tu pioches 1.",
      },
      ar: {
        title: "آخر ورقة",
        body: "عندما تبقى لك ورقة واحدة، اضغط «آخر ورقة» قبل لعبها. إن نسيت تضيع الورقة وتسحب ورقة.",
      },
    },
  },
  {
    id: "winning",
    icon: "trophy",
    // R11.1 an announced non-sleep last card wins; R11.2 in 1v1 a sleep last card draws
    // and continues; R11.3 in 2v2 the partner must follow it.
    rules: ["R11.1", "R11.2", "R11.3"],
    examples: ["JC", "AS"],
    text: {
      en: {
        title: "Winning",
        body: "Play your announced last card to win. A 7, 9 or spent Ace as your last card doesn’t win at once: in 1v1 you draw 1 and play on; in 2v2 your partner must follow it with a legal card.",
      },
      fr: {
        title: "Gagner",
        body: "Joue ta dernière carte annoncée pour gagner. Un 7, un 9 ou un As usé en dernier ne gagne pas tout de suite : en 1c1 tu pioches 1 et continues ; en 2c2 ton partenaire doit suivre avec une carte valide.",
      },
      ar: {
        title: "الفوز",
        body: "العب آخر ورقة أعلنتها لتفوز. إذا كانت 7 أو 9 أو آساً مستعملاً فلا تفوز فوراً: في 1 ضد 1 تسحب ورقة وتكمل، وفي 2 ضد 2 يجب أن يتبعها شريكك بورقة صحيحة.",
      },
    },
  },
  {
    id: "misplays",
    icon: "cross",
    // R14.5 every misplay is allowed; R14.1 the card stays on top, draw 1; R14.2 the
    // requirement stays; R14.3 countering with a spent Ace costs 4.
    rules: ["R14.1", "R14.2", "R14.3", "R14.5"],
    examples: ["4C"],
    text: {
      en: {
        title: "Misplays",
        body: "The app lets you play any card, like a real table. A wrong card stays on top with no effect, you draw 1, and the next player still follows the last valid card. Countering with a spent Ace costs 4.",
      },
      fr: {
        title: "Fautes",
        body: "L’appli te laisse jouer n’importe quelle carte, comme à une vraie table. Une mauvaise carte reste sur la pile sans effet, tu pioches 1, et le suivant suit toujours la dernière carte valide. Contrer avec un As usé coûte 4.",
      },
      ar: {
        title: "الأخطاء",
        body: "يسمح لك التطبيق بلعب أي ورقة كما في طاولة حقيقية. الورقة الخاطئة تبقى في الأعلى بلا أثر، وتسحب ورقة، ويتبع اللاعب التالي آخر ورقة صحيحة. الرد بآس مستعمل يكلّفك 4 أوراق.",
      },
    },
  },
  {
    id: "tableTalk",
    icon: "talk",
    // R13.1 open table talk, no private team channels.
    rules: ["R13.1"],
    examples: [],
    text: {
      en: {
        title: "Table talk",
        body: "Everyone at the table hears everything. There are no private team channels.",
      },
      fr: {
        title: "Parler à table",
        body: "Tout le monde entend tout à la table. Pas de canal privé d’équipe.",
      },
      ar: {
        title: "الكلام على الطاولة",
        body: "الجميع على الطاولة يسمعون كل شيء، ولا توجد قنوات خاصة للفريق.",
      },
    },
  },
  {
    id: "cardNames",
    icon: "book",
    // Terms (card names); R4.1 the Jack is called Valet.
    rules: ["R4.1"],
    examples: ["AS", "JH", "QD", "KC"],
    text: {
      en: {
        title: "Card names",
        body: "As (Ace), Valet (Jack), Dame (Queen), Roi (King). Suits: Pique ♠, Cœur ♥, Carreau ♦, Trèfle ♣.",
      },
      fr: {
        title: "Noms des cartes",
        body: "As, Valet, Dame, Roi. Couleurs : Pique ♠, Cœur ♥, Carreau ♦, Trèfle ♣.",
      },
      ar: {
        title: "أسماء الأوراق",
        body: "آس، فالي، دام، روا. الأشكال: بيك ♠، كير ♥، كارو ♦، تريف ♣.",
      },
    },
  },
];

/** The three in-app rules screens: basics, special cards, winning and misplays. */
export const RULES_PAGES: readonly (readonly SectionId[])[] = [
  ["goal", "setup", "turn"],
  ["valet", "ace", "sleep", "sameRank"],
  ["spentAces", "lastCard", "winning", "misplays", "tableTalk", "cardNames"],
];

export function sectionsOf(ids: readonly SectionId[]): RulesSection[] {
  return ids.flatMap((id) => SECTIONS.filter((section) => section.id === id));
}
