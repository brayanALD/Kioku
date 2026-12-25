// Nombres visibles de las opciones de lectura, comunes al lector y a Configuración.
import type { PageView } from "../engine";
import type { Fit } from "../preferences";
import type { Motion } from "../settings/settings";
import type { StripFit } from "./strip/StripView";

export const FIT_NAMES: Record<Fit, string> = {
  screen: "Página entera",
  width: "Ancho",
  height: "Alto",
  original: "Tamaño real",
};

export const STRIP_FIT_NAMES: Record<StripFit, string> = {
  comfort: "Cómodo",
  window: "Toda la ventana",
  original: "Tamaño real",
};

export const VIEW_NAMES = [
  ["single", "Una página"],
  ["double", "Dos páginas"],
  ["book", "Libro"],
  ["strip", "Vertical"],
] as const satisfies readonly (readonly [PageView, string])[];

/** Lo que se mueve solo: lo que pida Windows, siempre o nunca. */
export const MOVEMENT_OPTIONS = [
  ["system", "Según Windows"],
  ["on", "Siempre"],
  ["off", "Nunca"],
] as const satisfies readonly (readonly [Motion, string])[];

export const TRANSITION_OPTIONS = [
  ["system", "Según Windows"],
  ["on", "Deslizar"],
  ["fade", "Fundir"],
  ["off", "Ninguna"],
] as const;
