import { useEffectEvent, useLayoutEffect, useRef, useState, type RefObject } from "react";
import type { PageSize } from "../engine";
import type { Fit, TurnEffect } from "../preferences";
import { animationPace } from "../settings/store";
import { PageCanvas, type Box } from "../PageCanvas";
import type { Area } from "../pageShape";
import type { LoadPage } from "../pageImages";
import { pressHandlers, useDragScroll, useWheel, type OnPress, type OnTurn, type OnZoom } from "./gestures";
import { Marks } from "./Marks";
import type { Mark } from "./text";

const TURN_MS = { slide: 160, fade: 260 };
const TURN_PX = 36;
/** Tamaño supuesto de una página que no se pudo leer. */
const UNKNOWN_SIZE: PageSize = [1000, 1500];

/** Página cargada: su tamaño y la parte del archivo que se ve. */
interface Loaded {
  size: PageSize;
  drawn: Area;
}

interface Props {
  ref: RefObject<HTMLDivElement | null>;
  /** Debe ser siempre la misma función para un mismo cómic. */
  load: LoadPage;
  /** Páginas visibles, en orden de lectura. */
  spread: number[];
  /** Vistas vecinas, que conviene tener listas. */
  neighbors: number[][];
  rightToLeft: boolean;
  fit: Fit;
  zoom: number;
  /** Al pasar página, la nueva entra con un movimiento breve. */
  effect: TurnEffect;
  /** Al retroceder leyendo, la página anterior se muestra desde su final. */
  enterAtEnd: RefObject<boolean>;
  /** Texto encontrado que hay que resaltar. */
  marks: readonly Mark[];
  onTurn: OnTurn;
  onPress: OnPress;
  onZoom: OnZoom;
}

/** Zona de lectura: coloca las páginas y permite desplazarse por ellas. */
export function Stage(props: Props) {
  const { ref, load, spread, neighbors, rightToLeft, fit, zoom, effect, enterAtEnd, marks, onTurn, onPress, onZoom } = props;
  const view = useSize(ref);
  // Lo que se ve de cada página ya cargada, o "error" si no se pudo mostrar.
  const [loaded, setLoaded] = useState<Record<number, Loaded | "error">>({});
  const mark = (page: number, result: Loaded | "error") =>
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
    if (!effect || previous === null || previous === first) return;
    const side = first > previous === rightToLeft ? -1 : 1;
    const from =
      effect === "fade" ? { opacity: 0 } : { transform: `translateX(${side * TURN_PX}px)`, opacity: 0.4 };
    ref.current?.firstElementChild?.animate([from, { transform: "none", opacity: 1 }], {
      duration: TURN_MS[effect] * animationPace(),
      easing: "ease-out",
    });
  });
  useLayoutEffect(() => {
    if (ready) animateTurn();
  }, [spreadKey, ready]);

  useWheel(ref, onTurn, onZoom);
  const { moved, handlers } = useDragScroll();

  const mounted = [...new Set([...spread, ...neighbors.flat()])].sort((a, b) => a - b);
  return (
    <div
      ref={ref}
      className="stage"
      {...handlers}
      {...pressHandlers(moved, onPress)}
    >
      <div className={rightToLeft ? "spread right-to-left" : "spread"}>
        {mounted.map((page) => {
          const visible = ready && spread.includes(page);
          const box = boxes.get(page);
          const result = loaded[page];
          if (result === "error") {
            return (
              <p
                key={page}
                className={visible ? "page page-error" : "page waiting"}
                style={visible ? box : undefined}
                role={visible ? "alert" : undefined}
              >
                No se pudo mostrar la página {page + 1}. Puede estar dañada; las demás siguen disponibles.
              </p>
            );
          }
          return (
            <div key={page} className={visible ? "leaf" : "leaf waiting"}>
              <PageCanvas
              page={page}
              load={load}
              label={`Página ${page + 1}`}
              box={box}
              visible={visible}
              onSize={(size, drawn) => mark(page, { size, drawn })}
              onPainted={() => markPainted(page, true)}
              onUnmount={() => markPainted(page, false)}
              onError={() => mark(page, "error")}
              />
              {visible && result && <Marks marks={marks} page={page} drawn={result.drawn} />}
            </div>
          );
        })}
      </div>
      {!ready && <p className="page-loading">Cargando…</p>}
    </div>
  );
}

function sizeOf(result: Loaded | "error" | undefined): PageSize {
  return result && result !== "error" ? result.size : UNKNOWN_SIZE;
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

/** Tamaño visible de un elemento, o `null` hasta medirlo. */
export function useSize(ref: RefObject<HTMLElement | null>): PageSize | null {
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
