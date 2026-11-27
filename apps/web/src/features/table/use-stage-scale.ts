import { useLayoutEffect, useRef, useState } from "react";

/** The design's table stage; it scales uniformly to fit the screen (ui-context). */
export const STAGE = { width: 390, height: 844 } as const;

/** The uniform scale that fits the stage inside the element, and its top offset. */
export function useStageScale() {
  const ref = useRef<HTMLElement>(null);
  const [box, setBox] = useState({ scale: 1, top: 0 });
  useLayoutEffect(() => {
    const element = ref.current;
    if (element === null) return;
    const measure = () => {
      const { width, height } = element.getBoundingClientRect();
      const scale = Math.min(width / STAGE.width, height / STAGE.height);
      setBox({ scale, top: Math.max(0, (height - STAGE.height * scale) / 2) });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, []);
  return [ref, box] as const;
}
