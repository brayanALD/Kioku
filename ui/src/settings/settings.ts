import type { PageView } from "../engine";
import { defaultLook, parseLook, type BookLook } from "../reader/book/look";
import { isHex } from "../theme/color";
import { parseMesh, type Mesh } from "../theme/mesh";
import { ACCENTS, THEMES, type Theme, type Tone } from "../theme/themes";

export const RELIEFS = ["none", "soft", "strong"] as const;
export type Relief = (typeof RELIEFS)[number];

/** Animaciones: lo que pida Windows, siempre o nunca. */
export const MOTIONS = ["system", "on", "off"] as const;
export type Motion = (typeof MOTIONS)[number];

/**
 * Controles del lector: con sitio propio, flotando al mover el ratón o solo junto a los
 * bordes. A pantalla completa, los primeros también flotan.
 */
export const CONTROLS = ["docked", "move", "edges"] as const;
export type Controls = (typeof CONTROLS)[number];

/** Segundos de quietud antes de ocultar los controles. */
export const HIDE_AFTER = [1, 8] as const;

export const STRIP_GAP = [0, 120] as const;

const PAGE_VIEWS: readonly PageView[] = ["single", "double", "book", "strip"];

export interface ReaderSettings {
  /** Vista de los cómics para los que no se ha elegido ninguna. */
  view: PageView;
  /** Sentido de esos mismos cómics, salvo que su archivo diga que son manga. */
  rightToLeft: boolean;
  /** Oscurece las páginas para leer de noche, en %. */
  dim: number;
  /** Los cómics se abren a pantalla completa. */
  fullscreen: boolean;
  /** Monitor para leer a pantalla completa; `null` es el que ocupa la ventana. */
  screen: string | null;
  controls: Controls;
  hideAfter: number;
  /** Separación entre páginas en la vista vertical, en píxeles. */
  stripGap: number;
  /** Un archivo abierto desde Windows se queda en la biblioteca. */
  keepOpened: boolean;
}

/** Tamaño de los textos de la interfaz, no de los cómics. */
export const TEXT_SIZES = ["small", "normal", "large", "huge"] as const;
export type TextSize = (typeof TEXT_SIZES)[number];
export const TEXT_SCALE: Record<TextSize, number> = { small: 0.9, normal: 1, large: 1.125, huge: 1.25 };

/** Velocidad de las animaciones de la interfaz; el libro tiene la suya. */
export const SPEEDS = ["fast", "normal", "slow"] as const;
export type Speed = (typeof SPEEDS)[number];
export const PACE: Record<Speed, number> = { fast: 0.6, normal: 1, slow: 1.8 };

/** Cuánto se pueden atenuar las páginas, en %. */
export const DIM = [0, 70] as const;

/** Combinación de colores guardada por la persona. */
export interface SavedMesh {
  name: string;
  tone: Tone;
  mesh: Mesh;
}

/** Ajustes de este equipo. Se guardan juntos y se aplican antes de dibujar la ventana. */
export interface Settings {
  theme: Theme;
  /** Cambia entre claro y oscuro cuando lo hace Windows. */
  followSystem: boolean;
  accent: string;
  textSize: TextSize;
  relief: Relief;
  motion: Motion;
  speed: Speed;
  /** El fondo de cristal se desplaza despacio. */
  meshMotion: boolean;
  mesh: Record<Tone, Mesh>;
  savedMeshes: SavedMesh[];
  /** Al abrir Kioku, busca cómics nuevos en las carpetas de la biblioteca. */
  checkOnStart: boolean;
  /** Tarjetas sobre la cultura del cómic, entre las del Bento. */
  culture: boolean;
  reader: ReaderSettings;
  book: BookLook;
}

/** Aumenta si cambia el significado de algo ya guardado. */
export const SETTINGS_VERSION = 2;
const MAX_SAVED_MESHES = 30;
export const MAX_NAME_LENGTH = 40;

export function defaultSettings(): Settings {
  return {
    theme: "dark",
    followSystem: true,
    accent: ACCENTS[0].color,
    textSize: "normal",
    relief: "soft",
    motion: "system",
    speed: "normal",
    meshMotion: false,
    mesh: { dark: parseMesh(null, "dark"), light: parseMesh(null, "light") },
    savedMeshes: [],
    checkOnStart: false,
    culture: true,
    reader: { view: "single", rightToLeft: false, dim: 0, fullscreen: false, screen: null, controls: "docked", hideAfter: 2.5, stripGap: 0, keepOpened: true },
    book: defaultLook(),
  };
}

const oneOf = <T>(options: readonly T[], value: unknown, fallback: T): T =>
  options.find((option) => option === value) ?? fallback;
const number = (value: unknown, [min, max]: readonly [number, number], fallback: number) =>
  typeof value === "number" && Number.isFinite(value) ? Math.min(Math.max(value, min), max) : fallback;
const boolean = (value: unknown, fallback: boolean) => (typeof value === "boolean" ? value : fallback);

/**
 * Lee los ajustes guardados. Un dato ausente o dañado toma su valor inicial, sin
 * perder los demás. `old` es lo que las versiones anteriores guardaban por separado.
 */
export function parseSettings(text: string | null, old: { theme?: string | null; transition?: string | null } = {}): Settings {
  const initial = defaultSettings();
  if (text === null) {
    return old.theme === "light" || old.theme === "dark" ? { ...initial, theme: old.theme, followSystem: false } : initial;
  }
  let data: Partial<Record<keyof Settings | "version", unknown>>;
  try {
    data = JSON.parse(text) ?? {};
  } catch {
    return initial;
  }
  if (typeof data !== "object") return initial;
  const meshes = (data.mesh ?? {}) as Partial<Record<Tone, unknown>>;
  const reader = parseReader(data.reader, initial.reader);
  const book = parseLook(data.book);
  if (typeof data.version === "number" && data.version < 2) {
    // Flotar era lo único que había y tapaba la página: no fue una elección.
    if (reader.controls === "move") reader.controls = "docked";
    // La hoja giraba según la transición de la vista plana.
    if (old.transition === "on" || old.transition === "fade") book.turning = "on";
    if (old.transition === "off") book.turning = "off";
  }
  return {
    theme: oneOf(THEMES, data.theme, initial.theme),
    followSystem: boolean(data.followSystem, initial.followSystem),
    accent: isHex(data.accent) ? data.accent.toLowerCase() : initial.accent,
    textSize: oneOf(TEXT_SIZES, data.textSize, initial.textSize),
    relief: oneOf(RELIEFS, data.relief, initial.relief),
    motion: oneOf(MOTIONS, data.motion, initial.motion),
    speed: oneOf(SPEEDS, data.speed, initial.speed),
    meshMotion: boolean(data.meshMotion, initial.meshMotion),
    mesh: { dark: parseMesh(meshes.dark, "dark"), light: parseMesh(meshes.light, "light") },
    savedMeshes: parseSavedMeshes(data.savedMeshes),
    checkOnStart: boolean(data.checkOnStart, initial.checkOnStart),
    culture: boolean(data.culture, initial.culture),
    reader,
    book,
  };
}

function parseReader(saved: unknown, initial: ReaderSettings): ReaderSettings {
  const data = (saved ?? {}) as Partial<Record<keyof ReaderSettings, unknown>>;
  return {
    view: oneOf(PAGE_VIEWS, data.view, initial.view),
    rightToLeft: boolean(data.rightToLeft, initial.rightToLeft),
    dim: number(data.dim, DIM, initial.dim),
    fullscreen: boolean(data.fullscreen, initial.fullscreen),
    screen: typeof data.screen === "string" ? data.screen : initial.screen,
    controls: oneOf(CONTROLS, data.controls, initial.controls),
    hideAfter: number(data.hideAfter, HIDE_AFTER, initial.hideAfter),
    stripGap: number(data.stripGap, STRIP_GAP, initial.stripGap),
    keepOpened: boolean(data.keepOpened, initial.keepOpened),
  };
}

function parseSavedMeshes(saved: unknown): SavedMesh[] {
  if (!Array.isArray(saved)) return [];
  return saved
    .filter((item) => typeof item?.name === "string" && item.name.trim() !== "")
    .slice(0, MAX_SAVED_MESHES)
    .map((item) => {
      const tone: Tone = item.tone === "light" ? "light" : "dark";
      return { name: item.name.trim().slice(0, MAX_NAME_LENGTH), tone, mesh: parseMesh(item.mesh, tone) };
    });
}

export const serializeSettings = (settings: Settings) =>
  JSON.stringify({ version: SETTINGS_VERSION, ...settings });

/** Guarda una combinación. Si el nombre ya existe en ese tono, la sustituye. */
export function saveMesh(settings: Settings, tone: Tone, name: string): Settings {
  const clean = name.trim().slice(0, MAX_NAME_LENGTH);
  if (clean === "") return settings;
  const others = settings.savedMeshes.filter((saved) => saved.tone !== tone || saved.name !== clean);
  const added = { name: clean, tone, mesh: structuredClone(settings.mesh[tone]) };
  return { ...settings, savedMeshes: [...others, added].slice(-MAX_SAVED_MESHES) };
}
