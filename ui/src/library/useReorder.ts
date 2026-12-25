import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject } from "react";
import type { Box } from "./roving";

/** Movimiento a partir del cual es arrastrar y no pulsar. */
const DRAG_START = 6;
/** Cerca del borde, la lista se desplaza sola. */
const EDGE = 60;

/** Hueco entre dos elementos: delante de cuál está y dónde se marca. */
export interface Gap {
  before: number;
  mark: Box;
}

/** Cambia de sitio el elemento `index` y lo deja delante de `before`; al final si no hay más. */
export type Reorder = (index: number, before: number) => Promise<unknown>;

interface Options {
  /** `null` si esta lista no se ordena a mano. */
  onMove: Reorder | null;
  scroller: RefObject<HTMLElement | null>;
  list: RefObject<HTMLElement | null>;
  /** Hueco más cercano a un punto de la lista. */
  gapAt: (x: number, y: number) => Gap | null;
  /** Destino de una flecha, como al moverse por la lista. */
  move: (key: string, index: number) => number | null;
  /** Lleva el teclado a un elemento. */
  focus: (index: number) => void;
}

interface Drag {
  index: number;
  start: { x: number; y: number };
  pointer: { x: number; y: number };
  gap: Gap | null;
  moving: boolean;
}

const indexOf = (target: EventTarget) =>
  target instanceof Element ? Number(target.closest<HTMLElement>("[data-index]")?.dataset.index ?? Number.NaN) : Number.NaN;

/** Ordenar arrastrando, o con Ctrl y las flechas. */
export function useReorder(options: Options) {
  const [held, setHeld] = useState<{ index: number; gap: Gap | null } | null>(null);
  const drag = useRef<Drag | null>(null);
  const frame = useRef(0);
  // El arrastre dura más que un dibujado: aquí ve siempre los datos actuales.
  const latest = useRef(options);
  latest.current = options;

  function stop() {
    drag.current = null;
    cancelAnimationFrame(frame.current);
    window.removeEventListener("keydown", cancel, true);
  }
  function cancel(event: globalThis.KeyboardEvent) {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopImmediatePropagation();
    stop();
    setHeld(null);
  }
  useEffect(() => stop, []);

  function follow() {
    const { scroller, list, gapAt } = latest.current;
    const current = drag.current;
    const view = scroller.current?.getBoundingClientRect();
    if (!current || !view || !scroller.current || !list.current) return;
    const { x, y } = current.pointer;
    if (y < view.top + EDGE) scroller.current.scrollTop -= (view.top + EDGE - y) / 4;
    if (y > view.bottom - EDGE) scroller.current.scrollTop += (y - view.bottom + EDGE) / 4;
    const origin = list.current.getBoundingClientRect();
    const gap = gapAt(x - origin.left, y - origin.top);
    current.gap = gap;
    setHeld((before) =>
      before?.index === current.index && before.gap?.before === gap?.before && before.gap?.mark.y === gap?.mark.y
        ? before
        : { index: current.index, gap },
    );
    frame.current = requestAnimationFrame(follow);
  }

  if (!options.onMove) return { held: null, handlers: {}, onKeyDown: () => false };
  const { onMove } = options;
  return {
    held,
    handlers: {
      onPointerDown(event: PointerEvent) {
        const index = indexOf(event.target);
        if (event.button !== 0 || event.ctrlKey || event.shiftKey || !Number.isInteger(index)) return;
        const pointer = { x: event.clientX, y: event.clientY };
        drag.current = { index, start: pointer, pointer, gap: null, moving: false };
      },
      onPointerMove(event: PointerEvent) {
        const current = drag.current;
        if (!current) return;
        current.pointer = { x: event.clientX, y: event.clientY };
        const { start, pointer } = current;
        if (current.moving || Math.hypot(pointer.x - start.x, pointer.y - start.y) < DRAG_START) return;
        current.moving = true;
        // Desde ahora el puntero es nuestro: al soltarlo no se abre ningún cómic.
        options.list.current?.setPointerCapture(event.pointerId);
        window.addEventListener("keydown", cancel, true);
        follow();
      },
      onPointerUp() {
        const current = drag.current;
        stop();
        if (!current?.moving) return;
        const { index, gap } = current;
        if (!gap || gap.before === index || gap.before === index + 1) return setHeld(null);
        // La marca se queda hasta que la lista tiene ya su nuevo orden.
        void onMove(index, gap.before).finally(() => setHeld(null));
      },
      onPointerCancel() {
        stop();
        setHeld(null);
      },
    },
    /** Devuelve si la tecla era para ordenar. */
    onKeyDown(event: KeyboardEvent): boolean {
      if (!event.ctrlKey || event.altKey || event.shiftKey || !event.key.startsWith("Arrow")) return false;
      const index = indexOf(event.target);
      const to = Number.isInteger(index) ? options.move(event.key, index) : null;
      if (to === null) return false;
      event.preventDefault();
      if (to !== index) void onMove(index, to > index ? to + 1 : to).then(() => options.focus(to));
      return true;
    },
  };
}
