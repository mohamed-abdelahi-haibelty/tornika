"use client";

import { cva, type VariantProps } from "class-variance-authority";
import { Avatar as AvatarPrimitive } from "radix-ui";
import type * as React from "react";
import { cn } from "@/lib/utils";

/**
 * A character in a 3 px gradient ring. Team A copper, team B blue-grey, neutral parchment;
 * glow = whose turn, talk = speaking, hit = attacked, dim = away or asleep.
 */
const avatarVariants = cva("group/avatar relative flex shrink-0 rounded-full p-0.75 select-none", {
  variants: {
    team: {
      a: "bg-linear-160 from-copper/90 to-copper-deep/60",
      b: "bg-linear-160 from-team-b/85 to-team-b/40",
      neutral: "bg-linear-160 from-ink-2/55 to-muted/40",
    },
    state: {
      idle: "",
      glow: "shadow-glow-copper",
      talk: "shadow-glow-sage",
      hit: "shadow-glow-red",
    },
  },
  defaultVariants: { team: "neutral", state: "idle" },
});

function Avatar({
  className,
  team,
  state,
  dim = false,
  ...props
}: React.ComponentProps<typeof AvatarPrimitive.Root> &
  VariantProps<typeof avatarVariants> & { dim?: boolean }) {
  return (
    <AvatarPrimitive.Root
      data-slot="avatar"
      data-team={team ?? "neutral"}
      data-state={state ?? "idle"}
      data-dim={dim}
      className={cn(avatarVariants({ team, state }), className)}
      {...props}
    />
  );
}

function AvatarImage({ className, ...props }: React.ComponentProps<typeof AvatarPrimitive.Image>) {
  return (
    <AvatarPrimitive.Image
      data-slot="avatar-image"
      draggable={false}
      className={cn(
        "aspect-square size-full rounded-full border-2 border-background bg-surface object-cover group-data-[dim=true]/avatar:brightness-60 group-data-[dim=true]/avatar:grayscale-80",
        className,
      )}
      {...props}
    />
  );
}

function AvatarFallback({
  className,
  ...props
}: React.ComponentProps<typeof AvatarPrimitive.Fallback>) {
  return (
    <AvatarPrimitive.Fallback
      data-slot="avatar-fallback"
      className={cn(
        "flex size-full items-center justify-center rounded-full border-2 border-background bg-surface text-body text-ink-2",
        className,
      )}
      {...props}
    />
  );
}

/** A small disc on the avatar's lower end corner: mic, moon, bot, no connection. */
function AvatarBadge({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="avatar-badge"
      className={cn(
        "absolute -end-1 -bottom-0.5 grid size-6 place-items-center rounded-full border border-line-2 bg-background text-ink-2 [&_svg]:size-3.25",
        className,
      )}
      {...props}
    />
  );
}

export { Avatar, AvatarBadge, AvatarFallback, AvatarImage, avatarVariants };
