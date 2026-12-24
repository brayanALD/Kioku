import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { pageUrl, type PageSize } from "../engine";
import type { Fit, PageTransition } from "../preferences";
import { PageCanvas, type Box } from "../PageCanvas";
import { ZOOM_STEP, type Point } from "./zoom";

const WHEEL_PAUSE_MS = 250;
const DRAG_START_PX = 5;
const TURN_MS = 160;
const TURN_PX = 36;
/** Tamaño supuesto de una página que no se pudo leer. */
const UNKNOWN_SIZE: PageSize = [1000, 1500];

interface Props {
  ref: RefObject<HTMLDivElement | null>;
  openedId: number;
  /** Páginas visibles, en orden de lectura. */
  spread: number[];
  /** Vistas vecinas, que conviene tener listas. */
  neighbors: number[][];
  rightToLeft: boolean;
  fit: Fit;
  zoom: number;
  /** Al pasar página, la nueva entra con un movimiento breve. */
  transition: PageTransition;
  /** Al retroceder leyendo, la página anterior se muestra desde su final. */
  enterAtEnd: RefObject<boolean>;
  /** Avanza (1) o retrocede (-1) una vista. */
  onTurn: (step: number, atEnd?: boolean) => void;
  onZoom: (factor: number, point: Point) => void;
}

/** Zona de lectura: coloca las páginas y permite desplazarse por ellas. */
export function Stage(props: Props) {
  const { ref, openedId, spread, neighbors, rightToLeft, fit, zoom, transition, enterAtEnd, onTurn, onZoom } = props;
  const view = useSize(ref);
  // Tamaño original de cada página ya cargada, o "error" si no se pudo mostrar.
  const [loaded, setLoaded] = useState<Record<number, PageSize | "error">>({});
  const mark = (page: number, result: PageSize | "error") =>
    setLoaded((current) => ({ ...current, [page]: result }));

  const [painted, setPainted] = useState<ReadonlySet<number>>(new Set());
  const markPainted = (page: number, isPainted: boolean) =>
    setPainted((current) => {
      const next = new Set(current);
      if (isPainted) next.add(page);
      else next.delete(page);
      return next;
    });

  const ready = spread.every((page) => loaded[page] === "error" || painted.has(page));
  const boxes = new Map<number, Box>();
  for (const pages of [...neighbors, spread]) {
    if (!view || !pages.every((page) => loaded[page])) continue;
    // Las vecinas se preparan sin ampliar: así ocupan poco.
    const boxZoom = pages === spread ? zoom : Math.min(zoom, 1);
    layout(pages.map((page) => sizeOf(loaded[page])), view, fit, boxZoom).forEach((box, index) => {
      const page = pages[index];
      if (page !== undefined) boxes.set(page, box);
    });
  }

  const spreadKey = spread.join();
  useLayoutEffect(() => {
    const stage = ref.current;
    if (!stage || !ready) return;
    const atEnd = enterAtEnd.current;
    // Vale solo para esta llegada, no para cambios de ajuste posteriores.
    enterAtEnd.current = false;
    stage.scrollTo({
      top: atEnd ? stage.scrollHeight : 0,
      left: atEnd === rightToLeft ? 0 : stage.scrollWidth,
      behavior: "instant",
    });
  }, [ref, spreadKey, ready, fit, rightToLeft, enterAtEnd]);

  // La página nueva llega desde el lado hacia el que se avanza.
  const shownBefore = useRef<number | null>(null);
  const animateTurn = useEffectEvent(() => {
    const first = spread[0] ?? 0;
    const previous = shownBefore.current;
    shownBefore.current = first;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const animated = transition === "on" || (transition === "system" && !calm);
    if (!animated || previous === null || previous === first) return;
    const side = first > previous === rightToLeft ? -1 : 1;
    ref.current?.firstElementChild?.animate(
      [{ transform: `translateX(${side * TURN_PX}px)`, opacity: 0.4 }, { transform: "none", opacity: 1 }],
      { duration: TURN_MS, easing: "ease-out" },
    );
  });
  useLayoutEffect(() => {
    if (ready) animateTurn();
  }, [spreadKey, ready]);

  const lastWheel = useRef(0);
  const onWheel = useEffectEvent((event: WheelEvent) => {
    if (event.ctrlKey) {
      // Ctrl + rueda, o pellizcar en el panel táctil.
      event.preventDefault();
      const factor = Math.min(Math.max(Math.exp(-event.deltaY / 400), 1 / ZOOM_STEP), ZOOM_STEP);
      onZoom(factor, { x: event.clientX, y: event.clientY });
      return;
    }
    if (event.deltaY === 0 || !ref.current) return;
    const step = Math.sign(event.deltaY);
    const quiet = event.timeStamp - lastWheel.current >= WHEEL_PAUSE_MS;
    if (canScroll(ref.current, step)) {
      lastWheel.current = event.timeStamp;
      return;
    }
    // Un gesto genera muchos eventos: cuenta como un solo paso.
    if (!quiet) return;
    lastWheel.current = event.timeStamp;
    onTurn(step, step < 0);
  });
  useEffect(() => {
    const stage = ref.current;
    if (!stage) return;
    const listener = (event: WheelEvent) => onWheel(event);
    stage.addEventListener("wheel", listener, { passive: false });
    return () => stage.removeEventListener("wheel", listener);
  }, [ref]);

  const drag = useRef<{ x: number; y: number; left: number; top: number; moved: boolean } | null>(null);
  const suppressClick = useRef(false);

  function onPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    suppressClick.current = false;
    // Con el dedo ya se encarga el sistema de desplazar.
    if (event.pointerType !== "mouse" || event.button !== 0) return;
    const { scrollLeft: left, scrollTop: top } = event.currentTarget;
    drag.current = { x: event.clientX, y: event.clientY, left, top, moved: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function onPointerMove(event: React.PointerEvent<HTMLDivElement>) {
    const start = drag.current;
    if (!start) return;
    const [dx, dy] = [event.clientX - start.x, event.clientY - start.y];
    start.moved ||= Math.hypot(dx, dy) > DRAG_START_PX;
    if (start.moved) event.currentTarget.scrollTo({ left: start.left - dx, top: start.top - dy, behavior: "instant" });
  }

  function endDrag() {
    suppressClick.current = drag.current?.moved ?? false;
    drag.current = null;
  }

  function onClick(event: React.MouseEvent<HTMLDivElement>) {
    if (suppressClick.current) return;
    const box = event.currentTarget.getBoundingClientRect();
    const onRight = event.clientX > box.left + box.width / 2;
    onTurn(onRight === rightToLeft ? -1 : 1);
  }

  const mounted = [...new Set([...spread, ...neighbors.flat()])].sort((a, b) => a - b);
  return (
    <div
      ref={ref}
      className="stage"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onClick={onClick}
    >
      <div className={rightToLeft ? "spread right-to-left" : "spread"}>
        {mounted.map((page) => {
          const visible = ready && spread.includes(page);
          const box = boxes.get(page);
          return loaded[page] === "error" ? (
            <p
              key={page}
              className={visible ? "page page-error" : "page waiting"}
              style={visible ? box : undefined}
              role={visible ? "alert" : undefined}
            >
              No se pudo mostrar la página {page + 1}. Puede estar dañada; las demás siguen disponibles.
            </p>
          ) : (
            <PageCanvas
              key={page}
              src={pageUrl(openedId, page)}
              label={`Página ${page + 1}`}
              box={box}
              visible={visible}
              onSize={(size) => mark(page, size)}
              onPainted={() => markPainted(page, true)}
              onUnmount={() => markPainted(page, false)}
              onError={() => mark(page, "error")}
            />
          );
        })}
      </div>
      {!ready && <p className="page-loading">Cargando…</p>}
    </div>
  );
}

/** Indica si aún queda página por ver hacia abajo (1) o hacia arriba (-1). */
export function canScroll(stage: HTMLElement, step: number): boolean {
  const left = step > 0 ? stage.scrollHeight - stage.clientHeight - stage.scrollTop : stage.scrollTop;
  return left > 2;
}

function sizeOf(result: PageSize | "error" | undefined): PageSize {
  return result && result !== "error" ? result : UNKNOWN_SIZE;
}

/** Medidas en pantalla de cada página. Las parejas comparten la misma altura. */
function layout(sizes: PageSize[], view: PageSize, fit: Fit, zoom: number) {
  const height = Math.max(...sizes.map(([, pageHeight]) => pageHeight));
  const widths = sizes.map(([width, pageHeight]) => (width * height) / pageHeight);
  const total = widths.reduce((sum, width) => sum + width, 0);
  const byWidth = view[0] / total;
  const byHeight = view[1] / height;
  const scale =
    zoom *
    {
      screen: Math.min(byWidth, byHeight),
      width: byWidth,
      height: byHeight,
      original: 1 / window.devicePixelRatio,
    }[fit];
  return widths.map((width) => ({
    width: Math.floor(width * scale),
    height: Math.floor(height * scale),
  }));
}

function useSize(ref: RefObject<HTMLElement | null>): PageSize | null {
  const [size, setSize] = useState<PageSize | null>(null);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () => setSize([element.clientWidth, element.clientHeight]);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return size;
}
