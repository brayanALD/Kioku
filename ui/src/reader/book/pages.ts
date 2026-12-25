// Qué página va en cada cara del libro.
import type { PageSize } from "../../engine";

export type Crop = readonly [start: number, width: number];

/** Cara de una hoja. Una página apaisada ocupa las dos: cada cara enseña su mitad. */
export interface Face {
  /** `null` es papel en blanco. */
  page: number | null;
  part: "whole" | "left" | "right";
  /** Comienzo y ancho, de 0 a 1, de lo que se ve de la imagen, si no es justo la mitad. */
  crop?: Crop;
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

/** Páginas que se miran para saber cómo es el resto. */
const NEARBY = 4;
// Parte de una cubierta desplegada que ocupa la tapa. Son las cuentas de `front_of`
// (`crates/imaging`): la portada de la biblioteca y el libro cerrado deben coincidir.
/** Tapa, lomo y contratapa: la tapa llega hasta el borde. */
const JACKET = { min: 0.38, max: 0.6 };
/** Con sus dos solapas: la tapa está pegada al lomo, que cae en el centro. */
const WITH_FLAPS = { min: 0.22, max: 0.32 };
const HALF_SPINE = 0.022;

/**
 * Libro cerrado, si su primera página es la cubierta desplegada: contratapa, lomo y tapa en una
 * sola imagen. Se ve solo la tapa, que en un manga está a la izquierda del lomo.
 */
export function closedCover(sizes: readonly (PageSize | null)[], rightToLeft: boolean): Opening | null {
  const [cover, ...others] = sizes;
  const next = others.slice(0, NEARBY).filter((size) => size !== null);
  const upright = next.filter((size) => !isWide(size));
  const height = usualHeight(upright);
  // En un álbum apaisado, la portada también lo es.
  if (!cover || height === null || upright.length * 2 <= next.length) return null;
  const width = cover[1] / height / cover[0];
  const within = ({ min, max }: { min: number; max: number }) => width >= min && width <= max;
  if (!within(JACKET) && !within(WITH_FLAPS)) return null;
  const start = within(JACKET) ? 0 : 0.5 - HALF_SPINE - width;
  const crop: Crop = [rightToLeft ? start : 1 - start - width, width];
  const front: Face = { page: 0, part: rightToLeft ? "left" : "right", crop };
  return rightToLeft ? { left: front, right: null } : { left: null, right: front };
}

export const pagesOf = (opening: Opening | undefined): number[] =>
  opening ? [...new Set([opening.left?.page, opening.right?.page].filter((page) => typeof page === "number"))] : [];

/** Alto de las páginas respecto a su ancho: el de en medio, sin contar las apaisadas. */
export function usualHeight(sizes: readonly (PageSize | null)[]): number | null {
  const heights = sizes.flatMap((size) => (size && !isWide(size) ? [size[1] / size[0]] : [])).sort((a, b) => a - b);
  return heights[Math.floor(heights.length / 2)] ?? null;
}

/** Lo que una cara enseña de su imagen. */
export const cropOf = ({ part, crop }: Pick<Face, "part" | "crop">): Crop =>
  crop ?? (part === "whole" ? [0, 1] : part === "left" ? [0, 0.5] : [0.5, 0.5]);

/** Zona de la cara que ocupa la imagen, de 0 a 1: x, y, ancho y alto. */
export type Area = [x: number, y: number, width: number, height: number];

/** Diferencia de proporción que se estira en lugar de dejar márgenes. */
const STRETCH = 0.06;

export function imageArea(size: PageSize, face: Pick<Face, "part" | "crop">, pageHeight: number): Area {
  const height = size[1] / (size[0] * cropOf(face)[1]);
  const ratio = height / pageHeight;
  if (Math.abs(ratio - 1) < STRETCH) return [0, 0, 1, 1];
  if (ratio > 1) return [(1 - 1 / ratio) / 2, 0, 1 / ratio, 1];
  // Las dos mitades de una apaisada deben quedar a la misma altura.
  return [0, (1 - ratio) / 2, 1, ratio];
}
