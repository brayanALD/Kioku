// Aspecto del libro: luz, mesa, papel y movimiento. Se guarda con los demás ajustes.

export const LIGHTS = ["neutral", "day", "night", "lamp", "oil", "candle", "fire"] as const;
export type Light = (typeof LIGHTS)[number];

export const TABLES = ["walnut", "oak", "cloth", "plain"] as const;
export type Table = (typeof TABLES)[number];

/** Si el libro se mueve solo: lo que pida Windows, siempre o nunca. */
export const TURNINGS = ["system", "on", "off"] as const;
export type Turning = (typeof TURNINGS)[number];

export interface BookLook {
  light: Light;
  table: Table;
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
  /** Cuánto se adivina la otra cara de la hoja. Con luz neutra, nada. */
  through: number;
  /** Cuánto se abomban y se doblan las hojas. */
  curve: number;
  /** Se ve el canto de las hojas y la tapa. */
  thickness: boolean;
  /** La luz se mueve: tiembla la llama o se mecen las hojas. Solo mientras hay actividad. */
  flicker: boolean;
  /** Inclinación del libro sobre la mesa, en grados. */
  tilt: number;
  /** Lo que tarda en girar una hoja, en milisegundos. */
  duration: number;
  /** La hoja gira sola al pasar página. */
  turning: Turning;
  /** Al entrar, la portada sale de la biblioteca y el libro se abre; al salir, vuelve. */
  opening: Turning;
}

export const LOOK_RANGES = {
  strength: [50, 130],
  angle: [-80, 80],
  shadow: [0, 100],
  keepColor: [0, 100],
  paper: [0, 100],
  gloss: [0, 100],
  through: [0, 100],
  curve: [0, 100],
  tilt: [0, 38],
  duration: [300, 1500],
} as const satisfies Partial<Record<keyof BookLook, readonly [number, number]>>;

export const defaultLook = (): BookLook => ({
  light: "neutral",
  table: "walnut",
  strength: 100,
  angle: -35,
  shadow: 60,
  keepColor: 60,
  paper: 25,
  gloss: 0,
  through: 25,
  curve: 100,
  thickness: true,
  flicker: true,
  tilt: 8,
  duration: 800,
  turning: "system",
  opening: "system",
});

/** Cómo se mueve la luz en un instante: brillo, que ronda el 1, y desplazamiento. */
export interface Glow {
  strength: number;
  shift: readonly [x: number, y: number];
  /** Segundos, para lo que se mece. */
  time: number;
}

export const STILL: Glow = { strength: 1, shift: [0, 0], time: 0 };

/** Luces que se mueven, y cada cuánto hay que dibujarlas, en milisegundos. */
export const ALIVE: Partial<Record<Light, number>> = { candle: 33, fire: 33, oil: 50, day: 66 };

/** Lee un aspecto guardado; lo ausente o dañado toma su valor inicial. */
export function parseLook(saved: unknown): BookLook {
  const data = (saved ?? {}) as Partial<Record<keyof BookLook, unknown>>;
  const look = defaultLook();
  for (const name of Object.keys(LOOK_RANGES) as (keyof typeof LOOK_RANGES)[]) {
    const value = data[name];
    const [min, max] = LOOK_RANGES[name];
    if (typeof value === "number" && Number.isFinite(value)) look[name] = Math.min(Math.max(value, min), max);
  }
  // La luz de día se llamaba «ventana» cuando era la única que entraba por una.
  const light = data.light === "window" ? "day" : data.light;
  look.light = LIGHTS.find((known) => known === light) ?? look.light;
  look.table = TABLES.find((table) => table === data.table) ?? look.table;
  look.turning = TURNINGS.find((turning) => turning === data.turning) ?? look.turning;
  look.opening = TURNINGS.find((opening) => opening === data.opening) ?? look.opening;
  if (typeof data.thickness === "boolean") look.thickness = data.thickness;
  if (typeof data.flicker === "boolean") look.flicker = data.flicker;
  return look;
}

/** Varias ondas que nunca coinciden: no se nota que se repite. */
export function glowAt(light: Light, now: number): Glow {
  const wave = (speed: number, phase: number) => Math.sin(now * speed + phase);
  switch (light) {
    case "candle":
      return {
        strength: 1 + 0.045 * wave(0.0071, 0) + 0.035 * wave(0.0173, 1) + 0.025 * wave(0.0311, 4),
        shift: [0.025 * wave(0.0052, 2), 0.02 * wave(0.0083, 0)],
        time: 0,
      };
    case "oil":
      // El cristal protege la llama: apenas respira.
      return { strength: 1 + 0.014 * wave(0.0021, 0) + 0.01 * wave(0.0067, 2), shift: [0, 0], time: 0 };
    case "fire":
      return {
        strength: 1 + 0.07 * wave(0.0043, 0) + 0.06 * wave(0.0109, 1) + 0.045 * wave(0.0237, 3),
        shift: [0.09 * wave(0.0037, 1) + 0.05 * wave(0.0091, 0), 0.12 * wave(0.0049, 2)],
        time: 0,
      };
    case "day":
      return { ...STILL, time: now / 1000 };
    default:
      return STILL;
  }
}
