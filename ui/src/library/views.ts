import { LayoutDashboard, LayoutGrid, List } from "lucide-react";
import type { Sort } from "./collection";

export const VIEWS = ["bento", "grid", "list"] as const;
export type LibraryView = (typeof VIEWS)[number];

export const VIEW_OPTIONS = [
  ["bento", "Bento", LayoutDashboard],
  ["grid", "Cuadrícula", LayoutGrid],
  ["list", "Lista", List],
] as const;

export const SORT_OPTIONS = [
  ["title", "Nombre"],
  ["added", "Añadidos recientemente"],
  ["read", "Última lectura"],
] as const satisfies readonly (readonly [Sort, string])[];
