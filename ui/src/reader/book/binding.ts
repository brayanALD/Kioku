// Encuadernación: lo grueso que es el bloque de hojas y cuánto asoman el canto y la tapa.

/** Capas que forman el canto de las hojas. */
export const LAYERS = 9;
/** Lo que asoma el canto entero: poco en una grapa, más en un tomo. */
const FORE_EDGE = { thin: 0.014, thick: 0.03 };
/** Grosor de las hojas: el de una grapa, lo que suma cada página y el mayor que se dibuja. */
const BLOCK = { thin: 0.022, page: 0.00028, thick: 0.12 };
export const BOARD = 0.014;
/** Lo que sobresale la tapa por fuera, y arriba y abajo. Con más, no cabría en la pantalla. */
const COVER_EDGE = { side: 0.042, ends: 0.03 };
const SPINE = 0.045;

/** Medidas del libro. Las anchuras cuentan desde el lomo, y una página mide 1. */
export interface Binding {
  /** Profundidad del bloque de hojas, y de la cara de la tapa que se ve. */
  block: number;
  beneath: number;
  /** Profundidad y ancho de una capa del canto. `used`: cuánto queda de ella, de 0 a 1. */
  layer: (index: number, used: number) => { depth: number; width: number };
  /** Ancho de la tapa que asoma bajo una página, y el de un lado del que solo se ve el lomo. */
  board: number;
  spine: number;
  /** Mitad del alto de la tapa. */
  halfHeight: number;
}

/**
 * Lo que está más abajo se ve más pequeño, y en un tomo grueso las páginas taparían el canto y
 * la tapa. Por eso cada capa sobresale además lo que le quita la distancia, como las hojas de
 * un libro grueso al abrirse en abanico.
 */
export function binding(pageCount: number, pageHeight: number, distance: number): Binding {
  const block = Math.min(BLOCK.thin + pageCount * BLOCK.page, BLOCK.thick);
  const beneath = block + BOARD * 0.3;
  const thickness = (block - BLOCK.thin) / (BLOCK.thick - BLOCK.thin);
  const foreEdge = FORE_EDGE.thin + (FORE_EDGE.thick - FORE_EDGE.thin) * thickness;
  const fan = (depth: number) => 1 + depth / distance;
  return {
    block,
    beneath,
    layer(index, used) {
      const depth = (index / LAYERS) * block;
      return { depth, width: fan(depth) * (1 + (index / LAYERS) * foreEdge * used) };
    },
    board: fan(beneath) * (1 + COVER_EDGE.side),
    spine: fan(beneath) * SPINE,
    halfHeight: fan(beneath) * (pageHeight / 2 + COVER_EDGE.ends),
  };
}
