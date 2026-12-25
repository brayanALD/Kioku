import type { Collection, Comic } from "../engine";
import { collator, locale, t } from "../i18n";

export const SORTS = ["title", "added", "read"] as const;
export type Sort = (typeof SORTS)[number];
/** Una colección también se puede ordenar a mano. */
export type Order = Sort | "manual";

const compare: Record<Sort, (a: Comic, b: Comic) => number> = {
  title: (a, b) => collator.compare(a.title, b.title) || a.id - b.id,
  added: (a, b) => b.id - a.id,
  read: (a, b) => (b.readOrder ?? 0) - (a.readOrder ?? 0) || compare.title(a, b),
};

export const arrange = (comics: readonly Comic[], sort: Sort): Comic[] => [...comics].sort(compare[sort]);

/** Cómics de una colección, en el orden que le dio la persona o en el de la biblioteca. */
export function inOrder(collection: Collection, comics: readonly Comic[], sort: Sort): Comic[] {
  const known = new Map(comics.map((comic) => [comic.id, comic]));
  const own = collection.comics.flatMap((id) => known.get(id) ?? []);
  return collection.byHand ? own : arrange(own, sort);
}

/** Se abrió alguna vez. Marcarlo como leído a mano no cuenta. */
export const wasOpened = (comic: Comic) => (comic.readOrder ?? 0) > 0;

/** Se terminó alguna vez. Releerlo no lo cambia. */
export const isFinished = (comic: Comic) => comic.finished;

/** Se está leyendo ahora, por primera vez o de nuevo. */
export const isUnderway = (comic: Comic) =>
  wasOpened(comic) && (!comic.finished || (comic.page > 0 && comic.page < comic.pageCount - 1));

export const readingStatus = (comic: Comic): string =>
  comic.lost ? t.library.status.lostWith(progressOf(comic)) : progressOf(comic);

function progressOf(comic: Comic): string {
  const { status } = t.library;
  if (comic.readOrder === null) return status.unreadPages(comic.pageCount);
  if (!comic.finished) return status.pageOf(comic.page + 1, comic.pageCount);
  return isUnderway(comic) ? status.rereading(comic.page + 1) : status.read;
}

/** Estado sin las páginas, donde ya tienen su propia columna. */
export function stateOf(comic: Comic): string {
  const { status } = t.library;
  if (comic.lost) return status.lost;
  if (isUnderway(comic)) return (comic.finished ? status.rereadingShort : status.page)(comic.page + 1);
  return comic.finished ? status.read : status.unread;
}

/** Cómics que se ven al desplegar una colección en la barra. Con más, se haría interminable. */
const PEEK = 8;

/** Los que se enseñan de una lista larga: desde el que toca leer. */
export function peek(comics: readonly Comic[], most = PEEK): readonly Comic[] {
  const next = Math.max(comics.findIndex((comic) => isUnderway(comic) || !isFinished(comic)), 0);
  const start = Math.max(Math.min(next, comics.length - most), 0);
  return comics.slice(start, start + most);
}

/** Parte leída, de 0 a 1, de un cómic a medias; `null` en los demás. */
export const partRead = (comic: Comic): number | null => (isUnderway(comic) ? comic.page / comic.pageCount : null);

/** Día de la última lectura: "hoy", "ayer" o la fecha. */
export const readingDay = (comic: Comic): string | null => (comic.readAt === null ? null : dayOf(comic.readAt));

/** Día de un instante, en segundos desde 1970. */
export function dayOf(seconds: number): string {
  const date = new Date(seconds * 1000);
  const daysAgo = (days: number) => {
    const day = new Date();
    day.setDate(day.getDate() - days);
    return day.toDateString() === date.toDateString();
  };
  if (daysAgo(0)) return t.library.status.today;
  if (daysAgo(1)) return t.library.status.yesterday;
  return date.toLocaleDateString(locale(), { day: "numeric", month: "short", year: "numeric" });
}
