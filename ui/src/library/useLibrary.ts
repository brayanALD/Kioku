import { useCallback, useState } from "react";
import { engine, type Collection, type Comic } from "../engine";

/** Cómics y colecciones. Los comparten la biblioteca y el lector. */
export function useLibrary() {
  /** `null` hasta la primera lectura. */
  const [comics, setComics] = useState<Comic[] | null>(null);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [allComics, allCollections] = await Promise.all([engine.libraryComics(), engine.collections()]);
      setComics(allComics);
      setCollections(allCollections);
    } catch (reason) {
      setComics((current) => current ?? []);
      setError(String(reason));
    }
  }, []);

  /** Aplica un cambio y vuelve a leer la biblioteca, también si falla. */
  async function change(request: Promise<unknown>) {
    try {
      await request;
    } catch (reason) {
      setError(String(reason));
    }
    await refresh();
  }

  return { comics, collections, refresh, change, error, setError };
}

export type LibraryData = ReturnType<typeof useLibrary>;
