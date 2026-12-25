import type { PageView, ReadingMode } from "../engine";
import type { ReaderSettings } from "../settings/settings";

/** Modo con la vista ya decidida: es el que se guarda en cuanto se cambia algo. */
export type ChosenMode = ReadingMode & { view: PageView; rightToLeft: boolean };

/** Modo inicial de un cómic: el suyo o, si aún no tiene, el preferido. */
export function startMode(
  mode: ReadingMode,
  preferred: Pick<ReaderSettings, "view" | "rightToLeft">,
  strip = false,
): ChosenMode {
  // Un webtoon página a página sería ilegible, prefiera lo que prefiera cada uno.
  const view = mode.view ?? (strip ? "strip" : preferred.view);
  return { ...mode, view, rightToLeft: mode.rightToLeft ?? preferred.rightToLeft };
}
