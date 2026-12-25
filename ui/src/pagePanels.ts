// Viñetas de una página. Busca las calles que las separan, rectas o inclinadas, aunque un
// globo o una letra las cruce. Trabaja con una copia pequeña y no conoce el navegador.

import { plainBorder, TOLERANCE, type Area, type Sample } from "./pageShape";

interface Point {
  x: number;
  y: number;
}
/** Trozo de página: un polígono sin entrantes, porque las calles pueden ir inclinadas. */
type Shape = Point[];
type Axis = "row" | "column";

/** Ancho de una calle, respecto al de la página. */
const MIN_GUTTER = 0.004;
const MAX_GUTTER = 0.08;
/** Lo más que se inclina una calle: unos 20 grados. */
const MAX_SLOPE = 0.36;
const SLOPE_STEP = 0.01;
const SLOPES = Math.round((2 * MAX_SLOPE) / SLOPE_STEP) + 1;
/** Parte de la calle que debe ser papel: el resto son globos y letras que la cruzan. */
const MOSTLY_PAPER = 0.86;
/** Parte de sus dos bordes que debe ser recta: los del dibujo no lo son. */
const STRAIGHT = 0.6;
/** Una viñeta más pequeña es un número de página o un detalle suelto. */
const MIN_SIDE = 0.08;
const MIN_PANEL = 0.015;
/** Entre todas deben ocupar esta parte del dibujo; si no, son letras de un título. */
const MIN_COVER = 0.6;
const MIN_DRAWN = 0.35;
const MAX_CUTS = 7;
/** Puntos que se miran a lo largo de una recta. */
const SAMPLES = 110;

/** Para un color de papel, cuánto hay desde cada punto hasta la tinta en cada sentido. */
class Paper {
  readonly up: Uint8Array;
  readonly down: Uint8Array;
  readonly left: Uint8Array;
  readonly right: Uint8Array;

  constructor({ data, width, height }: Sample, color: readonly number[]) {
    const [red = 0, green = 0, blue = 0] = color;
    const size = width * height;
    this.up = new Uint8Array(size);
    this.down = new Uint8Array(size);
    this.left = new Uint8Array(size);
    this.right = new Uint8Array(size);
    const next = (from: number | undefined) => Math.min(255, (from ?? 0) + 1);
    for (let at = 0; at < size; at++) {
      const pixel = at * 4;
      if (
        Math.abs((data[pixel] ?? 0) - red) > TOLERANCE ||
        Math.abs((data[pixel + 1] ?? 0) - green) > TOLERANCE ||
        Math.abs((data[pixel + 2] ?? 0) - blue) > TOLERANCE
      )
        continue;
      this.up[at] = next(at >= width ? this.up[at - width] : 0);
      this.left[at] = next(at % width > 0 ? this.left[at - 1] : 0);
    }
    for (let at = size - 1; at >= 0; at--) {
      if (this.up[at] === 0) continue;
      this.down[at] = next(at + width < size ? this.down[at + width] : 0);
      this.right[at] = next(at % width < width - 1 ? this.right[at + 1] : 0);
    }
  }
}

/** Recta que cruza un trozo: por filas, `y = start + slope · x`; por columnas, al revés. */
interface Line {
  axis: Axis;
  start: number;
  slope: number;
}
interface Cut extends Line {
  score: number;
  paper: Paper;
}

/** Posición de un punto a lo largo de la recta y a través de ella. */
const along = (axis: Axis, { x, y }: Point) => (axis === "row" ? x : y);
const across = (axis: Axis, { x, y }: Point) => (axis === "row" ? y : x);
const beyond = ({ axis, start, slope }: Line, point: Point) => across(axis, point) - start - slope * along(axis, point);

/** Principio y fin de la recta dentro de un trozo. */
function crossing(shape: Shape, line: Line): [number, number] | null {
  let first = Infinity;
  let last = -Infinity;
  shape.forEach((to, index) => {
    const from = shape.at(index - 1) ?? to;
    const [before, after] = [beyond(line, from), beyond(line, to)];
    if (before < 0 === after < 0) return;
    const at = along(line.axis, from) + ((along(line.axis, to) - along(line.axis, from)) * before) / (before - after);
    first = Math.min(first, at);
    last = Math.max(last, at);
  });
  return last > first ? [first, last] : null;
}

/** Parte de un trozo a un lado de la recta. */
function side(shape: Shape, line: Line, sign: 1 | -1): Shape {
  return shape.flatMap((to, index) => {
    const from = shape.at(index - 1) ?? to;
    const [before, after] = [beyond(line, from) * sign, beyond(line, to) * sign];
    const kept = after >= 0 ? [to] : [];
    if (before < 0 === after < 0) return kept;
    const part = before / (before - after);
    return [{ x: from.x + (to.x - from.x) * part, y: from.y + (to.y - from.y) * part }, ...kept];
  });
}

function boxOf(shape: Shape) {
  const [xs, ys] = [shape.map(({ x }) => x), shape.map(({ y }) => y)];
  return { left: Math.min(...xs), top: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys) };
}

const area = ({ left, top, right, bottom }: ReturnType<typeof boxOf>) => (right - left) * (bottom - top);

/** Parte de los valores que casi coinciden con el del medio. */
function sameness(values: number[]): number {
  const middle = [...values].sort((a, b) => a - b)[values.length >> 1] ?? 0;
  return values.filter((value) => Math.abs(value - middle) <= 2).length / values.length;
}

class Page {
  private readonly papers: Paper[];
  private readonly main: Paper;

  constructor(private readonly sample: Sample) {
    // El papel suele ser el del borde; pero también hay calles blancas o negras dentro.
    const border = plainBorder(sample);
    const colors = [border, [250, 250, 250], [5, 5, 5]].filter((color) => color !== null);
    const different = colors.filter((color, index) => index === 0 || !border || color.some((value, at) => Math.abs(value - (border[at] ?? 0)) > TOLERANCE));
    this.papers = different.map((color) => new Paper(sample, color));
    this.main = this.papers[0] as Paper;
  }

  /** Encoge un trozo hasta donde empieza el dibujo. */
  shrink(shape: Shape, paper = this.main): Shape {
    const { width, height } = this.sample;
    const box = boxOf(shape);
    const [left, top] = [Math.max(0, Math.floor(box.left)), Math.max(0, Math.floor(box.top))];
    const [right, bottom] = [Math.min(width, Math.ceil(box.right)), Math.min(height, Math.ceil(box.bottom))];
    const rows = new Uint32Array(height);
    const columns = new Uint32Array(width);
    for (let y = top; y < bottom; y++) {
      const span = crossing(shape, { axis: "row", start: y + 0.5, slope: 0 });
      if (!span) continue;
      for (let x = Math.max(0, Math.ceil(span[0] - 0.5)); x < Math.min(width, span[1] - 0.5); x++) {
        if (paper.up[y * width + x] !== 0) continue;
        rows[y] = (rows[y] ?? 0) + 1;
        columns[x] = (columns[x] ?? 0) + 1;
      }
    }
    const [speck, thin] = [(right - left) * 0.01, (bottom - top) * 0.01];
    const inside = { left, top, right, bottom };
    while (inside.top < inside.bottom && (rows[inside.top] ?? 0) <= speck) inside.top++;
    while (inside.bottom > inside.top && (rows[inside.bottom - 1] ?? 0) <= speck) inside.bottom--;
    while (inside.left < inside.right && (columns[inside.left] ?? 0) <= thin) inside.left++;
    while (inside.right > inside.left && (columns[inside.right - 1] ?? 0) <= thin) inside.right--;
    if (inside.right <= inside.left || inside.bottom <= inside.top) return [];
    let result = side(shape, { axis: "row", start: inside.top, slope: 0 }, 1);
    result = side(result, { axis: "row", start: inside.bottom, slope: 0 }, -1);
    result = side(result, { axis: "column", start: inside.left, slope: 0 }, 1);
    return side(result, { axis: "column", start: inside.right, slope: 0 }, -1);
  }

  /** Cuánto se parece una recta a una calle, de 0 a 1. Cero si no lo es. */
  private judge(shape: Shape, line: Line, paper: Paper): number {
    const span = crossing(shape, line);
    if (!span) return 0;
    const { width, height } = this.sample;
    const [first, last] = span;
    const length = last - first;
    const row = line.axis === "row";
    if (length < (row ? width : height) * MIN_SIDE) return 0;
    const [before, after] = row ? [paper.up, paper.down] : [paper.left, paper.right];
    const [least, most] = [Math.max(2, width * MIN_GUTTER), width * MAX_GUTTER];
    const count = Math.min(SAMPLES, Math.floor(length / 2));
    // Un salto que no recorre la recta en orden descarta antes las que no son calles.
    const jump = count % 7 === 0 ? 5 : 7;
    const allowed = Math.floor(count * (1 - MOSTLY_PAPER));
    const edges: [number[], number[]] = [[], []];
    let missed = 0;
    let bounded = 0;
    for (let step = 0; step < count; step++) {
      const at = first + (((step * jump) % count) + 0.5) * (length / count);
      const [t, c] = [Math.floor(at), Math.floor(line.start + line.slope * at)];
      const point = row ? c * width + t : t * width + c;
      const [back, ahead] = [before[point] ?? 0, after[point] ?? 0];
      if (back + ahead - 1 < least) {
        if (++missed > allowed) return 0;
        continue;
      }
      if (back + ahead > most) continue;
      bounded++;
      // Con la calle inclinada, sus bordes se alejan de un punto entero en su misma medida.
      const rest = line.start + line.slope * at - c;
      edges[0].push(back + rest);
      edges[1].push(ahead - rest);
    }
    if (bounded < count * STRAIGHT) return 0;
    const straight = [sameness(edges[0]), sameness(edges[1])].map((part) => (part * bounded) / count);
    if (Math.max(...straight) < STRAIGHT || Math.min(...straight) < STRAIGHT / 2) return 0;
    return ((count - missed) / count) * 0.6 + ((straight[0] ?? 0) + (straight[1] ?? 0)) * 0.2 - Math.abs(line.slope) * 0.05;
  }

  /**
   * Rectas que pueden ser una calle. Cada punto que está entre dos bordes cercanos vota por
   * todas las que pasan por él: así no hace falta recorrerlas una a una.
   */
  private candidates(shape: Shape, axis: Axis, paper: Paper): Line[] {
    const { width, height } = this.sample;
    const { left, top, right, bottom } = boxOf(shape);
    const row = axis === "row";
    const [first, last, from, to] = row ? [left, right, top, bottom] : [top, bottom, left, right];
    const [limit, breadth] = row ? [width, height] : [height, width];
    const [before, after] = row ? [paper.up, paper.down] : [paper.left, paper.right];
    const [least, most] = [Math.max(2, width * MIN_GUTTER), width * MAX_GUTTER];
    const middle = (first + last) / 2;
    const step = Math.max(2, Math.floor((last - first) / SAMPLES));
    const size = Math.ceil(to - from) + 1;
    const votes = new Uint16Array(SLOPES * size);
    const shifts = new Int32Array(SLOPES);
    let looked = 0;
    for (let t = Math.floor(first + step / 2); t < Math.min(last, limit); t += step) {
      looked++;
      const span = crossing(shape, { axis: row ? "column" : "row", start: t + 0.5, slope: 0 });
      if (!span) continue;
      for (let index = 0; index < SLOPES; index++) {
        shifts[index] = Math.floor(0.5 - (index * SLOPE_STEP - MAX_SLOPE) * (t + 0.5 - middle) - from);
      }
      for (let c = Math.max(0, Math.floor(span[0])); c < Math.min(breadth, span[1]); c++) {
        const point = row ? c * width + t : t * width + c;
        const thickness = (before[point] ?? 0) + (after[point] ?? 0);
        if (thickness - 1 < least || thickness > most) continue;
        for (let index = 0; index < SLOPES; index++) {
          const at = c + (shifts[index] ?? 0);
          if (at >= 0 && at < size) votes[index * size + at] = (votes[index * size + at] ?? 0) + 1;
        }
      }
    }
    const margin = breadth * MIN_SIDE * 0.6;
    const lines: Line[] = [];
    for (let at = Math.ceil(margin); at < size - margin; at++) {
      for (let index = 0; index < SLOPES; index++) {
        if ((votes[index * size + at] ?? 0) < looked * STRAIGHT * 0.6) continue;
        const slope = index * SLOPE_STEP - MAX_SLOPE;
        lines.push({ axis, slope, start: from + at + 0.5 - slope * middle });
      }
    }
    return lines;
  }

  /** La mejor calle de un trozo en un sentido. */
  private gutter(shape: Shape, axis: Axis): Cut | null {
    let best: Cut | null = null;
    for (const paper of this.papers) {
      for (const line of this.candidates(shape, axis, paper)) {
        const score = this.judge(shape, line, paper);
        if (score > (best?.score ?? 0)) best = { ...line, score, paper };
      }
    }
    return best;
  }

  private isPanel(shape: Shape): boolean {
    if (shape.length < 3) return false;
    const { left, top, right, bottom } = boxOf(shape);
    const [width, height] = [(right - left) / this.sample.width, (bottom - top) / this.sample.height];
    return width >= MIN_SIDE && height >= MIN_SIDE && width * height >= MIN_PANEL;
  }

  /** Corta un trozo por sus calles, primero en filas y luego en columnas. */
  cut(whole: Shape, rightToLeft: boolean, depth = 0): Shape[] {
    if (!this.isPanel(whole)) return [];
    if (depth === MAX_CUTS) return [whole];
    const best = this.gutter(whole, "row") ?? this.gutter(whole, "column");
    if (!best) return [whole];
    const pieces = ([-1, 1] as const).map((sign) => this.shrink(side(whole, best, sign), best.paper));
    if (best.axis === "column" && rightToLeft) pieces.reverse();
    return pieces.flatMap((piece) => this.cut(piece, rightToLeft, depth + 1));
  }

  panels(rightToLeft: boolean): Area[] {
    const { width, height } = this.sample;
    const whole = [{ x: 0, y: 0 }, { x: width, y: 0 }, { x: width, y: height }, { x: 0, y: height }];
    const inside = this.shrink(whole);
    // Si apenas queda nada, lo que parecía papel era el fondo del propio dibujo.
    const drawn = inside.length > 2 && area(boxOf(inside)) > width * height * MIN_DRAWN ? inside : whole;
    const panels = this.cut(drawn, rightToLeft).map(boxOf);
    const covered = panels.reduce((sum, panel) => sum + area(panel), 0);
    if (panels.length < 2 || covered < area(boxOf(drawn)) * MIN_COVER) return [];
    return panels.map(({ left, top, right, bottom }) => ({
      x: left / width,
      y: top / height,
      width: (right - left) / width,
      height: (bottom - top) / height,
    }));
  }
}

/**
 * Viñetas de una página, en orden de lectura. Vacío si no se distinguen: una sola
 * ilustración, viñetas sin calle entre ellas…
 */
export function panelsOf(sample: Sample, rightToLeft: boolean): Area[] {
  return new Page(sample).panels(rightToLeft);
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
