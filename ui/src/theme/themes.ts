import { mix, parseHex, readable, toHex, type Rgb } from "./color";

/** Temas visuales. Los de cristal dibujan una malla de color detrás. */
export const THEMES = ["dark", "light", "glass-dark", "glass-light"] as const;
export type Theme = (typeof THEMES)[number];
export type Tone = "dark" | "light";

export const THEME_NAMES: Record<Theme, string> = {
  dark: "Oscuro",
  light: "Claro",
  "glass-dark": "Cristal oscuro",
  "glass-light": "Cristal claro",
};

export const toneOf = (theme: Theme): Tone => (theme === "dark" || theme === "glass-dark" ? "dark" : "light");
export const isGlass = (theme: Theme) => theme === "glass-dark" || theme === "glass-light";

/** Mismo estilo, liso o de cristal, en el otro tono. */
export const withTone = (theme: Theme, tone: Tone): Theme => (isGlass(theme) ? `glass-${tone}` : tone);

interface Palette {
  backdrop: Rgb;
  glass: Rgb;
  /** Tarjetas del Bento: `--raised` sobre el cristal. */
  tile: { color: Rgb; alpha: number };
  ink: Rgb;
  inkSoft: Rgb;
}

/** Colores que hacen falta para calcular contrastes. Deben coincidir con `themes.css`. */
export const PALETTE: Record<Tone, Palette> = {
  dark: {
    backdrop: [12, 13, 19],
    glass: [16, 17, 25],
    tile: { color: [255, 255, 255], alpha: 0.1 },
    ink: [255, 255, 255],
    inkSoft: [227, 228, 236],
  },
  light: {
    backdrop: [236, 238, 244],
    glass: [255, 255, 255],
    tile: { color: [255, 255, 255], alpha: 0.72 },
    ink: [23, 24, 31],
    inkSoft: [66, 69, 82],
  },
};

const WHITE: Rgb = [255, 255, 255];
const BLACK: Rgb = [0, 0, 0];

/** Superficies hundidas, donde el acento contrasta menos. */
const SUNKEN: Record<Theme, Rgb> = {
  dark: [28, 28, 31],
  light: [220, 218, 224],
  "glass-dark": [44, 40, 46],
  "glass-light": [214, 216, 226],
};

/** Variantes de un acento que siempre se leen: como relleno y como texto. */
export function accentShades(accent: string, theme: Theme) {
  const color = parseHex(accent);
  const solid = readable(color, BLACK, [WHITE]);
  const text = readable(color, toneOf(theme) === "dark" ? WHITE : BLACK, [SUNKEN[theme]]);
  return { solid: toHex(solid), deep: toHex(mix(BLACK, solid, 0.16)), text: toHex(text) };
}

export const ACCENTS = [
  { name: "Bermellón", color: "#d4371f" },
  { name: "Océano", color: "#0f6f8c" },
  { name: "Bosque", color: "#2f7a43" },
  { name: "Ciruela", color: "#93336f" },
  { name: "Grafito", color: "#55525c" },
] as const;
