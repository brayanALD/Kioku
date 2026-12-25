import { useSyncExternalStore } from "react";
import { applyAppearance } from "../theme/apply";
import { PACE, parseSettings, serializeSettings, type Settings } from "./settings";

const STORAGE_KEY = "kioku.settings";
const OLD_THEME_KEY = "kioku.theme";

let current = parseSettings(localStorage.getItem(STORAGE_KEY), localStorage.getItem(OLD_THEME_KEY));
let preview: Settings | null = null;
const listeners = new Set<() => void>();

const systemTone = window.matchMedia("(prefers-color-scheme: dark)");
const systemMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

function refresh() {
  applyAppearance(preview ?? current, { dark: systemTone.matches, calm: systemMotion.matches });
  for (const listener of listeners) listener();
}

/** Aplica lo guardado. Debe llamarse antes de dibujar la interfaz. */
export function startSettings() {
  refresh();
  systemTone.addEventListener("change", refresh);
  systemMotion.addEventListener("change", refresh);
}

export function saveSettings(next: Settings) {
  current = next;
  localStorage.setItem(STORAGE_KEY, serializeSettings(next));
  refresh();
}

/** Muestra unos ajustes sin guardarlos. `null` vuelve a los guardados. */
export function previewSettings(next: Settings | null) {
  preview = next;
  refresh();
}

/** Ajustes guardados. */
export function useSettings(): Settings {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => current,
  );
}

/** Multiplicador de la duración de las animaciones. */
export const animationPace = () => PACE[current.speed];

/** Indica si toca animar, según el ajuste y la preferencia de Windows. */
export function motionAllowed(): boolean {
  return document.documentElement.dataset.motion !== "off";
}
