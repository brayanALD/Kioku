// Textos de la copia de seguridad y del espacio. No conoce React.
import type { BackupChanges, RestoreMode } from "../../engine";
import { locale, t } from "../../i18n";

/** Qué cambiaría al recuperar una copia, en frases. Vacío si ya está todo. */
export function changesOf(changes: BackupChanges, mode: RestoreMode): string[] {
  const { updated, added, absent, collections, dropped, layouts } = changes;
  const text = t.settings.backup;
  const lines: string[] = [];
  if (updated > 0) lines.push((mode === "merge" ? text.merged : text.replaced)(updated));
  if (added > 0) lines.push([text.added(added), ...(absent > 0 ? [text.absent(absent, absent === added)] : [])].join(" "));
  if (collections > 0) lines.push(text.collections(collections));
  if (dropped > 0) lines.push(text.dropped(dropped));
  if (layouts > 0) lines.push(text.layouts(layouts));
  return lines;
}

const UNITS = ["byte", "kilobyte", "megabyte", "gigabyte", "terabyte"] as const;

/** Tamaño para leer: «12 MB», «1,4 GB». */
export function formatBytes(bytes: number): string {
  const power = bytes < 1 ? 0 : Math.min(Math.floor(Math.log2(bytes) / 10), UNITS.length - 1);
  const value = bytes / 1024 ** power;
  return new Intl.NumberFormat(locale(), {
    style: "unit",
    unit: UNITS[power],
    maximumFractionDigits: power > 1 && value < 100 ? 1 : 0,
  }).format(value);
}
