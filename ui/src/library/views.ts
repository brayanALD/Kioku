import { Grid3x3, LayoutTemplate, LibraryBig, List } from "lucide-react";
import type { Sort } from "./collection";

export const VIEWS = ["bento", "grid", "list", "shelf"] as const;
export type LibraryView = (typeof VIEWS)[number];

export const VIEW_OPTIONS = [
  ["bento", "Bento", LayoutTemplate],
  ["grid", "Cuadrícula", Grid3x3],
  ["list", "Lista", List],
  ["shelf", "Estantería", LibraryBig],
] as const;

export const SORT_OPTIONS = [
  ["title", "Nombre"],
  ["added", "Añadidos recientemente"],
  ["read", "Última lectura"],
] as const satisfies readonly (readonly [Sort, string])[];

/** Cómo se colocan los cómics en la estantería. */
export const STANDINGS = ["spines", "covers"] as const;
export type Standing = (typeof STANDINGS)[number];

export const STANDING_OPTIONS = [
  ["spines", "De canto"],
  ["covers", "De frente"],
] as const satisfies readonly (readonly [Standing, string])[];
