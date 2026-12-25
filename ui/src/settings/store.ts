import { useSyncExternalStore } from "react";
import type { BookLook } from "../reader/book/look";
import { announce, onStored } from "../stored";
import { applyAppearance } from "../theme/apply";
import { PACE, TEXT_SCALE, parseSettings, serializeSettings, type Settings } from "./settings";

const STORAGE_KEY = "kioku.settings";
const OLD_THEME_KEY = "kioku.theme";

const load = () =>
  parseSettings(localStorage.getItem(STORAGE_KEY), {
    theme: localStorage.getItem(OLD_THEME_KEY),
    transition: localStorage.getItem("kioku.pageTransition"),
  });
let current = load();

const systemTone = window.matchMedia("(prefers-color-scheme: dark)");
const systemMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

function refresh() {
  applyAppearance(current, { dark: systemTone.matches, calm: systemMotion.matches });
  announce();
}

/** Aplica lo guardado. Debe llamarse antes de dibujar la interfaz. */
export function startSettings() {
  refresh();
  systemTone.addEventListener("change", refresh);
  systemMotion.addEventListener("change", refresh);
}

/** Vuelve a leer lo guardado, por ejemplo tras recuperar una copia. */
export function reloadSettings() {
  current = load();
  refresh();
}

export function saveSettings(next: Settings) {
  current = next;
  localStorage.setItem(STORAGE_KEY, serializeSettings(next));
  refresh();
}

/** Ajustes guardados. */
export function useSettings(): Settings {
  return useSyncExternalStore(onStored, () => current);
}

/** Cuánto crecen los textos respecto a su tamaño normal. */
export const useTextScale = () => TEXT_SCALE[useSettings().textSize];

/** Multiplicador de la duración de las animaciones. */
export const animationPace = () => PACE[current.speed];

const allowed = (choice: BookLook["turning"]) => choice === "on" || (choice === "system" && motionAllowed());

/** Indica si las hojas del libro giran solas al pasar página. */
export const leavesTurn = ({ turning }: Pick<BookLook, "turning">): boolean => allowed(turning);

/** Indica si el libro se abre al entrar y se cierra al salir. */
export const bookOpens = ({ opening }: Pick<BookLook, "opening">): boolean => allowed(opening);

/** Indica si toca animar, según el ajuste y la preferencia de Windows. */
export function motionAllowed(): boolean {
  return document.documentElement.dataset.motion !== "off";
}
