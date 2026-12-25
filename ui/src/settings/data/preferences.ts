// Ajustes de la interfaz que viajan con una copia de seguridad.
import type { Preferences } from "../../engine";

/** El lugar en el que se estaba, los colores de los lomos y similares solo valen aquí. */
const PORTABLE = [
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
].map((name) => `kioku.${name}`);

type Store = Pick<globalThis.Storage, "getItem" | "setItem" | "removeItem">;

export function readPreferences(store: Store): Preferences {
  return Object.fromEntries(
    PORTABLE.flatMap((key) => {
      const value = store.getItem(key);
      return value === null ? [] : [[key, value]];
    }),
  );
}

/** Deja los ajustes como en la copia. Lo que Kioku no conoce, se ignora. */
export function writePreferences(store: Store, saved: Preferences) {
  for (const key of PORTABLE) {
    const value = saved[key];
    if (typeof value === "string") store.setItem(key, value);
    else store.removeItem(key);
  }
}
