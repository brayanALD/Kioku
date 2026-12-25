// Ajustes de la interfaz que viajan con una copia de seguridad.
import type { Preferences } from "../../engine";

/** El lugar en el que se estaba, los colores de los lomos y similares solo valen aquí. */
const PORTABLE = [
  "language",
  "settings",
  "shortcuts",
  "view",
  "sort",
  "standing",
  "coverSize",
  "fit",
  "stripFit",
  "pageTransition",
  "stillLeaves",
  "gestures",
].map((name) => `kioku.${name}`);

/** Lo que se puede deshacer en Configuración: también la distribución que se ve, que es de este equipo. */
export const UNDOABLE = [...PORTABLE, "kioku.layout"];

type Store = Pick<globalThis.Storage, "getItem" | "setItem" | "removeItem">;

export function readPreferences(store: Store, keys = PORTABLE): Preferences {
  return Object.fromEntries(
    keys.flatMap((key) => {
      const value = store.getItem(key);
      return value === null ? [] : [[key, value]];
    }),
  );
}

/** Deja los ajustes como en la copia. Lo que Kioku no conoce, se ignora. */
export function writePreferences(store: Store, saved: Preferences, keys = PORTABLE) {
  for (const key of keys) {
    const value = saved[key];
    if (typeof value === "string") store.setItem(key, value);
    else store.removeItem(key);
  }
}
