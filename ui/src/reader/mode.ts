import type { PageView, ReadingMode } from "../engine";
import type { ReaderSettings } from "../settings/settings";

/** Modo con la vista ya decidida: es el que se guarda en cuanto se cambia algo. */
export type ChosenMode = ReadingMode & { view: PageView };

/** Modo inicial de un cómic: el suyo o, si aún no tiene, el preferido. */
export function startMode(mode: ReadingMode, preferred: Pick<ReaderSettings, "view" | "rightToLeft">): ChosenMode {
  if (mode.view !== null) return { ...mode, view: mode.view };
  // Sin vista elegida, el sentido solo está decidido si el archivo dice que es manga.
  return { ...mode, view: preferred.view, rightToLeft: mode.rightToLeft || preferred.rightToLeft };
}
