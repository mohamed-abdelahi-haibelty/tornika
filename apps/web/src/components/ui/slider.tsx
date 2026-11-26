"use client";

import { Slider as SliderPrimitive } from "radix-ui";
import type * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Volume sliders: copper range on a slate track. Direction comes from the Radix provider.
 * `aria-label` names each thumb (the element that takes focus).
 */
function Slider({
  className,
  defaultValue,
  value,
  "aria-label": ariaLabel,
  ...props
}: React.ComponentProps<typeof SliderPrimitive.Root>) {
  const thumbs = (value ?? defaultValue ?? [0]).length;
  return (
    <SliderPrimitive.Root
      data-slot="slider"
      {...(defaultValue !== undefined && { defaultValue })}
      {...(value !== undefined && { value })}
      className={cn(
        "relative flex h-11 w-full touch-none items-center select-none data-disabled:opacity-45",
        className,
      )}
      {...props}
    >
      <SliderPrimitive.Track
        data-slot="slider-track"
        className="relative h-1.5 grow overflow-hidden rounded-full bg-surface-2"
      >
        <SliderPrimitive.Range data-slot="slider-range" className="absolute h-full bg-copper" />
      </SliderPrimitive.Track>
      {Array.from({ length: thumbs }, (_, index) => (
        <SliderPrimitive.Thumb
          data-slot="slider-thumb"
          key={index}
          {...(ariaLabel !== undefined && { "aria-label": ariaLabel })}
          className="block size-5.5 rounded-full border-2 border-copper bg-ink shadow-card outline-none focus-visible:ring-3 focus-visible:ring-copper/50"
        />
      ))}
    </SliderPrimitive.Root>
  );
}

export { Slider };
