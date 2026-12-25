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

/** Movimiento breve al pasar página en la vista plana. "system" desliza si Kioku se anima. */
const PAGE_TRANSITIONS = ["system", "on", "fade", "off"] as const;
export type PageTransition = (typeof PAGE_TRANSITIONS)[number];
export const usePageTransition = () => usePreference<PageTransition>("pageTransition", PAGE_TRANSITIONS);

export type TurnEffect = "slide" | "fade" | null;

export function turnEffect(transition: PageTransition): TurnEffect {
  if (transition === "fade") return "fade";
  return transition === "on" || (transition === "system" && motionAllowed()) ? "slide" : null;
}

/** Ancho mínimo de una portada en la cuadrícula, en píxeles. */
export const COVER_SIZE = { min: 112, max: 304, step: 16, initial: 176 } as const;

export function useCoverSize() {
  const key = "kioku.coverSize";
  const [size, setSize] = useState(() => {
    const saved = Number(localStorage.getItem(key) ?? COVER_SIZE.initial);
    return saved >= COVER_SIZE.min && saved <= COVER_SIZE.max ? saved : COVER_SIZE.initial;
  });
  useEffect(() => localStorage.setItem(key, String(size)), [size]);
  return [size, setSize] as const;
}
