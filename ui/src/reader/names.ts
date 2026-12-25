// Nombres visibles de las opciones de lectura, comunes al lector y a Configuración.
import type { PageView } from "../engine";
import { t } from "../i18n";
import { FITS, type PageTransition } from "../preferences";
import type { Motion } from "../settings/settings";
import type { StripFit } from "./strip/StripView";

const options = <T extends string>(values: readonly T[], names: Record<T, string>) =>
  values.map((value) => [value, names[value]] as const);

export const viewOptions = () => options<PageView>(["single", "double", "book", "strip"], t.reader.views);
export const fitOptions = () => options(FITS, t.reader.fits);
export const stripFitOptions = () => options<StripFit>(["comfort", "window", "original"], t.reader.stripFits);
/** Lo que se mueve solo: lo que pida Windows, siempre o nunca. */
export const movementOptions = () => options<Motion>(["system", "on", "off"], t.reader.movement);
export const transitionOptions = () => options<PageTransition>(["system", "on", "fade", "off"], t.reader.transitions);
/** Sentido de lectura, como texto para poder elegirlo. */
export const directionOptions = () => [["ltr", t.common.westernWay] as const, ["rtl", t.common.mangaWay] as const];
