import { useSyncExternalStore } from "react";
import { engine } from "../engine";

/**
 * Qué ocupa la pantalla: la ventana (normal o maximizada), toda la aplicación, o
 * solo el lector, que al cerrarse devuelve la ventana a como estaba.
 */
export type ScreenMode = "window" | "app" | "reader";

/** Atajo o botón de pantalla completa. */
export const toggled = (mode: ScreenMode, reading: boolean): ScreenMode =>
  mode !== "window" ? "window" : reading ? "reader" : "app";

/** Al abrir un cómic; `always` si el lector debe empezar a pantalla completa. */
export const whenOpened = (mode: ScreenMode, always: boolean): ScreenMode =>
  mode === "window" && always ? "reader" : mode;

export const whenClosed = (mode: ScreenMode): ScreenMode => (mode === "reader" ? "window" : mode);

// Al recargar la interfaz, la ventana puede seguir a pantalla completa.
const covers = window.innerWidth >= window.screen.width && window.innerHeight >= window.screen.height;
let current: ScreenMode = covers ? "app" : "window";
let pending: Promise<void> = Promise.resolve();
const listeners = new Set<() => void>();

function set(next: ScreenMode) {
  current = next;
  for (const listener of listeners) listener();
}

/**
 * Cambia de modo. `screen` es el monitor donde leer; `null`, el de la ventana.
 * Los cambios se hacen de uno en uno; si uno falla, se vuelve al modo anterior.
 */
export function changeScreen(change: (mode: ScreenMode) => ScreenMode, screen: string | null = null): Promise<void> {
  const previous = current;
  const next = change(previous);
  if (next === previous) return pending;
  set(next);
  const work = pending.then(async () => {
    if ((next === "window") === (previous === "window")) return;
    try {
      await engine.setFullscreen(next !== "window", next === "reader" ? screen : null);
    } catch (reason) {
      set(previous);
      throw reason;
    }
  });
  pending = work.catch(() => undefined);
  return work;
}

export function useScreenMode(): ScreenMode {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => current,
  );
}
