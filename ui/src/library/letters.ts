// Salto por letra en listas ordenadas por nombre.
import { plain } from "./places";

/** Con pocos elementos, desplazarse ya es rápido. */
const MIN_ITEMS = 60;
const MIN_LETTERS = 4;

/** Inicial de un nombre. Lo que no empieza por letra va junto, como en una agenda. */
export function initialOf(name: string): string {
  const [first = ""] = plain(name).replace(/^[^\p{L}\p{N}]+/u, "");
  return /[a-z]/.test(first) ? first.toUpperCase() : "#";
}

/** Primera posición de cada inicial, en el orden de la lista. Vacío si no merece la pena. */
export function lettersOf(names: readonly string[]): { letter: string; index: number }[] {
  if (names.length < MIN_ITEMS) return [];
  const letters = new Map<string, number>();
  names.forEach((name, index) => {
    const letter = initialOf(name);
    if (!letters.has(letter)) letters.set(letter, index);
  });
  return letters.size < MIN_LETTERS ? [] : [...letters].map(([letter, index]) => ({ letter, index }));
}

/** Siguiente elemento que empieza por lo escrito, o -1. Repetir una letra recorre los suyos. */
export function indexTyped(names: readonly string[], typed: string, from: number): number {
  const text = plain(typed);
  const repeated = new Set(text).size === 1;
  const start = repeated ? from + 1 : from;
  const wanted = repeated ? text.slice(0, 1) : text;
  for (let step = 0; step < names.length; step++) {
    const index = (start + step) % names.length;
    if (plain(names[index] ?? "").startsWith(wanted)) return index;
  }
  return -1;
}
