import { card } from "@tornika/engine";
import {
  BookOpen,
  Crown,
  Eye,
  Layers,
  Mic,
  Moon,
  Play,
  RefreshCw,
  Sparkle,
  TriangleAlert,
  Trophy,
  X,
} from "lucide-react";
import { Panel } from "@/components/panel";
import { Card } from "@/features/table/components/card";
import { cardFace } from "@/features/table/deck";
import type { Locale } from "@/lib/locale";
import type { RulesSection as Section, SectionIcon } from "../content";

const ICONS: Record<SectionIcon, typeof Trophy> = {
  trophy: Trophy,
  cards: Layers,
  play: Play,
  crown: Crown,
  alert: TriangleAlert,
  moon: Moon,
  refresh: RefreshCw,
  eye: Eye,
  sparkle: Sparkle,
  cross: X,
  talk: Mic,
  book: BookOpen,
};

/** One rules section: icon and title, the text, and its example cards (decorative). */
export function RulesSection({ section, locale }: { section: Section; locale: Locale }) {
  const Icon = ICONS[section.icon];
  const { title, body } = section.text[locale];
  return (
    <Panel className="flex flex-col gap-2.5 p-4">
      <h2 className="flex items-center gap-2.5 font-display text-title leading-tight font-bold">
        <Icon aria-hidden className="size-5.5 shrink-0 text-copper-text" />
        {title}
      </h2>
      <p className="text-body leading-relaxed text-ink-2">{body}</p>
      {section.examples.length > 0 && (
        <div aria-hidden dir="ltr" className="flex flex-wrap gap-1.5">
          {section.examples.map((code, index) =>
            code === "back" ? (
              <Card key={index} back="classic" size="example" />
            ) : (
              <Card key={index} {...faceOf(code)} label="" size="example" />
            ),
          )}
        </div>
      )}
    </Panel>
  );
}

function faceOf(code: string) {
  const { rank, suit } = cardFace(card(code));
  return { rank, suit };
}
