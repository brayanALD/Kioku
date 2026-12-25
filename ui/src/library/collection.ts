import type { Comic } from "../engine";

export const SORTS = ["title", "added", "read"] as const;
export type Sort = (typeof SORTS)[number];
/** Una colección también se puede ordenar a mano. */
export type Order = Sort | "manual";

export const collator = new Intl.Collator("es", { numeric: true, sensitivity: "base" });

const compare: Record<Sort, (a: Comic, b: Comic) => number> = {
  title: (a, b) => collator.compare(a.title, b.title) || a.id - b.id,
  added: (a, b) => b.id - a.id,
  read: (a, b) => (b.readOrder ?? 0) - (a.readOrder ?? 0) || compare.title(a, b),
};

export const arrange = (comics: readonly Comic[], sort: Sort): Comic[] => [...comics].sort(compare[sort]);

/** Se abrió alguna vez. Marcarlo como leído a mano no cuenta. */
export const wasOpened = (comic: Comic) => (comic.readOrder ?? 0) > 0;

/** Se terminó alguna vez. Releerlo no lo cambia. */
export const isFinished = (comic: Comic) => comic.finished;

/** Se está leyendo ahora, por primera vez o de nuevo. */
export const isUnderway = (comic: Comic) =>
  wasOpened(comic) && (!comic.finished || (comic.page > 0 && comic.page < comic.pageCount - 1));

export const readingStatus = (comic: Comic): string =>
  comic.lost ? `Falta su archivo · ${progressOf(comic)}` : progressOf(comic);

function progressOf(comic: Comic): string {
  if (comic.readOrder === null) return `Sin leer · ${comic.pageCount} págs.`;
  if (!comic.finished) return `Página ${comic.page + 1} de ${comic.pageCount}`;
  return isUnderway(comic) ? `Leído · releyendo, pág. ${comic.page + 1}` : "Leído";
}

/** Estado sin las páginas, donde ya tienen su propia columna. */
export function stateOf(comic: Comic): string {
  if (comic.lost) return "Falta su archivo";
  if (isUnderway(comic)) return `${comic.finished ? "Releyendo, pág." : "Página"} ${comic.page + 1}`;
  return comic.finished ? "Leído" : "Sin leer";
}

/** Parte leída, de 0 a 1, de un cómic a medias; `null` en los demás. */
export const partRead = (comic: Comic): number | null => (isUnderway(comic) ? comic.page / comic.pageCount : null);

const dayFormat = new Intl.DateTimeFormat("es", { day: "numeric", month: "short", year: "numeric" });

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
  if (daysAgo(0)) return "hoy";
  if (daysAgo(1)) return "ayer";
  return dayFormat.format(date);
}
