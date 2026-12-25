// Aspecto del libro: luz, papel y movimiento. Se guarda con los demás ajustes.

export const LIGHTS = ["neutral", "lamp", "candle", "window"] as const;
export type Light = (typeof LIGHTS)[number];

/** Si las hojas giran solas al pasar página: lo que pida Windows, siempre o nunca. */
export const TURNINGS = ["system", "on", "off"] as const;
export type Turning = (typeof TURNINGS)[number];

export interface BookLook {
  light: Light;
  /** Brillo general, en %. Con 100 y luz neutra, los colores son los del archivo. */
  strength: number;
  /** De dónde viene la luz, en grados: negativo es la izquierda. */
  angle: number;
  shadow: number;
  /** Cuánto se resiste la página al color de la luz. La neutra no lo cambia. */
  keepColor: number;
  /** Grano del papel. */
  paper: number;
  /** Reflejo del papel satinado. */
  gloss: number;
  /** Cuánto se abomban y se doblan las hojas. */
  curve: number;
  /** Se ve el canto de las hojas y la tapa. */
  thickness: boolean;
  /** La vela tiembla. Solo mientras hay actividad: dibujar sin parar gasta batería. */
  flicker: boolean;
  /** Inclinación del libro sobre la mesa, en grados. */
  tilt: number;
  /** Lo que tarda en girar una hoja, en milisegundos. */
  duration: number;
  turning: Turning;
}

export const LOOK_RANGES = {
  strength: [50, 130],
  angle: [-80, 80],
  shadow: [0, 100],
  keepColor: [0, 100],
  paper: [0, 100],
  gloss: [0, 100],
  curve: [0, 100],
  tilt: [0, 38],
  duration: [300, 1500],
} as const satisfies Partial<Record<keyof BookLook, readonly [number, number]>>;

export const defaultLook = (): BookLook => ({
  light: "neutral",
  strength: 100,
  angle: -35,
  shadow: 60,
  keepColor: 60,
  paper: 25,
  gloss: 0,
  curve: 100,
  thickness: true,
  flicker: true,
  tilt: 8,
  duration: 800,
  turning: "system",
});

/** Lee un aspecto guardado; lo ausente o dañado toma su valor inicial. */
export function parseLook(saved: unknown): BookLook {
  const data = (saved ?? {}) as Partial<Record<keyof BookLook, unknown>>;
  const look = defaultLook();
  for (const name of Object.keys(LOOK_RANGES) as (keyof typeof LOOK_RANGES)[]) {
    const value = data[name];
    const [min, max] = LOOK_RANGES[name];
    if (typeof value === "number" && Number.isFinite(value)) look[name] = Math.min(Math.max(value, min), max);
  }
  look.light = LIGHTS.find((light) => light === data.light) ?? look.light;
  look.turning = TURNINGS.find((turning) => turning === data.turning) ?? look.turning;
  if (typeof data.thickness === "boolean") look.thickness = data.thickness;
  if (typeof data.flicker === "boolean") look.flicker = data.flicker;
  return look;
}

/** Brillo de la llama en un instante: varias ondas que nunca coinciden. Ronda el 1. */
export const flame = (now: number) =>
  1 + 0.045 * Math.sin(now * 0.0071) + 0.035 * Math.sin(now * 0.0173 + 1) + 0.025 * Math.sin(now * 0.0311 + 4);
