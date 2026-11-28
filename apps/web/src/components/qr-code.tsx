"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

/** Render standard QR modules with a four-module quiet zone. */
export function QrCode({
  text,
  label,
  className,
}: {
  text: string;
  label: string;
  className?: string;
}) {
  const [qr, setQr] = useState<{ text: string; path: string; size: number } | null>(null);
  useEffect(() => {
    let live = true;
    void import("lean-qr/nano").then(({ generate }) => {
      const bitmap = generate(text);
      let path = "";
      for (let y = 0; y < bitmap.size; y++) {
        for (let x = 0; x < bitmap.size; x++) {
          if (bitmap.get(x, y)) path += `M${String(x)} ${String(y)}h1v1h-1z`;
        }
      }
      if (live) setQr({ text, path, size: bitmap.size });
    });
    return () => {
      live = false;
    };
  }, [text]);

  return (
    <div
      className={cn("mx-auto grid aspect-square place-items-center rounded-xl bg-ink", className)}
    >
      {qr?.text === text && (
        <svg
          role="img"
          aria-label={label}
          viewBox={`-4 -4 ${String(qr.size + 8)} ${String(qr.size + 8)}`}
          shapeRendering="crispEdges"
          className="size-full fill-background"
        >
          <path d={qr.path} />
        </svg>
      )}
    </div>
  );
}
