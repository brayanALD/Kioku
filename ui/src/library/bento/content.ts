// Decide qué tarjetas se ven: las elegidas, o una propuesta automática, y el resto.
import type { Collection, Comic, Layout, Tile, TileSize, TileTarget } from "../../engine";
import { isFinished } from "../collection";
import type { Card } from "../culture/choose";
import { comicsIn, groupBy, plain, valuesOf, type Field, type Group, type Place } from "../places";
import { toContinue } from "../series";
import { DEFAULTS, MIN_COLUMNS, targetKey } from "./layout";

/** Lo que dibuja una tarjeta: un cómic, un grupo que lleva a otro lugar o una ficha de cultura. */
export type Content =
  | { kind: "comic"; comic: Comic; current: boolean }
  | { kind: "group"; name: string; type: Field | "collection"; comics: Comic[]; place: Place }
  | { kind: "culture"; card: Card };

export interface Item {
  key: string;
  content: Content;
  size: TileSize;
  featured: boolean;
  /** Tiene su propia tarjeta; las demás son el resto de la biblioteca. */
  placed: boolean;
  /** `null` si no se puede guardar en una distribución, como un autor. */
  target: TileTarget | null;
}

/** Biblioteca preparada para buscar en ella lo que pide cada tarjeta. */
export interface Shelf {
  comics: Map<number, Comic>;
  collections: Collection[];
  /** Solo las que tienen varios cómics. */
  series: Map<string, Group>;
  current: Comic | undefined;
}

export function readShelf(comics: Comic[], collections: Collection[]): Shelf {
  return {
    comics: new Map(comics.map((comic) => [comic.id, comic])),
    collections,
    series: new Map(
      groupBy(comics, "series")
        .filter((group) => group.comics.length > 1)
        .map((group) => [plain(group.name), group]),
    ),
    current: toContinue(comics),
  };
}

const groupContent = ({ name, comics }: Group, field: Field): Content => ({
  kind: "group",
  name,
  type: field,
  comics,
  place: { kind: "group", field, value: name },
});

/** `null` si lo que mostraba ya no existe. */
export function contentOf(target: TileTarget, shelf: Shelf): Content | null {
  switch (target.kind) {
    case "continue":
      return shelf.current ? { kind: "comic", comic: shelf.current, current: true } : null;
    case "comic": {
      const comic = shelf.comics.get(target.value);
      return comic ? { kind: "comic", comic, current: false } : null;
    }
    case "series": {
      const group = shelf.series.get(plain(target.value));
      return group ? groupContent(group, "series") : null;
    }
    case "collection": {
      const collection = shelf.collections.find(({ id }) => id === target.value);
      if (!collection) return null;
      const place: Place = { kind: "collection", id: collection.id };
      const comics = comicsIn(place, [...shelf.comics.values()], shelf.collections);
      return { kind: "group", name: collection.name, type: "collection", comics, place };
    }
  }
}

export function contentName(content: Content): string {
  if (content.kind === "culture") return content.card.name;
  return content.kind === "comic" ? content.comic.title : content.name;
}

const newest = (comics: Comic[]) => Math.max(...comics.map((comic) => comic.id));
const lastRead = (comics: Comic[]) => Math.max(...comics.map((comic) => comic.readOrder ?? 0));

/**
 * Propuesta para quien no ha elegido nada: la lectura a medias, lo favorito o
 * recién llegado, las series más leídas y las colecciones.
 *
 * Depende de las columnas para llenar filas completas, sin huecos.
 */
export function automaticTiles(shelf: Shelf, columns: number): Tile[] {
  const tiles: Tile[] = [];
  const add = (target: TileTarget | undefined, size: TileSize) => {
    if (target) tiles.push({ target, size, featured: false });
  };
  const comics = [...shelf.comics.values()]
    .filter((comic) => comic !== shelf.current && !isFinished(comic))
    .sort((a, b) => Number(b.favorite) - Number(a.favorite) || b.id - a.id)
    .map((comic): TileTarget => ({ kind: "comic", value: comic.id }));
  const series = [...shelf.series.values()]
    .sort((a, b) => lastRead(b.comics) - lastRead(a.comics) || newest(b.comics) - newest(a.comics))
    .map(({ name }): TileTarget => ({ kind: "series", value: name }));
  const collections = shelf.collections
    .filter((collection) => collection.comics.length > 0)
    .map(({ id }): TileTarget => ({ kind: "collection", value: id }));

  add(shelf.current ? { kind: "continue" } : comics.shift(), "large");
  // A su lado, primero portadas altas y luego tarjetas medias, de dos en dos: si se
  // alternaran, las medias quedarían una junto a otra y el tablero, escalonado.
  const pairs = (columns - MIN_COLUMNS) / 2;
  const tall = Math.ceil(pairs / 2);
  for (let count = 0; count < tall; count++) add(comics.shift(), "tall");
  for (let count = 0; count < (pairs - tall) * 2; count++) add(series.shift() ?? comics.shift(), "medium");

  const wide = [collections.shift(), collections.shift() ?? series.shift()];
  if (wide[0] && wide[1]) {
    add(wide[0], "wide");
    for (let used = 6; used < columns; used += 2) add(comics.shift(), "portrait");
    add(wide[1], "wide");
  } else {
    add(wide[0], "medium");
  }
  for (const collection of collections) add(collection, "medium");
  return tiles;
}

/** Cada cuántas tarjetas sale una alta, para que el conjunto tenga ritmo. */
const RHYTHM = 9;

/** Tarjetas sin tamaño propio. `readable` usa solo las que muestran el título. */
export function flow(contents: Content[], readable = false): Item[] {
  return contents.map((content, index) => {
    const target: TileTarget | null =
      content.kind === "comic"
        ? { kind: "comic", value: content.comic.id }
        : content.kind === "group" && content.place.kind === "group" && content.place.field === "series"
          ? { kind: "series", value: content.name }
          : null;
    const small = content.kind === "comic" && !readable;
    return {
      key: target ? targetKey(target) : `group-${plain(content.kind === "group" ? content.name : "")}`,
      content,
      size: !readable && index % RHYTHM === RHYTHM - 1 ? "tall" : small ? "small" : "medium",
      featured: false,
      placed: false,
      target,
    };
  });
}

export const comicContents = (comics: Comic[]): Content[] =>
  comics.map((comic) => ({ kind: "comic", comic, current: false }));

export const groupContents = (groups: Group[], field: Field): Content[] =>
  groups.map((group) => groupContent(group, field));

/** Tarjetas de la biblioteca. Sin `layout`, la propuesta automática. */
export function board(layout: Layout | null, shelf: Shelf, comics: Comic[], columns: number): Item[] {
  const items = (layout?.tiles ?? automaticTiles(shelf, columns)).flatMap((tile): Item[] => {
    const content = contentOf(tile.target, shelf);
    return content ? [{ ...tile, key: targetKey(tile.target), content, placed: true }] : [];
  });
  if (!(layout ?? DEFAULTS).showRest) return items;

  const shown = new Set(items.map(({ key }) => key));
  if (shown.has("continue") && shelf.current) shown.add(`comic-${shelf.current.id}`);
  const rest: Content[] = [];
  for (const comic of comics) {
    const name = valuesOf(comic, "series")[0];
    const group = name === undefined ? undefined : shelf.series.get(plain(name));
    const key = group ? `series-${plain(group.name)}` : `comic-${comic.id}`;
    // Una serie sale una sola vez, en el sitio de su primer cómic.
    if (shown.has(key)) continue;
    shown.add(key);
    rest.push(group ? groupContent(group, "series") : { kind: "comic", comic, current: false });
  }
  return [...items, ...flow(rest)];
}
