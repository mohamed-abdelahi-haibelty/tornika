"use client";

import { Gauge, Layers, Sparkles, Vibrate, Volume2, VolumeX } from "lucide-react";
import { type ReactNode, useId } from "react";
import { useTranslations } from "use-intl";
import { ListGroup } from "@/components/list-row";
import { SheetTitle } from "@/components/ui/sheet";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { flags } from "@/lib/config";
import { type Settings, updateSettings, useSettings } from "@/lib/settings";

const MOTION: readonly Settings["motion"][] = ["system", "reduced", "full"];
const SPEED: readonly Settings["animationSpeed"][] = ["normal", "fast"];

function Row({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <div className="flex min-h-14.5 items-center gap-3 px-3.5 py-2 [&>svg]:size-5.5 [&>svg]:shrink-0 [&>svg]:text-ink-2">
      {icon}
      {children}
    </div>
  );
}

/**
 * The table's settings (P38, X6): game sounds with their own slider and mute (separate
 * from voice), haptics, motion (follows the system unless overridden) and, once its art
 * exists, the four-colour deck. Remembered on the device.
 */
export function TableSettingsSheet() {
  const t = useTranslations("settings");
  const settings = useSettings();
  const id = useId();

  return (
    <>
      <SheetTitle>{t("title")}</SheetTitle>
      <ListGroup>
        <Row icon={settings.effectsMuted ? <VolumeX aria-hidden /> : <Volume2 aria-hidden />}>
          <span className="shrink-0 text-body-lg font-semibold">{t("sounds")}</span>
          <Slider
            aria-label={t("soundsVolume")}
            min={0}
            max={100}
            step={5}
            value={[Math.round(settings.effectsVolume * 100)]}
            disabled={settings.effectsMuted}
            onValueChange={([value]) => {
              if (value !== undefined) updateSettings({ effectsVolume: value / 100 });
            }}
            className="min-w-0 grow"
          />
        </Row>
        <Row icon={<VolumeX aria-hidden />}>
          <label htmlFor={`${id}-mute`} className="grow text-body-lg font-semibold">
            {t("mute")}
          </label>
          <Switch
            id={`${id}-mute`}
            checked={settings.effectsMuted}
            onCheckedChange={(effectsMuted) => {
              updateSettings({ effectsMuted });
            }}
          />
        </Row>
        <Row icon={<Vibrate aria-hidden />}>
          <label htmlFor={`${id}-haptics`} className="grow text-body-lg font-semibold">
            {t("haptics")}
          </label>
          <Switch
            id={`${id}-haptics`}
            checked={settings.haptics}
            onCheckedChange={(haptics) => {
              updateSettings({ haptics });
            }}
          />
        </Row>
        {flags.fourColourDeck && (
          <Row icon={<Layers aria-hidden />}>
            <label htmlFor={`${id}-deck`} className="grow text-body-lg font-semibold">
              {t("fourColour")}
            </label>
            <Switch
              id={`${id}-deck`}
              checked={settings.fourColourDeck}
              onCheckedChange={(fourColourDeck) => {
                updateSettings({ fourColourDeck });
              }}
            />
          </Row>
        )}
        <div className="flex flex-col gap-2 px-3.5 py-3">
          <span className="flex items-center gap-3 text-body-lg font-semibold [&>svg]:size-5.5 [&>svg]:text-ink-2">
            <Sparkles aria-hidden />
            {t("motion")}
          </span>
          <ToggleGroup
            type="single"
            value={settings.motion}
            aria-label={t("motion")}
            onValueChange={(value) => {
              const motion = MOTION.find((option) => option === value);
              if (motion !== undefined) updateSettings({ motion });
            }}
          >
            {MOTION.map((option) => (
              <ToggleGroupItem key={option} value={option} className="grow">
                {t(`motionOptions.${option}`)}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
        <div className="flex flex-col gap-2 px-3.5 py-3">
          <span className="flex items-center gap-3 text-body-lg font-semibold [&>svg]:size-5.5 [&>svg]:text-ink-2">
            <Gauge aria-hidden />
            {t("speed")}
          </span>
          <ToggleGroup
            type="single"
            value={settings.animationSpeed}
            aria-label={t("speed")}
            onValueChange={(value) => {
              const animationSpeed = SPEED.find((option) => option === value);
              if (animationSpeed !== undefined) updateSettings({ animationSpeed });
            }}
          >
            {SPEED.map((option) => (
              <ToggleGroupItem key={option} value={option} className="grow">
                {t(`speedOptions.${option}`)}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
      </ListGroup>
    </>
  );
}
