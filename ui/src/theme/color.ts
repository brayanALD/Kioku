/** Color en componentes de 0 a 255. */
export type Rgb = readonly [number, number, number];

/** Contraste mínimo de un texto normal, según la norma WCAG AA. */
export const MIN_CONTRAST = 4.5;

export const isHex = (text: unknown): text is string => typeof text === "string" && /^#[0-9a-f]{6}$/i.test(text);

export function parseHex(hex: string): Rgb {
  const part = (start: number) => parseInt(hex.slice(start, start + 2), 16);
  return [part(1), part(3), part(5)];
}

export const toHex = (color: Rgb) =>
  `#${color.map((value) => Math.round(value).toString(16).padStart(2, "0")).join("")}`;

/** Pinta `over` sobre `under` con una opacidad de 0 a 1. */
export function mix(over: Rgb, under: Rgb, alpha: number): Rgb {
  const channel = (index: 0 | 1 | 2) => over[index] * alpha + under[index] * (1 - alpha);
  return [channel(0), channel(1), channel(2)];
}

function luminance(color: Rgb): number {
  const [red, green, blue] = color.map((value) => {
    const part = value / 255;
    return part <= 0.03928 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

/** Contraste entre dos colores: de 1 (iguales) a 21 (blanco y negro). */
export function contrast(a: Rgb, b: Rgb): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

const STEPS = 40;

/** Acerca un color a `toward` lo justo para que contraste con todos los fondos. */
export function readable(color: Rgb, toward: Rgb, backgrounds: readonly Rgb[]): Rgb {
  for (let step = 0; step <= STEPS; step++) {
    const candidate = mix(toward, color, step / STEPS);
    if (backgrounds.every((background) => contrast(candidate, background) >= MIN_CONTRAST)) return candidate;
  }
  return toward;
}
