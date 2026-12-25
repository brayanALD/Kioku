// Textos de la copia de seguridad y del espacio. No conoce React.
import type { BackupChanges, RestoreMode } from "../../engine";

const count = (total: number, one: string, many: string) => (total === 1 ? `1 ${one}` : `${total} ${many}`);

/** Qué cambiaría al recuperar una copia, en frases. Vacío si ya está todo. */
export function changesOf(changes: BackupChanges, mode: RestoreMode): string[] {
  const { updated, added, absent, collections, dropped, layouts } = changes;
  const lines: string[] = [];
  if (updated > 0) {
    lines.push(
      mode === "merge"
        ? `${count(updated, "cómic recibe", "cómics reciben")} progreso, marcadores o datos que ahora no tiene${updated === 1 ? "" : "n"}.`
        : `${count(updated, "cómic vuelve", "cómics vuelven")} a estar como en la copia.`,
    );
  }
  if (added > 0) {
    const missing =
      absent === 0
        ? ""
        : absent === added
          ? ` No está${absent === 1 ? "" : "n"} en este equipo: al importar su carpeta recuperará${absent === 1 ? "" : "n"} su progreso.`
          : ` ${count(absent, "no está", "no están")} en este equipo: al importar su carpeta recuperará${absent === 1 ? "" : "n"} su progreso.`;
    lines.push(`${count(added, "cómic se añade", "cómics se añaden")}.${missing}`);
  }
  if (collections > 0) lines.push(`${count(collections, "colección nueva o con cambios", "colecciones nuevas o con cambios")}.`);
  if (dropped > 0) lines.push(`${count(dropped, "colección desaparece", "colecciones desaparecen")}, porque no está${dropped === 1 ? "" : "n"} en la copia.`);
  if (layouts > 0) lines.push(`${count(layouts, "distribución del Bento", "distribuciones del Bento")}.`);
  return lines;
}

const UNITS = ["byte", "kilobyte", "megabyte", "gigabyte", "terabyte"] as const;

/** Tamaño para leer: «12 MB», «1,4 GB». */
export function formatBytes(bytes: number): string {
  const power = bytes < 1 ? 0 : Math.min(Math.floor(Math.log2(bytes) / 10), UNITS.length - 1);
  const value = bytes / 1024 ** power;
  return new Intl.NumberFormat("es", {
    style: "unit",
    unit: UNITS[power],
    maximumFractionDigits: power > 1 && value < 100 ? 1 : 0,
  }).format(value);
}
