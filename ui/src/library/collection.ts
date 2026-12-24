import type { Comic } from "../engine";

export const SECTIONS = ["all", "recent"] as const;
export type Section = (typeof SECTIONS)[number];

export const SORTS = ["title", "added", "read"] as const;
export type Sort = (typeof SORTS)[number];

const byTitle = new Intl.Collator("es", { numeric: true, sensitivity: "base" });

const compare: Record<Sort, (a: Comic, b: Comic) => number> = {
  title: (a, b) => byTitle.compare(a.title, b.title) || a.id - b.id,
  added: (a, b) => b.id - a.id,
  read: (a, b) => (b.readOrder ?? 0) - (a.readOrder ?? 0) || compare.title(a, b),
};

export function arrange(comics: Comic[], section: Section, sort: Sort): Comic[] {
  return section === "recent"
    ? comics.filter((comic) => comic.readOrder !== null).sort(compare.read)
    : [...comics].sort(compare[sort]);
}

export const isFinished = (comic: Comic) =>
  comic.readOrder !== null && comic.page === comic.pageCount - 1;

/** Lectura más reciente que sigue a medias. */
export function toContinue(comics: Comic[]): Comic | undefined {
  return arrange(comics, "recent", "read").find((comic) => !isFinished(comic));
}

export function readingStatus(comic: Comic): string {
  if (comic.readOrder === null) return `Sin leer · ${comic.pageCount} págs.`;
  if (isFinished(comic)) return "Leído";
  return `Página ${comic.page + 1} de ${comic.pageCount}`;
}
