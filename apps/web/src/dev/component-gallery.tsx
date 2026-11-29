"use client";

import {
  Check,
  Lock,
  Moon,
  Play,
  Settings,
  Trash2,
  Gift,
  WifiOff,
  Layers,
  ChevronRight,
  TriangleAlert,
} from "lucide-react";
import { Direction } from "radix-ui";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { toast } from "sonner";
import { Backdrop } from "@/components/backdrop";
import { CoinAmount } from "@/components/coin-amount";
import { ListGroup, ListRow } from "@/components/list-row";
import { Panel } from "@/components/panel";
import { Alert } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogIcon,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Slider } from "@/components/ui/slider";
import { Toaster } from "@/components/ui/sonner";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Toggle } from "@/components/ui/toggle";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { WalletChip } from "@/components/wallet-chip";
import { Card } from "@/features/table/components/card";
import { ChatBubble } from "@/features/table/components/chat-bubble";
import { Hand } from "@/features/table/components/hand";
import { MicChip } from "@/features/table/components/mic-chip";
import { Pile } from "@/features/table/components/pile";
import { Pot } from "@/features/table/components/pot";
import { SeatAvatar } from "@/features/table/components/seat-avatar";
import { SuitBadge } from "@/features/table/components/suit-badge";
import { TableContainer } from "@/features/table/components/table-container";
import { CARD_BACKS, RANKS, SUITS, type Rank, type Suit } from "@/features/table/deck";
import { CHARACTERS, EXPRESSIONS, avatarSrc } from "@/lib/characters";
import { applyLocale, directionOf, isLocale, LOCALES, type Locale } from "@/lib/locale";
import tokens from "@/styles/tokens.json";
import { cardLabel, galleryText, suitName, type GalleryText } from "./gallery-labels";

type Overlay = "sheet" | "dialog" | "alert" | "toast" | null;

const noSubscription = () => () => undefined;

/** Reads `?lang=` and `?open=` after hydration (a static export has no request time). */
function useGalleryParams(): { locale: Locale; open: Overlay; ready: boolean } {
  const search = useSyncExternalStore(
    noSubscription,
    () => window.location.search,
    () => null,
  );
  const params = new URLSearchParams(search ?? "");
  const lang = params.get("lang");
  const locale = isLocale(lang) ? lang : "ar";
  const openParam = params.get("open");
  const open =
    openParam === "sheet" ||
    openParam === "dialog" ||
    openParam === "alert" ||
    openParam === "toast"
      ? openParam
      : null;
  useEffect(() => {
    applyLocale(locale);
  }, [locale]);
  return { locale, open, ready: search !== null };
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 border-t border-line pt-5">
      <h2 className="font-display text-h2 leading-tight">{title}</h2>
      {children}
    </section>
  );
}

function Row({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`flex flex-wrap items-center gap-3 ${className}`}>{children}</div>;
}

function Caption({ children }: { children: ReactNode }) {
  return <span className="text-small text-muted">{children}</span>;
}

const HAND_FAN: readonly [Rank, Suit][] = [
  ["9", "clubs"],
  ["5", "spades"],
  ["J", "hearts"],
  ["2", "diamonds"],
  ["K", "clubs"],
];

const HAND_STRIP: readonly [Rank, Suit][] = [
  ["2", "clubs"],
  ["3", "diamonds"],
  ["4", "hearts"],
  ["6", "spades"],
  ["7", "clubs"],
  ["8", "hearts"],
  ["9", "diamonds"],
  ["10", "spades"],
  ["J", "clubs"],
  ["Q", "hearts"],
  ["K", "diamonds"],
  ["3", "spades"],
  ["6", "hearts"],
  ["10", "clubs"],
];

function ChromeSections({ t, locale }: { t: GalleryText; locale: Locale }) {
  const [segment, setSegment] = useState("friendly");
  const [sounds, setSounds] = useState(true);
  return (
    <>
      <Section title={t.colours}>
        <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-6">
          {Object.entries(tokens.color).map(([name, { value }]) => (
            <div key={name} className="flex flex-col gap-1">
              <i
                className="block h-10 rounded-md ring-1 ring-line ring-inset"
                style={{ background: `var(--color-${name})` }}
              />
              <b className="text-small">{name}</b>
              <span className="num text-caption text-muted">{value}</span>
            </div>
          ))}
        </div>
      </Section>

      <Section title={t.type}>
        <p className="font-display text-hero leading-none">{t.typeDisplay}</p>
        <p className="font-display text-h1 leading-tight">{t.typeDisplay}</p>
        <p className="text-body">
          {t.typeBody} <span className="num">12,450 · 3/8 · 0:18</span>
        </p>
        <p className="text-small text-muted">{t.intro}</p>
      </Section>

      <Section title={t.buttons}>
        <div className="flex flex-col gap-2.5">
          <Button>{t.create}</Button>
          <Button variant="danger">{t.deleteAccount}</Button>
          <Button variant="secondary">{t.cancel}</Button>
          <Button variant="ghost">{t.notNow}</Button>
          <Button disabled>{t.create}</Button>
          <Button loading>{t.loading}</Button>
        </div>
        <Row>
          <Button size="bar">
            <Play aria-hidden />
            {t.play}
          </Button>
          <Button size="bar" variant="danger">
            <Layers aria-hidden />
            {t.draw3}
          </Button>
          <Button size="bar" variant="secondary">
            <ChevronRight aria-hidden className="rtl:-scale-x-100" />
            {t.pass}
          </Button>
          <Button size="bar" disabled>
            {t.play}
          </Button>
          <Button size="icon" variant="ghost" aria-label={t.settings}>
            <Settings aria-hidden />
          </Button>
        </Row>
      </Section>

      <Section title={t.pills}>
        <Row>
          <Toggle defaultPressed>2v2</Toggle>
          <Toggle>
            <CoinAmount value={1000} locale={locale} />
          </Toggle>
          <Toggle disabled>
            <Lock aria-hidden />
            <span className="sr-only">{t.locked}</span>
            <CoinAmount value={50000} locale={locale} />
          </Toggle>
        </Row>
        <Row>
          <Badge variant="copper">{t.lastCard}</Badge>
          <Badge variant="red">{t.misplay}</Badge>
          <Badge variant="dark">{t.away}</Badge>
          <Badge variant="green">{t.ready}</Badge>
          <span dir="ltr" className="inline-flex items-center gap-1.25">
            <Badge variant="chip">
              {t.level} <span className="num">48</span>
            </Badge>
            <Badge variant="chip" title={t.wins}>
              <span className="text-copper">✦</span>
              <CoinAmount value={1620} locale={locale} />
            </Badge>
          </span>
        </Row>
      </Section>

      <Section title={t.segmented}>
        <ToggleGroup
          type="single"
          value={segment}
          onValueChange={(value) => {
            if (value !== "") setSegment(value);
          }}
        >
          <ToggleGroupItem value="friendly">{t.friendly}</ToggleGroupItem>
          <ToggleGroupItem value="staked">{t.staked}</ToggleGroupItem>
        </ToggleGroup>
        <Tabs defaultValue="table">
          <TabsList>
            <TabsTrigger value="table">{t.tableTab}</TabsTrigger>
            <TabsTrigger value="spectators">{t.spectators}</TabsTrigger>
          </TabsList>
          <TabsContent value="table" className="pt-2 text-body text-ink-2">
            {t.tableTabBody}
          </TabsContent>
          <TabsContent value="spectators" className="pt-2 text-body text-ink-2">
            {t.spectatorsBody}
          </TabsContent>
        </Tabs>
      </Section>

      <Section title={t.fields}>
        <label className="flex flex-col gap-1.5">
          <span className="text-small text-muted">{t.name}</span>
          <Input placeholder={t.namePlaceholder} />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-small text-muted">{t.valid}</span>
          <Input status="valid" defaultValue="Yuki" />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-small text-red-text">{t.error}</span>
          <Input status="error" defaultValue="Y" />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-small text-muted">{t.name}</span>
          <Input disabled defaultValue="Yuki" />
        </label>
      </Section>

      <Section title={t.controls}>
        <label className="flex items-center justify-between gap-3 text-body">
          {t.sounds}
          <Switch checked={sounds} onCheckedChange={setSounds} />
        </label>
        <div className="flex flex-col gap-1">
          <span className="text-small text-muted">{t.volume}</span>
          <Slider defaultValue={[70]} aria-label={t.volume} />
        </div>
        <div className="flex flex-col gap-2">
          <span className="text-small text-muted">{t.xp}</span>
          <Progress value={62} aria-label={t.xp} />
          <span className="text-small text-muted">{t.mission}</span>
          <Progress value={100} aria-label={t.mission} />
        </div>
      </Section>

      <Section title={t.surfaces}>
        <Panel>
          <p className="text-body text-ink-2">{t.panel}</p>
        </Panel>
        <Panel highlighted>
          <p className="text-body text-ink-2">{t.panelHighlighted}</p>
        </Panel>
        <ListGroup>
          <ListRow
            icon={<Settings aria-hidden />}
            title={t.settings}
            subtitle={t.settingsHint}
            chevron
          />
          <ListRow
            icon={<Gift aria-hidden />}
            title={t.history}
            trailing={
              <span className="text-sage">
                +<CoinAmount value={500} locale={locale} />
              </span>
            }
          />
          <ListRow icon={<Trash2 aria-hidden />} title={t.deleteAccount} destructive />
        </ListGroup>
        <Row>
          <WalletChip balance={12450} locale={locale} label={t.wallet} />
        </Row>
        <Alert>
          <WifiOff aria-hidden />
          {t.noConnection}
        </Alert>
      </Section>
    </>
  );
}

function OverlaySection({ t, open }: { t: GalleryText; open: Overlay }) {
  useEffect(() => {
    if (open === "toast") toast(t.toast, { icon: <Moon aria-hidden />, duration: Infinity });
  }, [open, t.toast]);
  return (
    <Section title={t.overlays}>
      <div className="flex flex-col gap-2.5">
        <Sheet defaultOpen={open === "sheet"}>
          <SheetTrigger asChild>
            <Button variant="secondary">{t.openSheet}</Button>
          </SheetTrigger>
          <SheetContent>
            <SheetTitle>{t.sheetTitle}</SheetTitle>
            <SheetDescription>{t.sheetBody}</SheetDescription>
            <Button>{t.create}</Button>
          </SheetContent>
        </Sheet>
        <Dialog defaultOpen={open === "dialog"}>
          <DialogTrigger asChild>
            <Button variant="secondary">{t.openDialog}</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogIcon tone="gold">
              <Check />
            </DialogIcon>
            <DialogTitle>{t.dialogTitle}</DialogTitle>
            <DialogDescription>{t.dialogBody}</DialogDescription>
            <DialogFooter>
              <DialogClose asChild>
                <Button>{t.play}</Button>
              </DialogClose>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        <AlertDialog defaultOpen={open === "alert"}>
          <AlertDialogTrigger asChild>
            <Button variant="secondary">{t.openAlert}</Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <DialogIcon tone="red">
              <TriangleAlert />
            </DialogIcon>
            <AlertDialogTitle>{t.alertTitle}</AlertDialogTitle>
            <AlertDialogDescription>{t.alertBody}</AlertDialogDescription>
            <DialogFooter>
              <AlertDialogAction asChild>
                <Button variant="danger">{t.leave}</Button>
              </AlertDialogAction>
              <AlertDialogCancel asChild>
                <Button variant="secondary">{t.stay}</Button>
              </AlertDialogCancel>
            </DialogFooter>
          </AlertDialogContent>
        </AlertDialog>
        <Button
          variant="secondary"
          onClick={() => {
            toast(t.toast, { icon: <Moon aria-hidden /> });
          }}
        >
          {t.showToast}
        </Button>
      </div>
    </Section>
  );
}

function AvatarSection({ t }: { t: GalleryText }) {
  const states = [
    { caption: t.teamA, props: { team: "a", character: "seira", mic: "on" } },
    { caption: t.teamB, props: { team: "b", character: "mika" } },
    { caption: t.neutral, props: { team: "neutral", character: "kai" } },
    { caption: t.turn, props: { team: "b", character: "mika", turn: true } },
    {
      caption: t.speaking,
      props: { team: "b", character: "riku", expression: "talking", speaking: true },
    },
    {
      caption: t.attacked,
      props: { team: "a", character: "yuki", expression: "surprised", attacked: true },
    },
    {
      caption: t.asleep,
      props: { team: "b", character: "mika", expression: "annoyed", asleep: true },
    },
    { caption: t.bot, props: { team: "b", character: "riku", presence: "away" } },
    { caption: t.offline, props: { team: "a", character: "nara", presence: "offline" } },
    { caption: t.micOff, props: { team: "a", character: "theo", mic: "off" } },
    { caption: t.silent, props: { team: "a", character: "yuki", silent: true } },
    { caption: t.lastCard, props: { team: "a", character: "zuri", lastCard: t.lastCard } },
  ] as const;
  const labels = {
    micOn: t.micOn,
    micOff: t.micOff,
    silent: t.silent,
    away: t.bot,
    offline: t.offline,
    asleep: t.asleep,
  };
  return (
    <Section title={t.avatars}>
      <div className="grid grid-cols-3 gap-x-3 gap-y-6">
        {states.map(({ caption, props }) => (
          <div key={caption} className="flex flex-col items-center gap-2 text-center">
            <SeatAvatar
              {...props}
              name={CHARACTERS.find((c) => c.key === props.character)?.name ?? props.character}
              labels={labels}
            />
            <span className="mt-2">
              <Caption>{caption}</Caption>
            </span>
          </div>
        ))}
      </div>
      <h3 className="mt-3 text-title font-semibold">{t.characters}</h3>
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        {CHARACTERS.map(({ key, name }) => (
          <Panel key={key} className="flex items-center gap-3">
            <SeatAvatar character={key} name={name} size="small" />
            <div className="flex min-w-0 flex-col gap-1.5">
              <span className="text-title font-semibold">
                <bdi>{name}</bdi>
              </span>
              <div className="flex gap-1">
                {EXPRESSIONS.map((expression) => (
                  <img
                    key={expression}
                    src={avatarSrc(key, expression)}
                    alt=""
                    width={256}
                    height={256}
                    className="size-7 rounded-full bg-surface"
                  />
                ))}
              </div>
            </div>
          </Panel>
        ))}
      </div>
    </Section>
  );
}

function TableSection({ t, locale }: { t: GalleryText; locale: Locale }) {
  const label = (rank: Rank, suit: Suit) => cardLabel(rank, suit, locale);
  return (
    <Section title={t.table}>
      <TableContainer className="flex flex-col gap-5">
        <h3 className="text-title font-semibold">{t.deck}</h3>
        {SUITS.map((suit) => (
          <div key={suit} className="flex flex-wrap gap-1.5">
            {RANKS.map((rank) => (
              <Card key={rank} rank={rank} suit={suit} label={label(rank, suit)} size="example" />
            ))}
          </div>
        ))}

        <h3 className="text-title font-semibold">{t.states}</h3>
        <div className="flex flex-wrap items-end gap-3 pt-7">
          {(
            [
              ["normal", t.normal],
              ["lifted", t.lifted],
              ["new", t.new],
              ["misplay", t.misplay],
            ] as const
          ).map(([state, caption]) => (
            <div key={state} className="flex flex-col items-center gap-2">
              <Card rank="J" suit="hearts" label={label("J", "hearts")} size="pile" state={state} />
              <Caption>{caption}</Caption>
            </div>
          ))}
        </div>

        <h3 className="text-title font-semibold">{t.backs}</h3>
        <div className="flex flex-wrap gap-4">
          {CARD_BACKS.map((back) => (
            <div key={back} className="flex flex-col items-center gap-2">
              <Card back={back} size="pile" />
              <Caption>{t.backNames[back]}</Caption>
            </div>
          ))}
        </div>

        <h3 className="text-title font-semibold">{t.handFan}</h3>
        <Hand
          label={t.hand}
          cards={HAND_FAN.map(([rank, suit], index) => ({
            rank,
            suit,
            label: label(rank, suit),
            ...(index === 2 && { state: "lifted" as const }),
          }))}
        />
        <h3 className="text-title font-semibold">{t.handStrip}</h3>
        <Hand
          label={t.hand}
          cards={HAND_STRIP.map(([rank, suit]) => ({ rank, suit, label: label(rank, suit) }))}
        />

        <h3 className="text-title font-semibold">{t.piles}</h3>
        {/* The piles sit at their stage places; this window shows that part of the stage. */}
        <div className="relative h-48 w-97.5 overflow-hidden">
          <div className="absolute inset-x-0 -top-68 h-115">
            <Pile
              mode="1v1"
              drawCount={21}
              drawLabel={t.drawPile}
              discard={(
                [
                  ["8", "diamonds"],
                  ["5", "hearts"],
                  ["5", "diamonds"],
                ] as const
              ).map(([rank, suit]) => ({ rank, suit, label: label(rank, suit) }))}
            />
          </div>
        </div>

        <h3 className="text-title font-semibold">{t.suitBadge}</h3>
        <div className="flex flex-wrap items-center gap-3">
          <SuitBadge suit="diamonds" name={suitName("diamonds", locale)} />
          <SuitBadge suit="spades" name={suitName("spades", locale)} note={t.declaredBy} />
          <SuitBadge suit="hearts" name={suitName("hearts", locale)} required />
        </div>

        <h3 className="text-title font-semibold">{t.pot}</h3>
        <div>
          <Pot amount={10000} label={t.pot} locale={locale} />
        </div>

        <h3 className="text-title font-semibold">{t.chat}</h3>
        <div className="flex flex-col items-start gap-2">
          <ChatBubble>{t.chatLatin}</ChatBubble>
          <ChatBubble>{t.chatArabic}</ChatBubble>
          <div className="flex gap-2">
            <MicChip talking label={t.micTalking} />
            <MicChip talking={false} muted label={t.micOff} />
          </div>
        </div>
      </TableContainer>
    </Section>
  );
}

/** Every shared component in every state, for fidelity checks against the design boards. */
export function ComponentGallery() {
  const { locale, open, ready } = useGalleryParams();
  const t = galleryText(locale);
  return (
    <Direction.Provider dir={directionOf(locale)}>
      <main lang={locale} data-ready={ready} className="relative isolate min-h-dvh">
        <Backdrop />
        <div className="mx-auto flex max-w-120 flex-col gap-6 px-4 pt-[max(--spacing(6),env(safe-area-inset-top))] pb-16">
          <header className="flex flex-col gap-2">
            <h1 className="font-display text-h1 leading-tight">{t.title}</h1>
            <nav aria-label={t.language} className="flex gap-2">
              {LOCALES.map((code) => (
                <a
                  key={code}
                  href={`?lang=${code}`}
                  lang={code}
                  aria-current={code === locale ? "page" : undefined}
                  className="grid h-11 min-w-11 place-items-center rounded-md px-3 text-body text-ink-2 ring-1 ring-line-2 aria-[current=page]:text-copper-text aria-[current=page]:ring-copper"
                >
                  {code}
                </a>
              ))}
            </nav>
          </header>
          <ChromeSections t={t} locale={locale} />
          <OverlaySection key={`${locale}-${String(open)}`} t={t} open={open} />
          <AvatarSection t={t} />
          <TableSection t={t} locale={locale} />
        </div>
        <Toaster position="bottom-center" />
      </main>
    </Direction.Provider>
  );
}
