// Ayudas compartidas por las pruebas.
import type { Comic, ComicDetails } from "./engine";

const EMPTY: ComicDetails = { series: "", volume: "", number: "", title: "", author: "", publisher: "", genre: "" };

type Extra = Partial<Omit<Comic, "details">> & { details?: Partial<ComicDetails> };

/** Cómic de 20 páginas sin empezar. */
export const comic = (id: number, series = "", { details, ...extra }: Extra = {}): Comic => ({
  id,
  title: `${series || "Cómic"} ${id}`,
  details: { ...EMPTY, series, ...details },
  edited: false,
  path: `C:/${id}.cbz`,
  page: 0,
  pageCount: 20,
  readOrder: null,
  readAt: null,
  finished: false,
  manga: false,
  directionKnown: false,
  favorite: false,
  lost: false,
  ...extra,
});
