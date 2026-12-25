// Deshacer en Configuración. No conoce React.

/** Cambios seguidos, como los de un deslizador, que cuentan como uno. */
const PAUSE_MS = 700;
const MAX_STEPS = 50;

export interface Undo<T> {
  steps: readonly T[];
  /** Cuándo y en qué fue el último cambio. */
  last: { at: number; what: string } | null;
}

export const nothingToUndo: Undo<never> = { steps: [], last: null };

/** Anota lo que había antes de un cambio. `what` distingue un ajuste de otro. */
export function remember<T>({ steps, last }: Undo<T>, before: T, what: string, now: number): Undo<T> {
  const same = last !== null && last.what === what && now - last.at < PAUSE_MS;
  return { steps: same ? steps : [...steps, before].slice(-MAX_STEPS), last: { at: now, what } };
}

/** Lo que había antes del último cambio, o `null` si no queda nada por deshacer. */
export function takeBack<T>({ steps }: Undo<T>): { value: T; undo: Undo<T> } | null {
  const value = steps.at(-1);
  return value === undefined ? null : { value, undo: { steps: steps.slice(0, -1), last: null } };
}

/** Ajustes que cambian entre dos versiones, para saber si se sigue moviendo el mismo. */
export function difference(before: object, after: object): string {
  return Object.entries(after)
    .filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(before[key as keyof typeof before]))
    .map(([key, value]) => {
      const old = before[key as keyof typeof before] as unknown;
      const nested = value && old && typeof value === "object" && typeof old === "object" && !Array.isArray(value);
      return nested ? `${key}.${difference(old, value)}` : key;
    })
    .join();
}
