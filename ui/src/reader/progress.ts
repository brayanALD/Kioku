/**
 * Guarda las páginas de una en una y en orden. Si se avanza más rápido de lo
 * que se guarda, omite las intermedias y conserva siempre la última.
 */
export function createProgressSaver(
  save: (page: number) => Promise<void>,
  onError: (error: unknown) => void,
) {
  let pending: number | null = null;
  let running: Promise<void> | null = null;

  async function drain() {
    while (pending !== null) {
      const page = pending;
      pending = null;
      try {
        await save(page);
      } catch (error) {
        onError(error);
      }
    }
    running = null;
  }

  return {
    push(page: number) {
      pending = page;
      running ??= drain();
    },
    /** Termina cuando no queda nada por guardar. */
    flush: () => running ?? Promise.resolve(),
  };
}
