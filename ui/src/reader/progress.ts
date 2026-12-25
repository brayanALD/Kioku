/**
 * Guarda las páginas de una en una y en orden. Si se avanza más rápido de lo
 * que se guarda, omite las intermedias y conserva siempre la última.
 */
export function createProgressSaver<T>(
  save: (progress: T) => Promise<void>,
  onError: (error: unknown) => void,
) {
  let pending: T | null = null;
  let running: Promise<void> | null = null;

  async function drain() {
    while (pending !== null) {
      const progress = pending;
      pending = null;
      try {
        await save(progress);
      } catch (error) {
        onError(error);
      }
    }
    running = null;
  }

  return {
    push(progress: T) {
      pending = progress;
      running ??= drain();
    },
    /** Termina cuando no queda nada por guardar. */
    flush: () => running ?? Promise.resolve(),
  };
}

/** Tras llegar al final de un salto, tiempo a partir del cual se ha leído y no solo mirado. */
export const STAY_MS = 5000;

/**
 * Decide si estar al final es haber terminado. Pasando páginas, lo es al llegar. De un salto
 * (`Fin`, la barra de páginas), solo si alguien se queda allí: entonces avisa con `onStayed`.
 */
export function createEnding(onStayed: () => void) {
  let waiting: ReturnType<typeof setTimeout> | undefined;
  return {
    /** Se está en otro sitio. `reading`: se ha llegado leyendo. Devuelve si se ha terminado. */
    arrive(atEnd: boolean, reading: boolean): boolean {
      clearTimeout(waiting);
      if (atEnd && !reading) waiting = setTimeout(onStayed, STAY_MS);
      return atEnd && reading;
    },
    stop: () => clearTimeout(waiting),
  };
}
