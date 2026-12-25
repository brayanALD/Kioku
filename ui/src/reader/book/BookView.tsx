import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type PointerEvent, type RefObject } from "react";
import type { PageSize } from "../../engine";
import { DRAG_START_PX, useDragScroll, useWheel, type OnTurn, type OnZoom } from "../gestures";
import type { BookLook } from "./look";
import { openings, usualHeight } from "./pages";
import { BookStage, type BookState } from "./stage";
import type { LoadPage } from "./textures";

/** Proporción supuesta hasta conocer el tamaño de las páginas. */
const USUAL_HEIGHT = 1.5;
/** Parte del ancho que hay que recorrer para girar una hoja del todo. */
const DRAG_WIDTH = 0.72;

interface Props {
  ref: RefObject<HTMLDivElement | null>;
  /** Debe ser siempre la misma función para un mismo cómic. */
  load: LoadPage;
  spreads: readonly (readonly number[])[];
  position: number;
  sizes: readonly (PageSize | null)[];
  rightToLeft: boolean;
  look: BookLook;
  /** Al pasar página, la hoja gira. */
  animated: boolean;
  /** Se permiten animaciones que no dependen de pasar página, como la vela. */
  lively: boolean;
  zoom: number;
  onTurn: OnTurn;
  onZoom: OnZoom;
  /** Este equipo no puede dibujar el libro. */
  onUnavailable: () => void;
}

/** El cómic como un libro abierto. Recibe y avisa de lo mismo que la vista plana. */
export function BookView(props: Props) {
  const { ref, load, spreads, position, sizes, rightToLeft, look, animated, lively, zoom, onTurn, onZoom } = props;
  const host = useRef<HTMLDivElement>(null);
  const stage = useRef<BookStage | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState<ReadonlySet<number>>(new Set());

  const pages = useMemo(() => openings(spreads, sizes, rightToLeft), [spreads, sizes, rightToLeft]);
  const pageHeight = useMemo(() => usualHeight(sizes) ?? USUAL_HEIGHT, [sizes]);
  const state: BookState = { openings: pages, position, pageHeight, rightToLeft, look, animated, lively, zoom };
  const latest = useRef(state);
  latest.current = state;
  const unavailable = useEffectEvent(props.onUnavailable);

  useLayoutEffect(() => {
    if (!host.current || !ref.current) return;
    try {
      stage.current = new BookStage(host.current, ref.current, load, latest.current, {
        onReady: setReady,
        onError: (page) => setFailed((current) => new Set(current).add(page)),
      });
    } catch (reason) {
      console.warn("No se puede dibujar el libro:", reason);
      unavailable();
    }
    return () => {
      stage.current?.dispose();
      stage.current = null;
    };
  }, [load]);

  useLayoutEffect(
    () => stage.current?.update(latest.current),
    [pages, position, pageHeight, rightToLeft, look, animated, lively, zoom],
  );

  useWheel(ref, onTurn, onZoom);
  const scroll = useDragScroll();

  /** El libro ampliado se recorre desplazando una zona del mismo tamaño. */
  function follow() {
    const view = ref.current;
    if (!view) return;
    const pan = (size: number, visible: number, offset: number) =>
      size > visible ? (size / 2 - offset - visible / 2) / (visible / 2) : 0;
    stage.current?.moveTo(
      pan(view.scrollWidth, view.clientWidth, view.scrollLeft),
      -pan(view.scrollHeight, view.clientHeight, view.scrollTop),
    );
  }
  useLayoutEffect(follow, [zoom]);
  useEffect(() => {
    window.addEventListener("resize", follow);
    return () => window.removeEventListener("resize", follow);
  }, []);

  const hold = useRef<{ x: number; step: number; side: number; twist: number; moving: boolean } | null>(null);
  const zoomed = zoom > 1;

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (zoomed) return scroll.handlers.onPointerDown(event);
    scroll.moved.current = false;
    if (event.button !== 0) return;
    const box = event.currentTarget.getBoundingClientRect();
    const side = event.clientX > box.left + box.width / 2 ? 1 : -1;
    // La hoja se dobla más por el borde del que se tira.
    const twist = 1 - (2 * (event.clientY - box.top)) / box.height;
    hold.current = { x: event.clientX, step: (side > 0) === rightToLeft ? -1 : 1, side, twist, moving: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    stage.current?.wake();
    if (zoomed) return scroll.handlers.onPointerMove(event);
    const held = hold.current;
    if (!held) return;
    const distance = (held.x - event.clientX) * held.side;
    if (!held.moving) {
      if (Math.abs(event.clientX - held.x) < DRAG_START_PX) return;
      scroll.moved.current = true;
      if (distance < 0 || !stage.current?.grab(position + held.step, held.twist)) {
        hold.current = null;
        return;
      }
      held.moving = true;
    }
    stage.current?.drag(distance / (event.currentTarget.clientWidth * DRAG_WIDTH));
  }

  function onPointerUp() {
    scroll.handlers.onPointerUp();
    const held = hold.current;
    hold.current = null;
    if (!held?.moving || !stage.current) return;
    if (stage.current.release() !== position) onTurn(held.step);
  }

  function onClick(event: React.MouseEvent<HTMLDivElement>) {
    if (scroll.moved.current) return;
    const box = event.currentTarget.getBoundingClientRect();
    const onRight = event.clientX > box.left + box.width / 2;
    onTurn(onRight === rightToLeft ? -1 : 1);
  }

  const shown = spreads[position] ?? [];
  const damaged = shown.filter((page) => failed.has(page));
  const names = shown.map((page) => page + 1).join(" y ");
  return (
    <div className="book">
      <div ref={host} className="book-canvas" role="img" aria-label={`Libro abierto por la página ${names}`} />
      <div
        ref={ref}
        className={zoomed ? "stage" : "stage book-hold"}
        onScroll={follow}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onClick={onClick}
      >
        <div className="spread book-space" style={{ width: `${zoom * 100}%`, height: `${zoom * 100}%` }} />
      </div>
      {!ready && <p className="page-loading">Cargando…</p>}
      {damaged.length > 0 && (
        <p className="notice error book-error" role="alert">
          No se pudo mostrar la página {damaged.map((page) => page + 1).join(" ni la ")}. Puede estar dañada; las demás
          siguen disponibles.
        </p>
      )}
    </div>
  );
}
