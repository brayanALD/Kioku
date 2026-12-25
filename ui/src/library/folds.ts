// Qué está desplegado en la barra lateral. Se recuerda en este equipo: los números de las
// colecciones no significan nada en otro.
import { store, useStored } from "../stored";

const STORAGE_KEY = "kioku.sidebar";

export interface Folds {
  /** El apartado Colecciones entero está plegado. */
  folded: boolean;
  /** Colecciones que enseñan sus cómics. */
  open: readonly number[];
}

const NOTHING: Folds = { folded: false, open: [] };

export function readFolds(text: string | null): Folds {
  try {
    const saved = JSON.parse(text ?? "null") as Partial<Record<keyof Folds, unknown>> | null;
    if (typeof saved !== "object" || saved === null) return NOTHING;
    const open = Array.isArray(saved.open) ? saved.open.filter((id): id is number => Number.isInteger(id)) : [];
    return { folded: saved.folded === true, open: [...new Set(open)] };
  } catch {
    // Un valor ilegible equivale a no haber tocado nada.
    return NOTHING;
  }
}

/** Despliega o pliega una colección. Las que ya no existen se olvidan. */
export function toggleFold(folds: Folds, id: number, existing: readonly number[]): Folds {
  const open = folds.open.filter((other) => existing.includes(other));
  return { ...folds, open: open.includes(id) ? open.filter((other) => other !== id) : [...open, id] };
}

export function useFolds() {
  const folds = readFolds(useStored(STORAGE_KEY));
  return [folds, (next: Folds) => store(STORAGE_KEY, JSON.stringify(next))] as const;
}
