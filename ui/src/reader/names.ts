// Nombres visibles de las opciones de lectura, comunes al lector y a Configuración.
import type { PageView } from "../engine";
import type { Fit } from "../preferences";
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
  ["single", "Una"],
  ["double", "Dos"],
  ["book", "Libro"],
  ["strip", "Vertical"],
] as const satisfies readonly (readonly [PageView, string])[];

export const TRANSITION_OPTIONS = [
  ["system", "Según Windows"],
  ["on", "Deslizar"],
  ["fade", "Fundir"],
  ["off", "Ninguna"],
] as const;
