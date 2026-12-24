import { useCallback, useState } from "react";
import type { Collection, Comic } from "../engine";
import { collator, wasOpened } from "./collection";

/** Datos por los que se puede agrupar la biblioteca. */
export const FIELDS = ["series", "author", "publisher", "genre"] as const;
export type Field = (typeof FIELDS)[number];

/** Lugar de la biblioteca que se está viendo. */
export type Place =
  | { kind: "all" | "favorites" | "recent" }
  | { kind: "groups"; field: Field }
  | { kind: "group"; field: Field; value: string }
  | { kind: "collection"; id: number };

export interface Group {
  name: string;
  comics: Comic[];
}

/** Compara textos sin distinguir mayúsculas ni acentos. */
export const plain = (text: string) =>
  text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

/** Un cómic puede tener varios autores y géneros, separados por comas. */
export function valuesOf(comic: Comic, field: Field): string[] {
  const text = comic.details[field];
  const values = field === "author" || field === "genre" ? text.split(/[,;]/) : [text];
  return values.map((value) => value.trim()).filter(Boolean);
}

export function groupBy(comics: Comic[], field: Field): Group[] {
  const groups = new Map<string, Group>();
  for (const comic of comics) {
    for (const [key, name] of new Map(valuesOf(comic, field).map((value) => [plain(value), value]))) {
      const group = groups.get(key);
      if (group) group.comics.push(comic);
      else groups.set(key, { name, comics: [comic] });
    }
  }
  return [...groups.values()].sort((a, b) => collator.compare(a.name, b.name));
}

export function comicsIn(place: Place, comics: Comic[], collections: Collection[]): Comic[] {
  switch (place.kind) {
    case "favorites":
      return comics.filter((comic) => comic.favorite);
    case "recent":
      return comics.filter(wasOpened);
    case "group": {
      const wanted = plain(place.value);
      return comics.filter((comic) => valuesOf(comic, place.field).some((value) => plain(value) === wanted));
    }
    case "collection": {
      const members = new Set(collections.find(({ id }) => id === place.id)?.comics);
      return comics.filter((comic) => members.has(comic.id));
    }
    default:
      return comics;
  }
}

/** Cómics que contienen todas las palabras, en cualquiera de sus datos. */
export function search(comics: Comic[], query: string): Comic[] {
  const words = plain(query).split(/\s+/);
  return comics.filter((comic) => {
    const fileName = comic.path.split(/[\\/]/).pop() ?? "";
    const text = plain([comic.title, ...Object.values(comic.details), fileName].join(" "));
    return words.every((word) => text.includes(word));
  });
}

const STORAGE_KEY = "kioku.place";

export const placeKey = (place: Place) => JSON.stringify(place);

function load(): Place {
  try {
    const place = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
    const knownField = FIELDS.includes(place?.field);
    if (place?.kind === "groups" && knownField) return place;
    if (place?.kind === "group" && knownField && typeof place.value === "string") return place;
    if (place?.kind === "collection" && typeof place.id === "number") return place;
    if (["favorites", "recent"].includes(place?.kind)) return { kind: place.kind };
  } catch {
    // Un valor ilegible equivale a empezar en la biblioteca.
  }
  return { kind: "all" };
}

/** Lugar actual. Se recuerda al volver del lector y al reabrir Kioku. */
export function usePlace() {
  const [place, setPlace] = useState(load);
  const change = useCallback((next: Place) => {
    localStorage.setItem(STORAGE_KEY, placeKey(next));
    setPlace(next);
  }, []);
  return [place, change] as const;
}
