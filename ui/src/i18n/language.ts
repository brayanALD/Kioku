// Qué idioma se usa: el elegido en Configuración o, si no se ha elegido ninguno, el del equipo.
import { useSyncExternalStore } from "react";
import { engine } from "../engine";
import { onStored, store } from "../stored";
import { detect, inUse, isLanguage, languageFor, speak, type Language } from ".";

const STORAGE_KEY = "kioku.language";
const saved = () => localStorage.getItem(STORAGE_KEY);

export const systemLanguage = (): Language => detect(navigator.language);

/** Lo que ya sabe el motor. */
let told: Language | null = null;

function apply() {
  const language = languageFor(saved(), navigator.language);
  if (language !== inUse()) speak(language);
  if (told === language) return;
  told = language;
  document.documentElement.lang = language;
  // El motor escribe los errores y los diálogos de Windows.
  engine.setLanguage(language).catch(console.error);
}

/** Elige el idioma antes de dibujar nada, y lo cambia en cuanto cambie la preferencia. */
export function startLanguage() {
  apply();
  onStored(apply);
}

/** Vuelve a dibujar el componente cuando cambia el idioma. */
export const useLanguage = (): Language =>
  useSyncExternalStore(onStored, () => {
    apply();
    return inUse();
  });

/** Lo elegido, o `null` si se sigue al equipo. */
export function useChosenLanguage() {
  const chosen = useSyncExternalStore(onStored, saved);
  return [isLanguage(chosen) ? chosen : null, (next: Language | null) => store(STORAGE_KEY, next)] as const;
}
