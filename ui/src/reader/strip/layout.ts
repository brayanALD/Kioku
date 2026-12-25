// Medidas de la tira vertical: dónde cae cada página y en qué trozos se dibuja. No conoce
// React.
import type { PageSize } from "../../engine";

export interface StripLayout {
  width: number;
  tops: number[];
  heights: number[];
  total: number;
}

/** Punto de la tira: una página y la parte de ella que queda por encima, de 0 a 1. */
export interface Spot {
  page: number;
  offset: number;
}

/** Alto respecto al ancho que se supone mientras no se conoce ninguna página. */
const USUAL_RATIO = 1.5;

/**
 * Apila las páginas, todas igual de anchas. Las de tamaño desconocido se suponen como la
 * mayoría; al conocerlas, la tira se recoloca.
 *
 * `scale` son los puntos de pantalla por píxel. Los bordes caen siempre en uno entero: si
 * no, se notaría la unión entre dos páginas seguidas.
 */
export function stripLayout(
  count: number,
  sizeOf: (page: number) => PageSize | null | undefined,
  width: number,
  gap: number,
  scale: number,
): StripLayout {
  const snap = (length: number) => Math.round(length * scale) / scale;
  const sizes = Array.from({ length: count }, (_, page) => sizeOf(page));
  const ratios = sizes.flatMap((size) => (size ? [size[1] / size[0]] : [])).sort((a, b) => a - b);
  const usual = ratios[ratios.length >> 1] ?? USUAL_RATIO;
  const heights = sizes.map((size) => Math.max(1, snap(width * (size ? size[1] / size[0] : usual))));
  let top = 0;
  const tops = heights.map((height) => {
    const own = top;
    top += height + snap(gap);
    return own;
  });
  return { width, tops, heights, total: Math.max(0, top - snap(gap)) };
}

/** Página que ocupa una altura. La separación cuenta como el final de la de arriba. */
export function pageAt({ tops }: StripLayout, y: number): number {
  let [low, high] = [0, tops.length - 1];
  while (low < high) {
    const middle = (low + high + 1) >> 1;
    if ((tops[middle] ?? 0) <= y) low = middle;
    else high = middle - 1;
  }
  return Math.max(0, low);
}

export function spotAt(layout: StripLayout, y: number): Spot {
  const page = pageAt(layout, y);
  const into = (y - (layout.tops[page] ?? 0)) / (layout.heights[page] ?? 1);
  return { page, offset: Math.min(Math.max(into, 0), 1) };
}

export const heightOf = ({ tops, heights }: StripLayout, { page, offset }: Spot): number =>
  (tops[page] ?? 0) + offset * (heights[page] ?? 0);

/** Páginas que asoman entre dos alturas. */
export function pagesBetween(layout: StripLayout, from: number, to: number): number[] {
  const first = pageAt(layout, Math.max(0, from));
  const last = pageAt(layout, Math.max(0, to));
  return Array.from({ length: last - first + 1 }, (_, index) => first + index);
}

/** Alto de un trozo respecto al ancho de la página. */
const SLICE_RATIO = 0.75;

/** Trozo de una página: filas de la imagen y sitio que ocupan en pantalla. */
export interface Slice {
  rows: readonly [from: number, to: number];
  top: number;
  height: number;
}

/**
 * Divide una página en trozos. Una tira de 800 × 9000 dibujada de una vez ocuparía decenas
 * de megas, y las tarjetas gráficas no admiten imágenes tan altas.
 *
 * Los bordes caen en puntos enteros de la pantalla: así no se nota la unión.
 */
export function slicesOf([width, height]: PageSize, shown: { width: number; height: number }, scale: number): Slice[] {
  const rows = Math.max(1, Math.round(width * SLICE_RATIO));
  const snap = (row: number) => Math.round((row / height) * shown.height * scale) / scale;
  // El último, si es muy corto, se une al anterior.
  const count = Math.max(1, Math.round(height / rows));
  return Array.from({ length: count }, (_, index) => {
    const from = index * rows;
    const to = index === count - 1 ? height : from + rows;
    return { rows: [from, to], top: snap(from), height: snap(to) - snap(from) };
  });
}
