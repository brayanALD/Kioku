// Lo que se guarda en este equipo. Quien lo muestra se entera de cada cambio, venga de donde venga.
import { useSyncExternalStore } from "react";

const listeners = new Set<() => void>();

/** Avisa de que algo guardado ha cambiado. */
export function announce() {
  for (const listener of listeners) listener();
}

/** Llama a `listener` con cada cambio. Devuelve cómo dejar de hacerlo. */
export function onStored(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Guarda un valor; `null` lo olvida. */
export function store(key: string, value: string | null) {
  if (localStorage.getItem(key) === value) return;
  if (value === null) localStorage.removeItem(key);
  else localStorage.setItem(key, value);
  announce();
}

/** Texto guardado, siempre al día. */
export const useStored = (key: string): string | null => useSyncExternalStore(onStored, () => localStorage.getItem(key));
