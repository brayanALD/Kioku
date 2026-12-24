import { useEffect, useState } from "react";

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

export const THEMES = ["system", "light", "dark"] as const;
export type Theme = (typeof THEMES)[number];

export function useTheme() {
  const [theme, setTheme] = usePreference<Theme>("theme", THEMES);
  useEffect(() => {
    document.documentElement.style.colorScheme = theme === "system" ? "light dark" : theme;
  }, [theme]);
  return [theme, setTheme] as const;
}

/** Cómo se ajusta la página a la ventana. */
export const FITS = ["screen", "width", "height", "original"] as const;
export type Fit = (typeof FITS)[number];
export const useFit = () => usePreference<Fit>("fit", FITS);

/** Movimiento breve al pasar página. "system" sigue la preferencia de animaciones del equipo. */
const PAGE_TRANSITIONS = ["system", "on", "off"] as const;
export type PageTransition = (typeof PAGE_TRANSITIONS)[number];
export const usePageTransition = () => usePreference<PageTransition>("pageTransition", PAGE_TRANSITIONS);
