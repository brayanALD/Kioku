import { useRef, useState, type RefObject } from "react";
import { useBookLoupe, type Point } from "./zoom";

/** Soltar la tecla antes de este tiempo deja la lupa fija. */
const TAP_MS = 250;

interface Options {
  stage: RefObject<HTMLDivElement | null>;
  zoom: number;
  zoomTo: (zoom: number) => void;
  /** El libro no se puede mirar con una lente: se amplía entero. */
  book: boolean;
}

/** Lupa del lector: se mantiene mientras se pulsa su tecla o se queda fija con un toque. */
export function useLoupe({ stage, zoom, zoomTo, book }: Options) {
  const whole = useBookLoupe(stage, zoom, zoomTo);
  /** Dónde se abrió la lente, o `null` si está cerrada. */
  const [lens, setLens] = useState<Point | null>(null);
  const pointer = useRef<Point>({ x: window.innerWidth / 2, y: window.innerHeight / 2 });
  const since = useRef(0);
  const active = lens !== null || whole.active;

  function stop() {
    setLens(null);
    whole.stop();
  }
  return {
    active,
    lens,
    stop,
    toggle() {
      if (active) return stop();
      since.current = performance.now();
      if (book) whole.start(pointer.current);
      else setLens(pointer.current);
    },
    /** Se ha soltado la tecla. */
    released() {
      if (performance.now() - since.current > TAP_MS) stop();
    },
    onPointer(point: Point) {
      pointer.current = point;
      whole.onPointer(point);
    },
    pointer,
  };
}
