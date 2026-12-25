import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import type { PageSize } from "../../engine";
import type { LoadPage, PageImage } from "../../pageImages";
import { pressHandlers, useDragScroll, useWheel, type OnPress, type OnTurn, type OnZoom } from "../gestures";
import { Marks } from "../Marks";
import { useSize } from "../Stage";
import type { Mark } from "../text";
import { heightOf, pagesBetween, slicesOf, spotAt, stripLayout, type Slice, type Spot } from "./layout";

/** Altura de la ventana en la que se considera que está la vista. */
const READING_LINE = 0.3;
/** Con el final a esta distancia, la tira se da por leída. */
const END_PX = 48;
/** Mientras cambia el ancho se estira lo ya dibujado; al parar, se afina. */
const REPAINT_DELAY_MS = 140;
/** Ancho cómodo para leer una tira, en píxeles. */
const COMFORT = 800;

/** Ancho de la tira: cómodo, el de la ventana o el de la imagen. */
export const STRIP_FITS = ["comfort", "window", "original"] as const;
export type StripFit = (typeof STRIP_FITS)[number];

/** Salto pedido desde fuera. Uno nuevo es siempre otro objeto. */
export type Jump = Readonly<Spot>;

interface Props {
  ref: RefObject<HTMLDivElement | null>;
  /** Debe ser siempre la misma función para un mismo cómic. */
  load: LoadPage;
  pageCount: number;
  sizes: readonly (PageSize | null)[];
  fit: StripFit;
  gap: number;
  zoom: number;
  jump: Jump;
  /** Texto encontrado que hay que resaltar. */
  marks: readonly Mark[];
  /** Por dónde se va y si ya se ve el final. `scrolled`: se ha llegado desplazándose, no de un salto. */
  onSpot: (spot: Spot, atEnd: boolean, scrolled: boolean) => void;
  onTurn: OnTurn;
  onPress: OnPress;
  onZoom: OnZoom;
}

/** Todas las páginas seguidas, de arriba abajo. Solo existen las que están cerca. */
export function StripView(props: Props) {
  const { ref, load, pageCount, sizes, fit, gap, zoom, jump, marks, onSpot, onTurn, onPress, onZoom } = props;
  const view = useSize(ref);
  // El tamaño real manda sobre el anunciado: puede faltar o cambiar al quitar los márgenes.
  const [measured, setMeasured] = useState<ReadonlyMap<number, PageSize>>(new Map());
  function measure(page: number, size: PageSize) {
    const same = (known: PageSize | null | undefined) => known?.[0] === size[0] && known[1] === size[1];
    // Recolocar la tira sin necesidad cortaría el desplazamiento en marcha.
    setMeasured((known) => (same(known.get(page) ?? sizes[page]) ? known : new Map(known).set(page, size)));
  }

  const scale = window.devicePixelRatio;
  const width = view ? columnWidth(fit, view[0], sizes) * zoom : 0;
  const layout = useMemo(
    () => stripLayout(pageCount, (page) => measured.get(page) ?? sizes[page], Math.max(1, Math.round(width)), gap, scale),
    [pageCount, measured, sizes, width, gap, scale],
  );

  const spot = useRef<Spot>(jump);
  /**
   * Lo que debe seguir en su sitio si cambian las medidas. Tras un salto es su destino: la
   * altura leída se calcularía con páginas cuyo tamaño aún se está suponiendo.
   */
  const anchor = useRef({ spot: jump as Spot, line: 0 });
  /** Altura a la que ha llevado el último salto: ese desplazamiento no es de quien lee. */
  const placedAt = useRef<number | null>(null);
  /** Tramo que se dibuja. Cambia a saltos de media ventana, no con cada punto. */
  const [band, setBand] = useState(0);
  const step = Math.max(200, (view?.[1] ?? 0) / 2);

  function report() {
    const stage = ref.current;
    if (!stage || !view) return;
    const { scrollTop, clientHeight } = stage;
    spot.current = spotAt(layout, scrollTop + clientHeight * READING_LINE);
    if (placedAt.current === null || Math.abs(scrollTop - placedAt.current) > 1) {
      placedAt.current = null;
      anchor.current = { spot: spot.current, line: READING_LINE };
    }
    setBand(Math.floor(scrollTop / step));
    onSpot(spot.current, scrollTop + clientHeight >= layout.total - END_PX, placedAt.current === null);
  }

  /** Coloca un punto de la tira en la línea de lectura. */
  const show = useEffectEvent((target: Spot, line: number) => {
    const stage = ref.current;
    if (!stage || !view) return;
    anchor.current = { spot: target, line };
    stage.scrollTo({ top: heightOf(layout, target) - stage.clientHeight * line, behavior: "instant" });
    placedAt.current = stage.scrollTop;
    report();
  });

  const ready = view !== null;
  // Un salto a una página la enseña desde arriba; al volver a un cómic, por donde se iba.
  useLayoutEffect(() => {
    if (ready) show(jump, jump.offset === 0 ? 0 : READING_LINE);
  }, [ready, jump]);
  // Al cambiar las medidas, lo que se estaba leyendo no se mueve.
  const placed = useRef(layout);
  useLayoutEffect(() => {
    if (placed.current === layout) return;
    placed.current = layout;
    show(anchor.current.spot, anchor.current.line);
  }, [layout]);

  useWheel(ref, onTurn, onZoom);
  const { moved, handlers } = useDragScroll();

  // Centrada, pero en un punto entero: entre dos, el dibujo se vería algo borroso.
  const side = Math.max(0, Math.round((((view?.[0] ?? 0) - layout.width) / 2) * scale) / scale);
  const from = band * step - step * 2;
  const to = band * step + (view?.[1] ?? 0) + step * 3;
  return (
    <div ref={ref} className="stage strip-stage" onScroll={report} {...handlers} {...pressHandlers(moved, onPress)}>
      <div className="strip" style={{ width: layout.width, height: layout.total, marginLeft: side }}>
        {view &&
          pagesBetween(layout, from, to).map((page) => (
            <StripPage
              key={page}
              page={page}
              load={load}
              width={layout.width}
              height={layout.heights[page] ?? 1}
              top={layout.tops[page] ?? 0}
              from={from}
              to={to}
              urgent={Math.abs(page - spot.current.page) < 2}
              marks={marks}
              onSize={(size) => measure(page, size)}
            />
          ))}
      </div>
    </div>
  );
}

function columnWidth(fit: StripFit, view: number, sizes: readonly (PageSize | null)[]): number {
  if (fit === "window") return view;
  if (fit === "comfort") return Math.min(view, COMFORT);
  const widths = sizes.flatMap((size) => (size ? [size[0]] : [])).sort((a, b) => a - b);
  return (widths[widths.length >> 1] ?? COMFORT) / window.devicePixelRatio;
}

interface PageProps {
  page: number;
  load: LoadPage;
  width: number;
  height: number;
  top: number;
  /** Tramo de la tira que se dibuja. */
  from: number;
  to: number;
  urgent: boolean;
  marks: readonly Mark[];
  onSize: (size: PageSize) => void;
}

function StripPage({ page, load, width, height, top, from, to, urgent, marks, onSize }: PageProps) {
  const [image, setImage] = useState<PageImage | "error" | null>(null);
  const sizeKnown = useEffectEvent(onSize);
  const isUrgent = useEffectEvent(() => urgent);

  useEffect(() => {
    const closing = new AbortController();
    let loaded: PageImage | null = null;
    load(page, isUrgent(), closing.signal).then(
      (next) => {
        if (closing.signal.aborted) return next.release();
        loaded = next;
        setImage(next);
        sizeKnown(next.size);
      },
      () => !closing.signal.aborted && setImage("error"),
    );
    return () => {
      closing.abort();
      loaded?.release();
      setImage(null);
    };
  }, [load, page]);

  const known = image !== null && image !== "error" ? image : null;
  const slices = known ? slicesOf(known.size, { width, height }, window.devicePixelRatio) : [];
  return (
    <div className="strip-page" data-page={page} role="img" aria-label={`Página ${page + 1}`} style={{ top, width, height }}>
      {image === "error" && (
        <p className="page-error" role="alert">
          No se pudo mostrar la página {page + 1}. Puede estar dañada; las demás siguen disponibles.
        </p>
      )}
      {known &&
        slices
          .filter((slice) => top + slice.top < to && top + slice.top + slice.height > from)
          .map((slice) => <StripSlice key={slice.rows[0]} image={known} slice={slice} width={width} />)}
      {known && <Marks marks={marks} page={page} drawn={known.drawn} />}
    </div>
  );
}

function StripSlice({ image, slice, width }: { image: PageImage; slice: Slice; width: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const painted = useRef(false);
  const [from, to] = slice.rows;
  const scale = window.devicePixelRatio;
  // Muy ampliada no se gana detalle: se estira lo dibujado.
  const pixels = Math.min(width * scale, image.size[0] * 2);
  const [columns, rows] = [Math.round(pixels), Math.max(1, Math.round((slice.height * pixels) / width))];

  useEffect(() => {
    let cancelled = false;
    const paint = async () => {
      const bitmap = await image.resize(columns, rows, true, [from, to]);
      if (cancelled || !canvas.current) return bitmap.close();
      canvas.current.width = columns;
      canvas.current.height = rows;
      canvas.current.getContext("bitmaprenderer")?.transferFromImageBitmap(bitmap);
      painted.current = true;
    };
    // Si falla un trozo, el resto de la tira sigue.
    const timer = window.setTimeout(() => void paint().catch(console.error), painted.current ? REPAINT_DELAY_MS : 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [image, from, to, columns, rows]);

  return <canvas ref={canvas} className="strip-slice" aria-hidden="true" style={{ top: slice.top, height: slice.height }} />;
}
