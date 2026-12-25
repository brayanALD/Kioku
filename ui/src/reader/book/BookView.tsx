import {
  useEffect,
  useEffectEvent,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
  type Ref,
  type RefObject,
} from "react";
import type { PageSize } from "../../engine";
import type { Rect } from "../../flight";
import { DRAG_START_PX, pressHandlers, useDragScroll, useWheel, type OnPress, type OnTurn, type OnZoom } from "../gestures";
import type { BookLook } from "./look";
import { closedCover, openings, usualHeight } from "./pages";
import type { Color } from "./renderer";
import { BookStage, type BookState } from "./stage";
import type { LoadPage } from "../../pageImages";

/** Proporción supuesta hasta conocer el tamaño de las páginas. */
const USUAL_HEIGHT = 1.5;
/** Parte del ancho que hay que recorrer para girar una hoja del todo. */
const DRAG_WIDTH = 0.72;

/** Abrir y cerrar el libro entero. */
export interface BookHandle {
  /** Lugar que ocupa cerrado, o `null` si no se puede ver así. */
  closedRect: () => Rect | null;
  /** `drawn` avisa de que la tapa ya está dibujada; se abre en cuanto están sus páginas. */
  open: (drawn: () => void) => void;
  /** Avisa al terminar, y de si llegó a cerrarse. */
  close: (done: (closed: boolean) => void) => void;
  skip: () => void;
}

interface Props {
  ref: RefObject<HTMLDivElement | null>;
  handle?: Ref<BookHandle>;
  /** Empieza cerrado y espera a `open`. */
  startsClosed?: boolean;
  /** Debe ser siempre la misma función para un mismo cómic. */
  load: LoadPage;
  spreads: readonly (readonly number[])[];
  position: number;
  sizes: readonly (PageSize | null)[];
  rightToLeft: boolean;
  look: BookLook;
  /** Color de la tapa. */
  cover: Color;
  /** Al pasar página, la hoja gira. */
  animated: boolean;
  /** Se permiten animaciones que no dependen de pasar página, como la vela. */
  lively: boolean;
  zoom: number;
  onTurn: OnTurn;
  onPress: OnPress;
  onZoom: OnZoom;
  /** Este equipo no puede dibujar el libro. */
  onUnavailable: () => void;
}

/** El cómic como un libro abierto. Recibe y avisa de lo mismo que la vista plana. */
export function BookView(props: Props) {
  const { ref, load, spreads, position, sizes, rightToLeft, look, cover, animated, lively, zoom } = props;
  const { onTurn, onPress, onZoom } = props;
  const host = useRef<HTMLDivElement>(null);
  const stage = useRef<BookStage | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState<ReadonlySet<number>>(new Set());

  // Una cubierta desplegada se lee entera, pero el libro cerrado enseña solo su tapa: es una
  // vista más, por delante de las que se leen.
  const shut = useMemo(() => closedCover(sizes, rightToLeft), [sizes, rightToLeft]);
  const pages = useMemo(
    () => [...(shut ? [shut] : []), ...openings(spreads, sizes, rightToLeft)],
    [shut, spreads, sizes, rightToLeft],
  );
  const before = shut ? 1 : 0;
  const pageHeight = useMemo(() => usualHeight(sizes) ?? USUAL_HEIGHT, [sizes]);
  const state: BookState = {
    openings: pages,
    position: position + before,
    pageHeight,
    rightToLeft,
    look,
    cover,
    animated,
    lively,
    zoom,
  };
  const latest = useRef(state);
  latest.current = state;
  const unavailable = useEffectEvent(props.onUnavailable);

  useLayoutEffect(() => {
    if (!host.current || !ref.current) return;
    try {
      const events = {
        onReady: setReady,
        onError: (page: number) => setFailed((current) => new Set(current).add(page)),
        onUnavailable: () => unavailable(),
      };
      stage.current = new BookStage(host.current, ref.current, load, latest.current, events, props.startsClosed);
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
    [pages, position, pageHeight, rightToLeft, look, cover, animated, lively, zoom],
  );
  useImperativeHandle(props.handle, () => ({
    closedRect: () => (stage.current?.closes ? stage.current.closedRect() : null),
    open: (drawn) => (stage.current ? stage.current.open(drawn) : drawn()),
    close: (done) => (stage.current?.closes ? stage.current.close(done) : done(false)),
    skip: () => stage.current?.skip(),
  }));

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
      const target = position + held.step;
      if (distance < 0 || target < 0 || !stage.current?.grab(target + before, held.twist)) {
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
    if (stage.current.release() !== position + before) onTurn(held.step);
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
        {...pressHandlers(scroll.moved, onPress)}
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
