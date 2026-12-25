// Moverse con las flechas por una lista en la que solo existe lo visible. Para Tab, toda
// la lista es una sola parada.
import { useEffect, useRef, useState, type FocusEvent, type KeyboardEvent, type RefObject } from "react";

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Destino de una tecla en una cuadrícula de filas iguales, o `null` si no es para moverse. */
export function moveInGrid(key: string, index: number, { count, columns, rows }: { count: number; columns: number; rows: number }) {
  const last = count - 1;
  const by = {
    ArrowLeft: -1,
    ArrowRight: 1,
    ArrowUp: -columns,
    ArrowDown: columns,
    PageUp: -columns * rows,
    PageDown: columns * rows,
    Home: -count,
    End: count,
  }[key];
  if (by === undefined) return null;
  const target = index + by;
  // Desde la última fila completa se baja a la incompleta, y más allá no se sale.
  if (key === "ArrowUp" && target < 0) return index;
  if (key === "ArrowDown" && target > last) return Math.floor(index / columns) < Math.floor(last / columns) ? last : index;
  return Math.min(Math.max(target, 0), last);
}

/** Lo mismo entre tarjetas de tamaños distintos: la más cercana en esa dirección. */
export function moveInBoard(key: string, index: number, boxes: readonly Box[], height: number): number | null {
  const from = boxes[index];
  if (!from) return null;
  if (key === "Home") return 0;
  if (key === "End") return boxes.length - 1;
  const across = key === "ArrowLeft" || key === "ArrowRight";
  const forward = key === "ArrowRight" || key === "ArrowDown" || key === "PageDown";
  if (!across && !["ArrowUp", "ArrowDown", "PageUp", "PageDown"].includes(key)) return null;
  const jump = key.startsWith("Page") ? height : 0;

  const center = ({ x, y, width: w, height: h }: Box) => ({ x: x + w / 2, y: y + h / 2 });
  const here = center(from);
  let best = index;
  let closest = Infinity;
  boxes.forEach((box, at) => {
    if (at === index) return;
    const gap = across
      ? forward
        ? box.x - (from.x + from.width)
        : from.x - (box.x + box.width)
      : forward
        ? box.y - (from.y + from.height)
        : from.y - (box.y + box.height);
    if (gap < 0) return;
    const there = center(box);
    const aside = Math.abs(across ? there.y - here.y : there.x - here.x);
    // Apartarse del camino cuesta más que alejarse.
    const cost = Math.abs(gap - jump) + aside * 2;
    if (cost < closest) [best, closest] = [at, cost];
  });
  return best;
}

interface Options {
  /** Elementos que existen ahora mismo, en orden. */
  rendered: readonly number[];
  move: (key: string, index: number) => number | null;
  /** Desplaza la lista hasta un elemento, que puede no existir todavía. */
  reveal: (index: number) => void;
  /** Moverse con Mayús alarga la selección hasta el destino. */
  onExtend?: (index: number) => void;
}

/** Los elementos llevan `data-index` y su primer botón es el que recibe el teclado. */
export function useRoving(list: RefObject<HTMLElement | null>, { rendered, move, reveal, onExtend }: Options) {
  const [active, setActive] = useState(0);
  const waiting = useRef(false);
  // Si lo último enfocado ya no existe, Tab entra por lo primero que se ve.
  const stop = rendered.includes(active) ? active : rendered[0];

  useEffect(() => {
    if (!waiting.current) return;
    const button = list.current?.querySelector<HTMLElement>(`[data-index="${active}"] > button`);
    if (!button) return;
    waiting.current = false;
    button.focus({ preventScroll: true });
  });

  return {
    /** Lleva el teclado a un elemento, aunque aún no exista. */
    focus(index: number) {
      waiting.current = true;
      setActive(index);
      reveal(index);
    },
    tabIndex: (index: number) => (index === stop ? 0 : -1),
    handlers: {
      onFocus({ target }: FocusEvent<HTMLElement>) {
        const index = Number(target.closest<HTMLElement>("[data-index]")?.dataset.index);
        if (Number.isInteger(index)) setActive(index);
      },
      onKeyDown(event: KeyboardEvent<HTMLElement>) {
        if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
        const next = move(event.key, active);
        if (next === null) return;
        event.preventDefault();
        waiting.current = true;
        setActive(next);
        reveal(next);
        if (event.shiftKey) onExtend?.(next);
      },
    },
  };
}
