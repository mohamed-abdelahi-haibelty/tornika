"use client";

import type jsQR from "jsqr";
import { Camera, ImagePlus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "use-intl";
import { Button } from "@/components/ui/button";

function scan(
  decode: typeof jsQR,
  context: CanvasRenderingContext2D,
  source: CanvasImageSource,
  width: number,
  height: number,
): string | null {
  const scale = Math.min(1, 960 / Math.max(width, height));
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));
  const { canvas } = context;
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  context.drawImage(source, 0, 0, w, h);
  return decode(context.getImageData(0, 0, w, h).data, w, h)?.data ?? null;
}

function canvasContext() {
  const context = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  if (context === null) throw new Error("QR canvas unavailable");
  return context;
}

export function QrScanner({ onCode, busy }: { onCode: (value: string) => void; busy: boolean }) {
  const t = useTranslations("friends");
  const video = useRef<HTMLVideoElement>(null);
  const imageInput = useRef<HTMLInputElement>(null);
  const [camera, setCamera] = useState(false);
  const [imageBusy, setImageBusy] = useState(false);
  const [error, setError] = useState<"cameraUnavailable" | "invalidQr" | null>(null);

  useEffect(() => {
    if (!camera) return;
    const controller = new AbortController();
    const live = () => !controller.signal.aborted;
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const input = video.current;
    const open = async () => {
      try {
        const { default: decode } = await import("jsqr");
        if (!live() || input === null) return;
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" } },
        });
        if (!live()) {
          for (const track of stream.getTracks()) track.stop();
          return;
        }
        input.srcObject = stream;
        await input.play();
        const context = canvasContext();
        const read = () => {
          if (!live()) return;
          if (input.videoWidth > 0 && input.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
            const value = scan(decode, context, input, input.videoWidth, input.videoHeight);
            if (value !== null) {
              setCamera(false);
              onCode(value);
              return;
            }
          }
          timer = setTimeout(read, 250);
        };
        read();
      } catch {
        if (live()) {
          setCamera(false);
          setError("cameraUnavailable");
        }
      }
    };
    void open();
    return () => {
      controller.abort();
      clearTimeout(timer);
      for (const track of stream?.getTracks() ?? []) track.stop();
    };
  }, [camera, onCode]);

  const readImage = async (file: File) => {
    setImageBusy(true);
    try {
      const { default: decode } = await import("jsqr");
      const image = await createImageBitmap(file);
      try {
        const value = scan(decode, canvasContext(), image, image.width, image.height);
        if (value === null) setError("invalidQr");
        else onCode(value);
      } finally {
        image.close();
      }
    } catch {
      setError("invalidQr");
    } finally {
      setImageBusy(false);
    }
  };

  return (
    <>
      <Button
        variant="secondary"
        disabled={busy || imageBusy}
        onClick={() => {
          setError(null);
          setCamera(!camera);
        }}
      >
        <Camera aria-hidden />
        {t(camera ? "stopScan" : "scanQr")}
      </Button>
      {camera && (
        <video
          ref={video}
          muted
          playsInline
          className="max-h-56 w-full rounded-xl object-contain"
        />
      )}
      <input
        ref={imageInput}
        type="file"
        accept="image/*"
        hidden
        aria-label={t("scanImage")}
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file !== undefined) {
            setCamera(false);
            setError(null);
            void readImage(file);
          }
        }}
      />
      <Button
        variant="ghost"
        disabled={busy}
        loading={imageBusy}
        onClick={() => {
          imageInput.current?.click();
        }}
      >
        <ImagePlus aria-hidden />
        {t("scanImage")}
      </Button>
      {error !== null && (
        <p role="status" className="text-small text-red-text">
          {t(error)}
        </p>
      )}
    </>
  );
}
