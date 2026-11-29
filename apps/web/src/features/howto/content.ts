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
  | "pairs"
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
    // R3.1 suit, rank or Valet; R2.2 draw even when able to play; R2.3 pass only after drawing.
    rules: ["R2.1", "R2.2", "R2.3", "R3.1"],
    examples: ["2D", "5D", "5S", "JH"],
    text: {
      en: {
        title: "Your turn",
        body: "Play a card matching the top card’s suit or rank, or any Jack. You may also draw a card even if you have a playable one. Then play a valid card or pass. You can only pass after drawing.",
      },
      fr: {
        title: "Ton tour",
        body: "Joue une carte de la même couleur ou du même rang que la carte du dessus, ou un Valet. Ou pioche une carte — même si tu pouvais jouer — puis joue une carte qui va, ou passe. Tu ne peux passer qu’après avoir pioché.",
      },
      ar: {
        title: "دورك",
        body: "العب ورقة من نفس نوع الورقة الظاهرة أو قيمتها، أو أي ورقة ولد. يمكنك أيضًا سحب ورقة حتى لو كان لديك ما تلعبه؛ بعدها العب ورقة مناسبة أو مرّر دورك. لا يمكنك التمرير إلا بعد السحب.",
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
        title: "Jack: change the suit",
        body: "A Jack can go on any card. Play it and choose the next suit. It cannot answer an Ace attack.",
      },
      fr: {
        title: "Valet : change la couleur",
        body: "Un Valet se pose sur n’importe quelle carte. Joue-le et choisis la couleur suivante. Il ne répond pas à une attaque d’As.",
      },
      ar: {
        title: "الولد: غيّر النوع",
        body: "يُلعب الولد على أي ورقة، ثم تختار النوع التالي. لا يردّ على هجوم الآس.",
      },
    },
  },
  {
    id: "ace",
    icon: "alert",
    // R5.1 attack the next player; R5.2 counter or draw 3; R5.3 a counter passes it on;
    // R5.4 penalties never add up; R1.5 an opening Ace cannot be countered.
    rules: ["R5.1", "R5.2", "R5.3", "R5.4", "R1.5"],
    examples: ["AS", "AH", "back", "back", "back"],
    text: {
      en: {
        title: "Ace: attack",
        body: "An active Ace attacks the next player. They can counter with another active Ace to pass on the attack, or draw 3 cards and miss their turn. Penalties never add up: whoever can’t counter draws exactly 3. If the first card turned up is an Ace, the first player can’t counter: they draw 3 and lose the turn.",
      },
      fr: {
        title: "As : attaque",
        body: "Un As actif attaque le joueur suivant. Celui-ci peut contrer avec un autre As actif et transmettre l’attaque, ou piocher 3 cartes et passer son tour. Les pénalités ne s’additionnent jamais : celui qui ne peut pas contrer pioche 3. Si la première carte retournée est un As, le premier joueur ne peut pas contrer : il pioche 3 et perd son tour.",
      },
      ar: {
        title: "الآس: هجوم",
        body: "الآس الفعّال يهاجم اللاعب التالي. يمكنه الرد بآس فعّال آخر لينتقل الهجوم، أو سحب 3 أوراق وتفويت دوره. العقوبات لا تتراكم: من لا يستطيع الرد يسحب 3 فقط. إذا كانت أول ورقة مقلوبة آسًا، لا يستطيع اللاعب الأول الرد: يسحب 3 أوراق ويخسر دوره.",
      },
    },
  },
  {
    id: "sleep",
    icon: "moon",
    // R7.1 the next player is skipped; R7.2 in 1v1 you play again; R7.3 in 2v2 the partner;
    // R3.2 7 and 9 are different ranks.
    rules: ["R7.1", "R7.2", "R7.3", "R3.2"],
    examples: ["7D", "9S"],
    text: {
      en: {
        title: "7 and 9: skip a turn",
        body: "The next player is skipped. In 1v1 you play again; in 2v2 your partner plays next. 7 and 9 are different ranks: a 9 goes on a 7 only in the same suit.",
      },
      fr: {
        title: "7 et 9 : tour sauté",
        body: "Le joueur suivant passe son tour. En 1c1 tu rejoues ; en 2c2 ton partenaire joue juste après. Le 7 et le 9 sont des rangs différents : un 9 ne va sur un 7 que de la même couleur.",
      },
      ar: {
        title: "7 و9: تخطّي الدور",
        body: "يُتخطّى اللاعب التالي. في 1 ضد 1 تلعب مجدداً، وفي 2 ضد 2 يلعب شريكك بعدك. الـ7 والـ9 ورقتان مختلفتان: لا يمكنك لعب 9 فوق 7 إلا إذا كانتا من النوع نفسه.",
      },
    },
  },
  {
    id: "sameRank",
    icon: "refresh",
    // R6.1 a same-rank normal card may name the suit or keep it; R6.3 never for pairs
    // (7-7, 9-9, A-A); R6.4 no extra turn.
    rules: ["R6.1", "R6.3", "R6.4"],
    examples: ["8C", "8H"],
    text: {
      en: {
        title: "Same rank: pick the suit",
        body: "Play a card of the same rank as the top card (8 on 8, Queen on Queen…) and pick the suit to follow, or keep the current one.",
      },
      fr: {
        title: "Même rang : choisis la couleur",
        body: "Joue une carte du même rang que celle du dessus (8 sur 8, Dame sur Dame…) et choisis la couleur à suivre, ou garde la couleur actuelle.",
      },
      ar: {
        title: "نفس الرقم: اختر النوع",
        body: "العب ورقة بنفس رقم الورقة الظاهرة (8 على 8، الملكة على الملكة…) واختر النوع الذي يُتبع، أو أبقِ النوع الحالي.",
      },
    },
  },
  {
    id: "pairs",
    icon: "sparkle",
    // R15.1 a 7 on a 7, a 9 on a 9 or an Ace on an Ace is a pair; R15.2 the next card is
    // free and keeps its effect; R15.4 a free card never pairs with the card under it;
    // R15.5 after a draw and pass the freedom moves on.
    rules: ["R15.1", "R15.2", "R15.4", "R15.5"],
    examples: ["7H", "7D"],
    text: {
      en: {
        title: "Pairs: any card next",
        body: "A 7 on a 7, a 9 on a 9 or an Ace on an Ace is a pair. The next card is free: any suit, any rank, and it keeps its own effect. Whoever plays next gets it; if they draw and pass, it moves to the next player. A free card never makes a pair with the card under it.",
      },
      fr: {
        title: "Paires : carte au choix",
        body: "Un 7 sur un 7, un 9 sur un 9 ou un As sur un As forme une paire. La carte suivante est libre : n’importe quelle couleur, n’importe quel rang, avec son propre effet. Elle revient à celui qui joue ensuite ; s’il pioche et passe, elle passe au suivant. Une carte libre ne forme jamais de paire avec la carte en dessous.",
      },
      ar: {
        title: "الورقتان المتطابقتان: حرية الاختيار",
        body: "7 على 7، أو 9 على 9، أو آس على آس تُكوّن زوجاً. الورقة التالية حرّة: أي شكل وأي رقم، ولها أثرها الخاص. يلعبها من يأتي دوره بعد ذلك، وإذا سحب ومرّر تنتقل إلى اللاعب التالي. الورقة الحرّة لا تُكوّن زوجاً مع الورقة التي تحتها.",
      },
    },
  },
  {
    id: "spentAces",
    icon: "eye",
    // R9.1 recycling at once; R9.2 played Aces become spent; R8.1 a spent Ace sleeps, never
    // attacks; R5.5 cannot counter; R8.2 cannot win; R5.7 the app never shows them.
    rules: ["R9.1", "R9.2", "R8.1", "R8.2", "R5.5", "R5.7"],
    examples: ["AD", "AC"],
    text: {
      en: {
        title: "Spent Aces",
        body: "The moment the last card of the draw pile is taken, the pile (except its top card) is shuffled into a new draw pile. Aces that were already played become spent: they put the next player to sleep, never attack, can’t counter and can’t win. The app never shows which Aces are spent — remember them.",
      },
      fr: {
        title: "As usés",
        body: "Dès que la dernière carte de la pioche est prise, la pile (sauf sa carte du dessus) est remélangée en nouvelle pioche. Les As déjà joués deviennent usés : ils endorment le joueur suivant, n’attaquent plus, ne contrent pas et ne gagnent pas. L’appli ne montre jamais lesquels — à toi de t’en souvenir.",
      },
      ar: {
        title: "الآسات المستعملة",
        body: "بمجرد سحب آخر ورقة من كومة السحب، تُخلط الكومة (ما عدا ورقتها العليا) لتصبح كومة سحب جديدة. الآسات التي لُعبت تصبح مستعملة: تُنيم اللاعب التالي، ولا تهاجم ولا تردّ ولا تُفوز. التطبيق لا يُظهر أيّها مستعمل — تذكّرها بنفسك.",
      },
    },
  },
  {
    id: "lastCard",
    icon: "sparkle",
    // R10.1 announce the last card at any moment; R10.2 the Last card button; R10.3
    // playing it unannounced is a misplay.
    rules: ["R10.1", "R10.2", "R10.3"],
    examples: ["JS"],
    text: {
      en: {
        title: "Last card",
        body: "When you hold one card, tap Last card — any time, even on another player’s turn. If you play your final card without announcing it, the card is lost and you draw 1.",
      },
      fr: {
        title: "Dernière carte",
        body: "Quand il te reste une seule carte, touche Dernière carte — à tout moment, même pendant le tour d’un autre. Si tu joues ta dernière carte sans l’annoncer, elle est perdue et tu pioches 1.",
      },
      ar: {
        title: "آخر ورقة",
        body: "عندما تبقى في يدك ورقة واحدة، اضغط «آخر ورقة» لإعلانها، حتى لو كان الدور لغيرك. إذا لعبتها دون إعلان، تفقدها وتسحب ورقة بدلًا منها.",
      },
    },
  },
  {
    id: "winning",
    icon: "trophy",
    // R11.1 an announced non-sleep last card wins, with no suit picker; R11.2 in 1v1 a sleep last card draws
    // and continues; R11.3 in 2v2 the partner must follow it.
    rules: ["R11.1", "R11.2", "R11.3"],
    examples: ["JC", "AS"],
    text: {
      en: {
        title: "Winning",
        body: "Play your announced last card to win; a winning Jack picks no suit. A 7, 9 or spent Ace as your last card doesn’t win at once: in 1v1 you draw 1 and play on; in 2v2 your partner must follow it with a legal card.",
      },
      fr: {
        title: "Gagner",
        body: "Joue ta dernière carte annoncée pour gagner ; un Valet gagnant ne choisit pas de couleur. Un 7, un 9 ou un As usé en dernier ne gagne pas tout de suite : en 1c1 tu pioches 1 et continues ; en 2c2 ton partenaire doit suivre avec une carte valide.",
      },
      ar: {
        title: "الفوز",
        body: "العب آخر ورقة أعلنتها لتفوز، وإذا كانت ورقة الفوز ولدًا فلا حاجة لاختيار نوع جديد. إذا كانت 7 أو 9 أو آسًا مستعملاً فلا تفوز فوراً: في 1 ضد 1 تسحب ورقة وتكمل، وفي 2 ضد 2 يجب أن يتبعها شريكك بورقة صحيحة.",
      },
    },
  },
  {
    id: "misplays",
    icon: "cross",
    // R14.5 every misplay is allowed; R14.1 the card stays on top, draw 1; R14.2 the
    // requirement stays; R14.3 under attack any card but a live Ace costs 4.
    rules: ["R14.1", "R14.2", "R14.3", "R14.5"],
    examples: ["4C"],
    text: {
      en: {
        title: "Misplays",
        body: "The app lets you play any card, like a real table. A wrong card stays on top with no effect, you draw 1, and the next player still follows the last valid card. During an Ace attack, playing anything other than an active Ace makes you draw 4 cards and miss your turn.",
      },
      fr: {
        title: "Fautes",
        body: "L’appli te laisse jouer n’importe quelle carte, comme à une vraie table. Une mauvaise carte reste sur la pile sans effet, tu pioches 1, et le suivant suit toujours la dernière carte valide. Pendant une attaque d’As, jouer autre chose qu’un As actif te fait piocher 4 cartes et passer ton tour.",
      },
      ar: {
        title: "الأخطاء",
        body: "يسمح لك التطبيق بلعب أي ورقة كما في طاولة حقيقية. إذا لعبت ورقة غير صالحة، تبقى على الكومة بلا تأثير وتسحب ورقة عقوبة. يلتزم اللاعب التالي بآخر ورقة صالحة. وأثناء هجوم الآس، لعب أي ورقة غير آس فعّال يكلّفك سحب 4 أوراق وتفويت دورك.",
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
        body: "Ace, Jack, Queen, King. Suits: Spades ♠, Hearts ♥, Diamonds ♦, Clubs ♣.",
      },
      fr: {
        title: "Noms des cartes",
        body: "As, Valet, Dame, Roi. Couleurs : Pique ♠, Cœur ♥, Carreau ♦, Trèfle ♣.",
      },
      ar: {
        title: "أسماء الأوراق",
        body: "آس، ولد، ملكة، ملك. الأشكال: بستوني ♠، قلب ♥، ألماس ♦، زهرة ♣.",
      },
    },
  },
];

/** The three in-app rules screens: basics, special cards, winning and misplays. */
export const RULES_PAGES: readonly (readonly SectionId[])[] = [
  ["goal", "setup", "turn"],
  ["valet", "ace", "sleep", "sameRank", "pairs"],
  ["spentAces", "lastCard", "winning", "misplays", "tableTalk", "cardNames"],
];

export function sectionsOf(ids: readonly SectionId[]): RulesSection[] {
  return ids.flatMap((id) => SECTIONS.filter((section) => section.id === id));
}
