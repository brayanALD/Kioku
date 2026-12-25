import { useEffect, useState } from "react";
import { motionAllowed } from "./settings/store";

/** Preferencia guardada en este equipo. Ignora valores que ya no existan. */
export function usePreference<T extends string>(name: string, options: readonly T[]) {
  const key = `kioku.${name}`;
  const [value, setValue] = useState<T>(() => {
    const saved = localStorage.getItem(key);
    return options.find((option) => option === saved) ?? options[0];
  });
  useEffect(() => localStorage.setItem(key, value), [key, value]);
  return [value, setValue] as const;
}

/** Cómo se ajusta la página a la ventana. */
export const FITS = ["screen", "width", "height", "original"] as const;
export type Fit = (typeof FITS)[number];
export const useFit = () => usePreference<Fit>("fit", FITS);

/** Movimiento breve al pasar página. "system" desliza si el resto de Kioku se anima. */
const PAGE_TRANSITIONS = ["system", "on", "fade", "off"] as const;
export type PageTransition = (typeof PAGE_TRANSITIONS)[number];
export const usePageTransition = () => usePreference<PageTransition>("pageTransition", PAGE_TRANSITIONS);

/** Efecto al pasar página en la vista plana. En el libro, cualquiera hace girar la hoja. */
export type TurnEffect = "slide" | "fade" | null;

export function turnEffect(transition: PageTransition): TurnEffect {
  if (transition === "fade") return "fade";
  return transition === "on" || (transition === "system" && motionAllowed()) ? "slide" : null;
}
