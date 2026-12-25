// Forma de una página: dónde está el dibujo y dónde sus viñetas. Trabaja con una copia
// pequeña de la imagen y no conoce ni el navegador ni React.

/** Zona de una página, en partes de 0 a 1. */
export interface Area {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const WHOLE: Area = { x: 0, y: 0, width: 1, height: 1 };

/** Copia reducida: cuatro bytes por punto. */
export interface Sample {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

/** Diferencia con el color del papel a partir de la cual hay tinta. */
const TOLERANCE = 30;
/** Parte del borde que debe tener el mismo color para considerarlo papel. */
const PLAIN_BORDER = 0.55;

/** Zona en puntos de la copia; `right` y `bottom` quedan fuera. */
interface Region {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Cuenta la tinta de cualquier zona sin volver a recorrerla. */
class Ink {
  private readonly sums: Uint32Array;

  constructor(
    { data, width, height }: Sample,
    paper: readonly number[],
  ) {
    this.stride = width + 1;
    this.sums = new Uint32Array(this.stride * (height + 1));
    for (let y = 0; y < height; y++) {
      let row = 0;
      for (let x = 0; x < width; x++) {
        const at = (y * width + x) * 4;
        const difference = Math.max(
          Math.abs((data[at] ?? 0) - (paper[0] ?? 0)),
          Math.abs((data[at + 1] ?? 0) - (paper[1] ?? 0)),
          Math.abs((data[at + 2] ?? 0) - (paper[2] ?? 0)),
        );
        if (difference > TOLERANCE) row++;
        this.sums[(y + 1) * this.stride + x + 1] = (this.sums[y * this.stride + x + 1] ?? 0) + row;
      }
    }
  }
  private readonly stride: number;

  count({ left, top, right, bottom }: Region): number {
    const at = (x: number, y: number) => this.sums[y * this.stride + x] ?? 0;
    return at(right, bottom) - at(left, bottom) - at(right, top) + at(left, top);
  }

  /** La fila o columna `index` de una zona no tiene más que alguna mota. */
  isEmpty(region: Region, axis: "row" | "column", index: number): boolean {
    const line = axis === "row" ? { ...region, top: index, bottom: index + 1 } : { ...region, left: index, right: index + 1 };
    const length = axis === "row" ? region.right - region.left : region.bottom - region.top;
    return this.count(line) <= Math.floor(length * 0.004);
  }
}

/** Color del papel: el más habitual del borde, o `null` si el dibujo llega hasta él. */
function paperOf({ data, width, height }: Sample): number[] | null {
  const border: number[] = [];
  for (let x = 0; x < width; x++) border.push(x, (height - 1) * width + x);
  for (let y = 0; y < height; y++) border.push(y * width, y * width + width - 1);
  const color = [0, 1, 2].map((channel) => {
    const values = border.map((point) => data[point * 4 + channel] ?? 0).sort((a, b) => a - b);
    return values[values.length >> 1] ?? 0;
  });
  const plain = border.filter((point) =>
    color.every((value, channel) => Math.abs((data[point * 4 + channel] ?? 0) - value) <= TOLERANCE),
  );
  return plain.length >= border.length * PLAIN_BORDER ? color : null;
}

/** Encoge una zona hasta donde empieza la tinta. */
function shrink(ink: Ink, region: Region): Region | null {
  const { ...inside } = region;
  while (inside.top < inside.bottom && ink.isEmpty(inside, "row", inside.top)) inside.top++;
  while (inside.bottom > inside.top && ink.isEmpty(inside, "row", inside.bottom - 1)) inside.bottom--;
  while (inside.left < inside.right && ink.isEmpty(inside, "column", inside.left)) inside.left++;
  while (inside.right > inside.left && ink.isEmpty(inside, "column", inside.right - 1)) inside.right--;
  return inside.right > inside.left && inside.bottom > inside.top ? inside : null;
}

const toArea = ({ left, top, right, bottom }: Region, { width, height }: Sample): Area => ({
  x: left / width,
  y: top / height,
  width: (right - left) / width,
  height: (bottom - top) / height,
});

/** Lo más que se recorta de cada lado: más allá, el blanco puede ser parte del dibujo. */
const MAX_TRIM = 0.25;
/** Aire que se deja alrededor. */
const BREATHING = 0.008;
/** Por menos no merece la pena, y las páginas bailarían de tamaño. */
const MIN_TRIM = 0.03;

/** Papel claro, aunque amarillee, o negro. Un color vivo es el fondo de un dibujo. */
function looksLikePaper(color: readonly number[]): boolean {
  const [darkest, lightest] = [Math.min(...color), Math.max(...color)];
  return lightest - darkest < 70 && (darkest > 140 || lightest < 50);
}

/** Zona de la página sin sus márgenes vacíos. Entera si no se distinguen bien. */
export function withoutMargins(sample: Sample): Area {
  const paper = paperOf(sample);
  if (!paper || !looksLikePaper(paper)) return WHOLE;
  const all = { left: 0, top: 0, right: sample.width, bottom: sample.height };
  const drawn = shrink(new Ink(sample, paper), all);
  // Una página en blanco se queda como está.
  if (!drawn) return WHOLE;
  const { x, y, width, height } = toArea(drawn, sample);
  const start = (at: number) => Math.min(Math.max(at - BREATHING, 0), MAX_TRIM);
  const end = (at: number) => Math.max(Math.min(at + BREATHING, 1), 1 - MAX_TRIM);
  const [left, top, right, bottom] = [start(x), start(y), end(x + width), end(y + height)];
  if (left + 1 - right < MIN_TRIM && top + 1 - bottom < MIN_TRIM) return WHOLE;
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** Separación mínima entre viñetas, respecto a la página. */
const GUTTER = 0.006;
/** Una viñeta más pequeña es un número de página o un detalle suelto. */
const MIN_SIDE = 0.08;
const MIN_PANEL = 0.015;
const MAX_CUTS = 5;

/**
 * Viñetas de una página, en orden de lectura. Corta por las calles vacías, primero en
 * filas y luego en columnas, y repite dentro de cada trozo.
 *
 * Vacío si no se distinguen: una sola ilustración, viñetas sin calle entre ellas…
 */
export function panelsOf(sample: Sample, rightToLeft: boolean): Area[] {
  const paper = paperOf(sample);
  if (!paper) return [];
  const ink = new Ink(sample, paper);

  function split(region: Region, axis: "row" | "column"): Region[] {
    const [start, end, page] =
      axis === "row" ? [region.top, region.bottom, sample.height] : [region.left, region.right, sample.width];
    const pieces: Region[] = [];
    const add = (from: number, to: number) => {
      if (to > from) pieces.push(axis === "row" ? { ...region, top: from, bottom: to } : { ...region, left: from, right: to });
    };
    let from = start;
    let empty = 0;
    for (let index = start; index < end; index++) {
      if (ink.isEmpty(region, axis, index)) {
        empty++;
        continue;
      }
      if (empty >= Math.max(2, page * GUTTER)) {
        add(from, index - empty);
        from = index;
      }
      empty = 0;
    }
    add(from, end);
    return pieces;
  }

  function cut(region: Region, depth: number): Region[] {
    const drawn = shrink(ink, region);
    if (!drawn) return [];
    if (depth === MAX_CUTS) return [drawn];
    const rows = split(drawn, "row");
    if (rows.length > 1) return rows.flatMap((row) => cut(row, depth + 1));
    const columns = split(drawn, "column");
    if (columns.length < 2) return [drawn];
    if (rightToLeft) columns.reverse();
    return columns.flatMap((column) => cut(column, depth + 1));
  }

  const panels = cut({ left: 0, top: 0, right: sample.width, bottom: sample.height }, 0)
    .map((region) => toArea(region, sample))
    .filter(({ width, height }) => width >= MIN_SIDE && height >= MIN_SIDE && width * height >= MIN_PANEL);
  return panels.length > 1 ? panels : [];
}

/** Viñeta que contiene un punto o, si cae en una calle, la más cercana. */
export function panelAt(panels: readonly Area[], x: number, y: number): number {
  const away = ({ x: left, y: top, width, height }: Area) =>
    Math.hypot(Math.max(left - x, 0, x - left - width), Math.max(top - y, 0, y - top - height));
  return panels.reduce((best, panel, index) => {
    const known = panels[best];
    return known && away(known) <= away(panel) ? best : index;
  }, 0);
}
