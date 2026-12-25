// Qué página va en cada cara del libro.
import type { PageSize } from "../../engine";

/** Cara de una hoja. Una página apaisada ocupa las dos: cada cara enseña su mitad. */
export interface Face {
  /** `null` es papel en blanco. */
  page: number | null;
  part: "whole" | "left" | "right";
}

/** Libro abierto por un sitio. `null` es que a ese lado no hay hojas. */
export interface Opening {
  left: Face | null;
  right: Face | null;
}

export const isWide = (size: PageSize | null | undefined) => !!size && size[0] > size[1];

/** Traduce las parejas de lectura a un libro que se abre hacia un lado u otro. */
export function openings(
  spreads: readonly (readonly number[])[],
  sizes: readonly (PageSize | null)[],
  rightToLeft: boolean,
): Opening[] {
  const whole = (page: number | null): Face => ({ page, part: "whole" });
  return spreads.map((spread, index) => {
    const [first = 0, second] = spread;
    if (second === undefined && isWide(sizes[first])) {
      return { left: { page: first, part: "left" }, right: { page: first, part: "right" } };
    }
    // `before` es el lado por el que se empieza a leer.
    let before: Face | null = whole(first);
    let after: Face | null = second === undefined ? whole(null) : whole(second);
    if (second === undefined && index === 0) [before, after] = [null, whole(first)];
    else if (second === undefined && index === spreads.length - 1) after = null;
    return rightToLeft ? { left: after, right: before } : { left: before, right: after };
  });
}

export const pagesOf = (opening: Opening | undefined): number[] =>
  opening ? [...new Set([opening.left?.page, opening.right?.page].filter((page) => typeof page === "number"))] : [];

/** Alto de las páginas respecto a su ancho: el de en medio, sin contar las apaisadas. */
export function usualHeight(sizes: readonly (PageSize | null)[]): number | null {
  const heights = sizes.flatMap((size) => (size && !isWide(size) ? [size[1] / size[0]] : [])).sort((a, b) => a - b);
  return heights[Math.floor(heights.length / 2)] ?? null;
}

/** Zona de la cara que ocupa la imagen, de 0 a 1: x, y, ancho y alto. */
export type Area = [x: number, y: number, width: number, height: number];

/** Diferencia de proporción que se estira en lugar de dejar márgenes. */
const STRETCH = 0.06;

export function imageArea(size: PageSize, part: Face["part"], pageHeight: number): Area {
  const height = size[1] / (part === "whole" ? size[0] : size[0] / 2);
  const ratio = height / pageHeight;
  if (Math.abs(ratio - 1) < STRETCH) return [0, 0, 1, 1];
  if (ratio > 1) return [(1 - 1 / ratio) / 2, 0, 1 / ratio, 1];
  // Las dos mitades de una apaisada deben quedar a la misma altura.
  return [0, (1 - ratio) / 2, 1, ratio];
}
