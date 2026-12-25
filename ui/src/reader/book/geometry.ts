// Forma de las hojas y cámara. Una página mide 1 de ancho y el lomo está en x = 0;
// la z crece hacia quien lee.

/** Tramos en los que se divide el ancho de una hoja. */
export const SEGMENTS = 32;

/** Corte horizontal de una hoja: x, z y normal (x, z) de cada punto, desde el lomo. */
export type Profile = Float32Array;

interface Bend {
  /** Ángulo respecto a la mesa: 0 tumbada a la derecha, π a la izquierda. */
  angle?: number;
  /** Curva a lo largo de la hoja. */
  bend?: number;
  /** Curva junto al lomo. */
  spine?: number;
  /** Altura sobre la mesa, que nunca se atraviesa. */
  base?: number;
  width?: number;
}

/** Suma tramos rectos cuyo ángulo cambia poco a poco: la hoja se dobla sin estirarse. */
export function sheet({ angle = 0, bend = 0, spine = 0, base = 0, width = 1 }: Bend): Profile {
  const points = new Float32Array((SEGMENTS + 1) * 4);
  let x = 0;
  let z = base;
  for (let index = 0; index <= SEGMENTS; index++) {
    const at = index / SEGMENTS;
    const slope = angle + bend * Math.sin(at * Math.PI * 0.9) * (1 - at * 0.35) + spine * Math.exp(-at * 9);
    if (index > 0) {
      x += (Math.cos(slope) * width) / SEGMENTS;
      z += (Math.sin(slope) * width) / SEGMENTS;
    }
    points.set([x, Math.max(z, base), -Math.sin(slope), Math.cos(slope)], index * 4);
  }
  return points;
}

/** La misma hoja al otro lado del lomo. */
export function mirrored(profile: Profile): Profile {
  const points = new Float32Array(profile);
  for (let index = 0; index < points.length; index += 4) {
    points[index] = -(points[index] ?? 0);
    points[index + 2] = -(points[index + 2] ?? 0);
  }
  return points;
}

/**
 * Hoja a medio girar: sus bordes inferior y superior. `turned` va de 0 (tumbada a la
 * derecha) a 1 (a la izquierda); `twist`, de -1 a 1, adelanta un borde al otro.
 */
export function turningSheet(turned: number, twist: number, curve: number): { bottom: Profile; top: Profile } {
  const lift = Math.sin(turned * Math.PI);
  const angle = turned * Math.PI;
  const lead = lift * 0.34 * twist * curve;
  const edge = (offset: number) =>
    sheet({
      angle: Math.min(Math.max(angle + offset, 0), Math.PI),
      bend: -0.9 * lift * curve,
      spine: 0.5 * (1 - 2 * turned) * curve,
      base: 0.006,
    });
  return { bottom: edge(-lead), top: edge(lead) };
}

/**
 * Cuánto tapa una hoja a cada lado del lomo. Al abrir la portada, la tapa del otro lado
 * asoma solo hasta ahí: nunca se la ve aparecer.
 */
export function leafReach({ bottom, top }: { bottom: Profile; top: Profile }): [left: number, right: number] {
  const [a = 0, b = 0] = [bottom[SEGMENTS * 4], top[SEGMENTS * 4]];
  return [Math.max(0, Math.min(-a, -b)), Math.max(0, Math.min(a, b))];
}

export const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2);

/** Matriz de 4 × 4 por columnas, como la espera WebGL. */
export type Matrix = Float32Array;

function multiply(a: Matrix, b: Matrix): Matrix {
  const result = new Float32Array(16);
  for (let column = 0; column < 4; column++) {
    for (let row = 0; row < 4; row++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) sum += (a[k * 4 + row] ?? 0) * (b[column * 4 + k] ?? 0);
      result[column * 4 + row] = sum;
    }
  }
  return result;
}

/** Mitad del ángulo de visión, en radianes: poco, para no deformar las páginas. */
const HALF_VIEW = 0.3;
const FOCAL = 1 / Math.tan(HALF_VIEW);
const NEAR = 0.2;
const FAR = 60;
/** Parte de la pantalla que ocupa el libro abierto. */
const FILL = 0.955;

export interface Framing {
  /** Ancho entre alto de la zona de lectura, sin la parte reservada. */
  viewRatio: number;
  /** Parte del ancho, de 0 a 1, que ocupa el panel a la derecha. */
  reserved?: number;
  /** Alto de una página respecto a su ancho. */
  pageHeight: number;
  /** Grados. */
  tilt: number;
  /** Cuánto se ve de cada lado, de 0 a 1: un libro cerrado solo ocupa uno. */
  left: number;
  right: number;
  zoom?: number;
  /** Desplazamiento en mitades de pantalla. */
  pan?: readonly [x: number, y: number];
}

/** Última distancia calculada: mientras gira una hoja, el encuadre no cambia. */
let lastFit = { key: "", distance: 0 };

type View = Pick<Framing, "viewRatio" | "pageHeight" | "tilt">;

/** Vista desde esa distancia. */
function seenFrom(distance: number, { viewRatio, tilt }: View): Matrix {
  const turn = (tilt * Math.PI) / 180;
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  const projection = new Float32Array(16);
  projection[0] = FOCAL / viewRatio;
  projection[5] = FOCAL;
  projection[10] = (FAR + NEAR) / (NEAR - FAR);
  projection[11] = -1;
  projection[14] = (2 * FAR * NEAR) / (NEAR - FAR);
  // El borde superior se aleja al inclinar el libro.
  const view = new Float32Array([1, 0, 0, 0, 0, cos, -sin, 0, 0, sin, cos, 0, 0, 0, -distance, 1]);
  return multiply(projection, view);
}

/** Zona de la pantalla que ocupan las páginas entre dos puntos del ancho. */
function bounds(matrix: Matrix, pageHeight: number, from: number, to: number) {
  const corners = [from, to].flatMap((x) => [-pageHeight / 2, pageHeight / 2].map((y) => project(matrix, [x, y, 0])));
  const [xs, ys] = [corners.map(([x]) => x), corners.map(([, y]) => y)];
  return { left: Math.min(...xs), right: Math.max(...xs), bottom: Math.min(...ys), top: Math.max(...ys) };
}

/**
 * Distancia de la cámara a las páginas para que quepa el libro abierto. Es la misma con él
 * cerrado: al abrir la portada, el tamaño no cambia.
 */
export function viewDistance(view: View): number {
  const { viewRatio, pageHeight, tilt } = view;
  const key = `${viewRatio} ${pageHeight} ${tilt}`;
  if (lastFit.key !== key) {
    let [near, far] = [1, 60];
    for (let step = 0; step < 40; step++) {
      const distance = (near + far) / 2;
      const box = bounds(seenFrom(distance, view), pageHeight, -1, 1);
      const fits = box.right - box.left <= 2 * FILL && box.top - box.bottom <= 2 * FILL;
      if (fits) far = distance;
      else near = distance;
    }
    lastFit = { key, distance: far };
  }
  return lastFit.distance;
}

/** Matriz de la cámara, con el libro centrado y tan grande como quepa. */
export function camera(framing: Framing): Matrix {
  const { reserved = 0, pageHeight, left, right, zoom = 1, pan = [0, 0] } = framing;
  const matrix = seenFrom(viewDistance(framing), framing);
  const box = bounds(matrix, pageHeight, -left, right);
  const move = new Float32Array([zoom, 0, 0, 0, 0, zoom, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  move[12] = pan[0] - (zoom * (box.left + box.right)) / 2;
  move[13] = pan[1] - (zoom * (box.bottom + box.top)) / 2;
  // La mesa llega hasta el borde; el libro se queda en la parte libre.
  const place = new Float32Array([1 - reserved, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -reserved, 0, 0, 1]);
  return multiply(place, multiply(move, matrix));
}

/** Lugar de un punto en la pantalla, de -1 a 1 en cada eje. */
export function project(matrix: Matrix, [x, y, z]: readonly [number, number, number]): [number, number] {
  const row = (index: number) =>
    (matrix[index] ?? 0) * x + (matrix[index + 4] ?? 0) * y + (matrix[index + 8] ?? 0) * z + (matrix[index + 12] ?? 0);
  return [row(0) / row(3), row(1) / row(3)];
}
