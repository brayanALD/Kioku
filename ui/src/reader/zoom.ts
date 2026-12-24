import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from "react";

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 5;
export const ZOOM_STEP = 1.25;

export interface Point {
  x: number;
  y: number;
}

/** Zoom sobre el ajuste elegido. Mantiene quieto el punto señalado. */
export function useZoom(stage: RefObject<HTMLDivElement | null>) {
  const [zoom, setZoom] = useState(1);
  const anchor = useRef<{ point: Point; x: number; y: number } | null>(null);

  const zoomBy = useCallback(
    (factor: number, point?: Point) => {
      const view = stage.current?.getBoundingClientRect();
      const spread = stage.current?.firstElementChild?.getBoundingClientRect();
      if (view && spread && spread.width > 0 && spread.height > 0) {
        const at = point ?? { x: view.left + view.width / 2, y: view.top + view.height / 2 };
        anchor.current = {
          point: at,
          x: (at.x - spread.left) / spread.width,
          y: (at.y - spread.top) / spread.height,
        };
      }
      setZoom((current) => {
        const next = Math.min(Math.max(current * factor, MIN_ZOOM), MAX_ZOOM);
        // Evita quedarse en 99,9 % por el redondeo.
        return Math.abs(next - 1) < 0.02 ? 1 : next;
      });
    },
    [stage],
  );

  useLayoutEffect(() => {
    const { current: kept } = anchor;
    anchor.current = null;
    const spread = stage.current?.firstElementChild?.getBoundingClientRect();
    if (!kept || !spread) return;
    stage.current?.scrollBy({
      left: spread.left + kept.x * spread.width - kept.point.x,
      top: spread.top + kept.y * spread.height - kept.point.y,
      behavior: "instant",
    });
  }, [zoom, stage]);

  const resetZoom = useCallback(() => setZoom(1), []);
  return { zoom, zoomBy, resetZoom };
}
