// Orden de los tomos de una serie. Ante la duda no propone nada: mejor eso que saltar a
// un cómic que no toca.
import type { Comic } from "../engine";
import { arrange, isUnderway, wasOpened } from "./collection";
import { plain } from "./places";

/** Tomo vecino. `gap` avisa de que entre los dos falta alguno en la biblioteca. */
export interface Volume {
  comic: Comic;
  gap: boolean;
}

export interface Neighbours {
  previous: Volume | null;
  next: Volume | null;
}

const NONE: Neighbours = { previous: null, next: null };

/** Lo que ocupa un tomo: "7" es [7, 7] y "11-20", [11, 20]. */
type Range = readonly [from: number, to: number];

function rangeOf(text: string): Range | null {
  const [, from, to = from] = /^(\d+(?:\.\d+)?)(?:\s*-\s*(\d+(?:\.\d+)?))?$/.exec(text.trim()) ?? [];
  if (from === undefined) return null;
  const range = [Number(from), Number(to)] as const;
  return range[0] <= range[1] ? range : null;
}

interface Position {
  volume: Range | null;
  number: Range | null;
}

const positionOf = ({ details }: Comic): Position => ({
  volume: rangeOf(details.volume),
  number: rangeOf(details.number),
});

/** Un dato que no se entiende, como "Especial", no permite saber el orden. */
const isClear = (comic: Comic, { volume, number }: Position) =>
  (volume !== null || number !== null) &&
  (volume !== null || !comic.details.volume) &&
  (number !== null || !comic.details.number);

/**
 * -1 si `a` va antes que `b`, 1 si va después y `null` si no se sabe o son el mismo tomo.
 * Solo se comparan tomos numerados de la misma forma.
 */
function order(a: Position, b: Position): -1 | 1 | null {
  if (!a.volume !== !b.volume || !a.number !== !b.number) return null;
  const compare = (one: Range | null, other: Range | null) =>
    !one || !other ? 0 : one[1] < other[0] ? -1 : one[0] > other[1] ? 1 : one[0] === other[0] && one[1] === other[1] ? 0 : null;
  const byVolume = compare(a.volume, b.volume);
  return byVolume === 0 ? compare(a.number, b.number) || null : byVolume;
}

/** Falta un tomo entero entre dos seguidos. Los decimales, como el 7.5, no cuentan. */
function hasGap(before: Position, after: Position): boolean {
  const last = before.number && after.number ? before.number : before.volume;
  const first = before.number && after.number ? after.number : after.volume;
  // Al cambiar de volumen, la numeración puede empezar de nuevo.
  if (before.number && before.volume && after.volume && before.volume[0] !== after.volume[0]) return false;
  return !!last && !!first && Math.floor(first[0]) > Math.floor(last[1]) + 1;
}

const extension = ({ path }: Comic) => path.split(".").pop()?.toLowerCase();
const folder = ({ path }: Comic) => path.replace(/[\\/][^\\/]*$/, "");

/** Todos los cómics de la misma serie, incluido él mismo. */
export function seriesOf(comics: readonly Comic[], comic: Comic): Comic[] {
  const name = plain(comic.details.series);
  if (!name) return [comic];
  return comics.filter((other) => plain(other.details.series) === name);
}

/** Tomo anterior y siguiente de un cómic en su serie. */
export function neighbours(comics: readonly Comic[], id: number | null): Neighbours {
  const comic = comics.find((other) => other.id === id);
  if (!comic || !comic.details.series.trim()) return NONE;
  const here = positionOf(comic);
  if (!isClear(comic, here)) return NONE;

  const publisher = plain(comic.details.publisher);
  let [previous, next]: [Comic | null, Comic | null] = [null, null];
  for (const other of seriesOf(comics, comic)) {
    const there = positionOf(other);
    if (other === comic || !isClear(other, there)) continue;
    // Dos series distintas pueden llamarse igual.
    const otherPublisher = plain(other.details.publisher);
    if (publisher && otherPublisher && publisher !== otherPublisher) continue;
    const side = order(there, here);
    if (side === 1) next = closest(next, other, comic, -1);
    if (side === -1) previous = closest(previous, other, comic, 1);
  }
  return {
    previous: previous && { comic: previous, gap: hasGap(positionOf(previous), here) },
    next: next && { comic: next, gap: hasGap(here, positionOf(next)) },
  };
}

/** De dos candidatos, el más cercano. Si son el mismo tomo, el más parecido al actual. */
function closest(known: Comic | null, other: Comic, current: Comic, wanted: -1 | 1): Comic {
  if (!known) return other;
  const side = order(positionOf(other), positionOf(known));
  if (side !== null) return side === wanted ? other : known;
  const likeness = (comic: Comic) =>
    Number(folder(comic) === folder(current)) * 2 + Number(extension(comic) === extension(current));
  return likeness(other) > likeness(known) ? other : known;
}

/** Lecturas recientes en las que se busca cómo seguir. */
const LOOK_BACK = 12;

/** Con qué seguir: lo último a medias o, si lo último se terminó, su siguiente tomo. */
export function toContinue(comics: readonly Comic[]): Comic | undefined {
  const recent = arrange(comics.filter(wasOpened), "read");
  for (const comic of recent.slice(0, LOOK_BACK)) {
    if (isUnderway(comic)) return comic;
    const next = comic.finished ? neighbours(comics, comic.id).next?.comic : null;
    if (next && !next.finished) return next;
  }
  return recent.find(isUnderway);
}
