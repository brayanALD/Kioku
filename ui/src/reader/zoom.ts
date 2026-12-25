import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from "react";

export const MIN_ZOOM = 0.5;
export const MAX_ZOOM = 5;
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

  /** Cambia a un zoom exacto, sin mantener quieto ningún punto. */
  const zoomTo = useCallback((next: number) => setZoom(Math.min(Math.max(next, MIN_ZOOM), MAX_ZOOM)), []);
  const resetZoom = useCallback(() => setZoom(1), []);
  return { zoom, zoomBy, zoomTo, resetZoom };
}

const LOUPE_ZOOM = 2.4;

/** Lupa del libro: lo amplía entero y sigue al puntero. En la vista plana hay una lente. */
export function useBookLoupe(stage: RefObject<HTMLDivElement | null>, zoom: number, zoomTo: (zoom: number) => void) {
  const pointer = useRef<Point | null>(null);
  const before = useRef<{ zoom: number; left: number; top: number } | null>(null);
  const [active, setActive] = useState(false);

  function follow() {
    const view = stage.current;
    if (!view) return;
    const box = view.getBoundingClientRect();
    const at = pointer.current ?? { x: box.left + box.width / 2, y: box.top + box.height / 2 };
    // Llevar el puntero a un borde enseña ese borde de la página.
    view.scrollTo({
      left: ((at.x - box.left) / box.width) * (view.scrollWidth - view.clientWidth),
      top: ((at.y - box.top) / box.height) * (view.scrollHeight - view.clientHeight),
      behavior: "instant",
    });
  }

  function start(point: Point) {
    if (active || !stage.current) return;
    pointer.current = point;
    before.current = { zoom, left: stage.current.scrollLeft, top: stage.current.scrollTop };
    setActive(true);
    zoomTo(zoom * LOUPE_ZOOM);
  }

  function stop() {
    if (!active) return;
    setActive(false);
    zoomTo(before.current?.zoom ?? 1);
  }

  useLayoutEffect(() => {
    if (active) return follow();
    const { current: kept } = before;
    if (kept) stage.current?.scrollTo({ left: kept.left, top: kept.top, behavior: "instant" });
    before.current = null;
  }, [active]);

  return {
    active,
    start,
    stop,
    onPointer(point: Point) {
      pointer.current = point;
      if (active) follow();
    },
  };
}
