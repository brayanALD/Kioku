import { contrast, isHex, mix, parseHex, type Rgb } from "./color";
import { PALETTE, type Tone } from "./themes";

/** Punto de color de la malla. La posición es un porcentaje de la ventana. */
export interface MeshPoint {
  x: number;
  y: number;
  color: string;
}

/** Fondo de los temas de cristal, y el cristal que va encima. */
export interface Mesh {
  points: MeshPoint[];
  /** Cuánto se extiende cada color, de 20 a 100. */
  intensity: number;
  /** Opacidad de la malla, de 20 a 100. */
  opacity: number;
  /** Desenfoque del cristal, en píxeles. */
  blur: number;
  /** Opacidad del cristal, de 20 a 95. */
  glass: number;
}

export const MAX_POINTS = 6;
export const MIN_POINTS = 2;
export const LIMITS = {
  intensity: [20, 100],
  opacity: [20, 100],
  blur: [0, 48],
  glass: [20, 95],
} as const;

const CORNERS = [
  [14, 20],
  [86, 16],
  [78, 84],
  [20, 86],
] as const;

const SHAPE = { intensity: 100, opacity: 100, blur: 26, glass: 60 };

function mesh(colors: readonly string[]): Mesh {
  return { ...SHAPE, points: CORNERS.map(([x, y], index) => ({ x, y, color: colors[index] ?? "#808080" })) };
}

type PresetId = "tide" | "lighthouse" | "forest" | "mist" | "ember" | "night";

/** Combinaciones incluidas. Las oscuras y las claras comparten nombre. */
export const PRESETS: Record<Tone, readonly { id: PresetId; mesh: Mesh }[]> = {
  dark: [
    { id: "tide", mesh: mesh(["#b5331f", "#0f677e", "#875516", "#2c3f9a"]) },
    { id: "lighthouse", mesh: mesh(["#1f3f8f", "#80590f", "#0f5d73", "#a33a2a"]) },
    { id: "forest", mesh: mesh(["#26693e", "#745a1c", "#14535a", "#4f6c22"]) },
    { id: "mist", mesh: mesh(["#4a5a72", "#56666f", "#3b4a66", "#6a5b68"]) },
    { id: "ember", mesh: mesh(["#b8371c", "#8a5018", "#6d2230", "#7d4f24"]) },
    { id: "night", mesh: mesh(["#a82d66", "#2c3f9a", "#5b2262", "#16607a"]) },
  ],
  light: [
    { id: "tide", mesh: mesh(["#ff9d86", "#86d0de", "#ffd78a", "#b3c1ff"]) },
    { id: "lighthouse", mesh: mesh(["#a9c4ff", "#ffe08a", "#9fdce6", "#ffb8a6"]) },
    { id: "forest", mesh: mesh(["#a9dcb4", "#f0dc9a", "#a3d6d3", "#d3e59b"]) },
    { id: "mist", mesh: mesh(["#cfd8e6", "#dfe5ea", "#c9d2e4", "#e4dbe2"]) },
    { id: "ember", mesh: mesh(["#ffb199", "#ffd29b", "#f3a9a9", "#ecd2a8"]) },
    { id: "night", mesh: mesh(["#f5a8c8", "#b3c1ff", "#d9b3e6", "#a5dbe8"]) },
  ],
};

export const defaultMesh = (tone: Tone): Mesh => structuredClone(PRESETS[tone][0]!.mesh);

/** Fondo CSS con un degradado por punto. */
export function meshBackground({ points, intensity }: Mesh): string {
  const width = 40 + intensity * 0.16;
  const height = 46 + intensity * 0.18;
  return points
    .map(({ x, y, color }) => `radial-gradient(${width}% ${height}% at ${x}% ${y}%, ${color}, transparent 72%)`)
    .join(", ");
}

/**
 * Contraste del texto en el peor punto posible: el centro de cada color, sobre el
 * cristal, sobre una tarjeta y directamente sobre el fondo.
 */
export function meshContrast(mesh: Mesh, tone: Tone): number {
  const { backdrop, glass, tile, ink, inkSoft } = PALETTE[tone];
  const behind: Rgb[] = [
    backdrop,
    ...mesh.points.map(({ color }) => mix(parseHex(color), backdrop, mesh.opacity / 100)),
  ];
  return Math.min(
    ...behind.flatMap((color) => {
      const panel = mix(glass, color, mesh.glass / 100);
      return [contrast(ink, color), contrast(inkSoft, panel), contrast(inkSoft, mix(tile.color, panel, tile.alpha))];
    }),
  );
}

const within = (value: unknown, [min, max]: readonly [number, number], fallback: number) =>
  typeof value === "number" && Number.isFinite(value) ? Math.min(Math.max(value, min), max) : fallback;

/** Lee una malla guardada. Lo que falte o esté dañado toma el valor inicial. */
export function parseMesh(saved: unknown, tone: Tone): Mesh {
  const initial = defaultMesh(tone);
  if (typeof saved !== "object" || saved === null) return initial;
  const data = saved as Partial<Record<keyof Mesh, unknown>>;
  const points = (Array.isArray(data.points) ? data.points : [])
    .filter((point) => isHex(point?.color))
    .slice(0, MAX_POINTS)
    .map((point) => ({
      x: within(point.x, [0, 100], 50),
      y: within(point.y, [0, 100], 50),
      color: point.color.toLowerCase() as string,
    }));
  return {
    points: points.length >= MIN_POINTS ? points : initial.points,
    intensity: within(data.intensity, LIMITS.intensity, initial.intensity),
    opacity: within(data.opacity, LIMITS.opacity, initial.opacity),
    blur: within(data.blur, LIMITS.blur, initial.blur),
    glass: within(data.glass, LIMITS.glass, initial.glass),
  };
}
