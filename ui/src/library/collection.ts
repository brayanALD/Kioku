import type { Comic } from "../engine";

export const SORTS = ["title", "added", "read"] as const;
export type Sort = (typeof SORTS)[number];

export const collator = new Intl.Collator("es", { numeric: true, sensitivity: "base" });

const compare: Record<Sort, (a: Comic, b: Comic) => number> = {
  title: (a, b) => collator.compare(a.title, b.title) || a.id - b.id,
  added: (a, b) => b.id - a.id,
  read: (a, b) => (b.readOrder ?? 0) - (a.readOrder ?? 0) || compare.title(a, b),
};

export const arrange = (comics: Comic[], sort: Sort): Comic[] => [...comics].sort(compare[sort]);

/** Se abrió alguna vez. Marcarlo como leído a mano no cuenta. */
export const wasOpened = (comic: Comic) => (comic.readOrder ?? 0) > 0;

export const isFinished = (comic: Comic) =>
  comic.readOrder !== null && comic.page === comic.pageCount - 1;

/** Lectura más reciente que sigue a medias. */
export function toContinue(comics: Comic[]): Comic | undefined {
  return arrange(comics.filter(wasOpened), "read").find((comic) => !isFinished(comic));
}

export function readingStatus(comic: Comic): string {
  if (comic.readOrder === null) return `Sin leer · ${comic.pageCount} págs.`;
  if (isFinished(comic)) return "Leído";
  return `Página ${comic.page + 1} de ${comic.pageCount}`;
}

const dayFormat = new Intl.DateTimeFormat("es", { day: "numeric", month: "short", year: "numeric" });

/** Día de la última lectura: "hoy", "ayer" o la fecha. */
export function readingDay(comic: Comic): string | null {
  if (comic.readAt === null) return null;
  const date = new Date(comic.readAt * 1000);
  const daysAgo = (days: number) => {
    const day = new Date();
    day.setDate(day.getDate() - days);
    return day.toDateString() === date.toDateString();
  };
  if (daysAgo(0)) return "hoy";
  if (daysAgo(1)) return "ayer";
  return dayFormat.format(date);
}
