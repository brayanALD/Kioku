import { Grid3x3, LayoutTemplate, LibraryBig, List } from "lucide-react";
import { t } from "../i18n";
import { SORTS } from "./collection";

export const VIEWS = ["bento", "grid", "list", "shelf"] as const;
export type LibraryView = (typeof VIEWS)[number];

const VIEW_ICONS = { bento: LayoutTemplate, grid: Grid3x3, list: List, shelf: LibraryBig };
export const viewOptions = () => VIEWS.map((view) => [view, t.library.views[view], VIEW_ICONS[view]] as const);

export const sortOptions = () => SORTS.map((sort) => [sort, t.library.sorts[sort]] as const);

/** Cómo se colocan los cómics en la estantería. */
export const STANDINGS = ["spines", "covers"] as const;
export type Standing = (typeof STANDINGS)[number];

export const standingOptions = () => STANDINGS.map((standing) => [standing, t.library.standings[standing]] as const);
