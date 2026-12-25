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
