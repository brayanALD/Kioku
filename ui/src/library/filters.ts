// Filtros combinables de la biblioteca. No conoce React.
import type { Collection, Comic } from "../engine";
import { collator, t } from "../i18n";
import { isFinished } from "./collection";
import { maybeManga } from "./manga";
import { FIELDS, plain, valuesOf, type Field } from "./places";

export const CRITERIA = ["state", "favorite", "file", "kind", "format", "collection", ...FIELDS] as const;
export type Criterion = (typeof CRITERIA)[number];

/**
 * Valores elegidos de cada criterio. Dentro de uno se suman ("sin leer" o "en curso"); entre
 * varios se cruzan ("sin leer" y "PDF").
 */
export type Filters = Readonly<Partial<Record<Criterion, readonly string[]>>>;

export const NO_FILTERS: Filters = {};

export const STATES = ["unread", "reading", "read"] as const;
export type State = (typeof STATES)[number];

/** Cómo se lee un valor que no es un dato del cómic. */
function nameOf(criterion: Criterion, key: string): string {
  const { common, library } = t;
  const names: Partial<Record<Criterion, Record<string, string>>> = {
    state: library.filters.states,
    favorite: { yes: common.favorites },
    file: { lost: library.filters.file },
    kind: { manga: common.manga, western: common.western, maybe: library.filters.maybeManga },
    format: { [FOLDER]: library.folderFormat },
  };
  return names[criterion]?.[key] ?? key;
}

/** Empezado es haberlo abierto; terminado, haber llegado al final alguna vez. */
export const stateOf = (comic: Comic): State =>
  isFinished(comic) ? "read" : comic.readOrder === null ? "unread" : "reading";

const FOLDER = "folder";
const FORMATS: Record<string, string> = {
  cbz: "CBZ",
  zip: "CBZ",
  cbr: "CBR",
  rar: "CBR",
  cb7: "CB7",
  "7z": "CB7",
  cbt: "CBT",
  pdf: "PDF",
};

/** Formato por su extensión. Lo que no la tiene es una carpeta de imágenes. */
export function formatOf({ path }: Comic): string {
  const name = path.split(/[\\/]/).pop() ?? "";
  return FORMATS[name.split(".").pop()?.toLowerCase() ?? ""] ?? FOLDER;
}

/** El formato, tal como se lee. */
export const formatName = (comic: Comic) => nameOf("format", formatOf(comic));

/** Colecciones de cada cómic, por su número. */
export type Membership = ReadonlyMap<number, readonly Collection[]>;

export function membershipOf(collections: readonly Collection[]): Membership {
  const members = new Map<number, Collection[]>();
  for (const collection of collections) {
    for (const id of collection.comics) {
      const own = members.get(id);
      if (own) own.push(collection);
      else members.set(id, [collection]);
    }
  }
  return members;
}

/** Valor de un filtro: `key` lo identifica y `name` es como se lee. */
interface Value {
  key: string;
  name: string;
}

/** Quitar acentos a miles de nombres en cada cambio se nota; los distintos son pocos. */
const keys = new Map<string, string>();
function keyOf(name: string): string {
  let key = keys.get(name);
  if (key === undefined) keys.set(name, (key = plain(name)));
  return key;
}

function valuesFor(comic: Comic, criterion: Criterion, membership: Membership): Value[] {
  const named = (key: string) => [{ key, name: nameOf(criterion, key) }];
  switch (criterion) {
    case "state":
      return named(stateOf(comic));
    case "favorite":
      return comic.favorite ? named("yes") : [];
    case "file":
      return comic.lost ? named("lost") : [];
    case "kind":
      return [...named(comic.manga ? "manga" : "western"), ...(maybeManga(comic) ? named("maybe") : [])];
    case "format":
      return named(formatOf(comic));
    case "collection":
      return (membership.get(comic.id) ?? []).map(({ id, name }) => ({ key: String(id), name }));
    default:
      return valuesOf(comic, criterion satisfies Field).map((name) => ({ key: keyOf(name), name }));
  }
}

const used = (filters: Filters) => CRITERIA.filter((criterion) => (filters[criterion]?.length ?? 0) > 0);

/** Los cómics cuyo archivo falta. */
export const LOST: Filters = { file: ["lost"] };

/** Los que parecen manga y nadie lo ha confirmado. */
export const MAYBE_MANGA: Filters = { kind: ["maybe"] };

export const hasFilters = (filters: Filters) => used(filters).length > 0;

/** Cómics que cumplen todos los criterios, salvo `except`. */
export function applyFilters(
  comics: readonly Comic[],
  filters: Filters,
  membership: Membership,
  except?: Criterion,
): readonly Comic[] {
  const active = used(filters).filter((criterion) => criterion !== except);
  if (active.length === 0) return comics;
  return comics.filter((comic) =>
    active.every((criterion) =>
      valuesFor(comic, criterion, membership).some(({ key }) => filters[criterion]?.includes(key)),
    ),
  );
}

export interface Facet extends Value {
  /** Cómics que quedarían al elegirlo, con los demás criterios como están. */
  count: number;
  chosen: boolean;
}

/** Valores que se pueden elegir en un criterio. Los elegidos salen aunque no quede ninguno. */
export function facetsOf(
  comics: readonly Comic[],
  filters: Filters,
  criterion: Criterion,
  membership: Membership,
): Facet[] {
  const chosen = filters[criterion] ?? [];
  const facets = new Map<string, Facet>();
  // Los nombres salen de toda la lista: uno elegido puede haberse quedado sin cómics.
  if (chosen.length > 0) {
    for (const comic of comics) {
      for (const { key, name } of valuesFor(comic, criterion, membership)) {
        if (chosen.includes(key) && !facets.has(key)) facets.set(key, { key, name, count: 0, chosen: true });
      }
    }
  }
  for (const comic of applyFilters(comics, filters, membership, criterion)) {
    for (const { key, name } of valuesFor(comic, criterion, membership)) {
      const facet = facets.get(key);
      if (facet) facet.count++;
      else facets.set(key, { key, name, count: 1, chosen: false });
    }
  }
  return [...facets.values()].sort((a, b) => collator.compare(a.name, b.name));
}

/** Añade o quita un valor. Un criterio sin valores desaparece. */
export function toggleFilter(filters: Filters, criterion: Criterion, key: string): Filters {
  const chosen = filters[criterion] ?? [];
  const next = chosen.includes(key) ? chosen.filter((other) => other !== key) : [...chosen, key];
  return withFilter(filters, criterion, next);
}

export function withFilter(filters: Filters, criterion: Criterion, keys: readonly string[]): Filters {
  const { [criterion]: _, ...rest } = filters;
  return keys.length > 0 ? { ...rest, [criterion]: keys } : rest;
}

/** Filtros activos con su nombre, para enseñarlos y poder quitarlos de uno en uno. */
export function activeFilters(
  comics: readonly Comic[],
  filters: Filters,
  membership: Membership,
): { criterion: Criterion; key: string; name: string }[] {
  return used(filters).flatMap((criterion) => {
    const names = new Map(facetsOf(comics, filters, criterion, membership).map(({ key, name }) => [key, name]));
    return (filters[criterion] ?? []).map((key) => ({
      criterion,
      key,
      name: names.get(key) ?? nameOf(criterion, key),
    }));
  });
}

/** Igual para los mismos filtros, sin importar el orden en que se eligieron. */
export const filtersKey = (filters: Filters) =>
  JSON.stringify(used(filters).map((criterion) => [criterion, [...(filters[criterion] ?? [])].sort()]));
