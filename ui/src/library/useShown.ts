import { useMemo } from "react";
import type { Collection, Comic } from "../engine";
import { arrange, type Sort } from "./collection";
import { applyFilters, filtersKey, hasFilters, membershipOf, type Filters } from "./filters";
import { comicsIn, groupBy, placeKey, type Place } from "./places";
import { search, suggest } from "./search";

interface Options {
  comics: Comic[];
  collections: Collection[];
  place: Place;
  query: string;
  filters: Filters;
  sort: Sort;
}

/** Lo que se ve: los cómics del lugar que cumplen la búsqueda y los filtros, en orden. */
export function useShown({ comics, collections, place, query, filters, sort }: Options) {
  const searching = query.trim() !== "";
  // Textos en lugar de objetos: `place` y `filters` se crean en cada dibujado.
  const [key, chosen] = [placeKey(place), filtersKey(filters)];

  const membership = useMemo(() => membershipOf(collections), [collections]);
  const { comics: found, corrected } = useMemo(
    () => (searching ? search(comics, query, membership) : { comics, corrected: null }),
    [comics, query, searching, membership],
  );
  /** Lo que hay en el lugar, antes de filtrar. */
  const pool = useMemo(() => comicsIn(place, found, collections), [found, collections, key]);
  const shown = useMemo(
    () => arrange(applyFilters(pool, filters, membership), place.kind === "recent" ? "read" : sort),
    [pool, chosen, membership, sort, key],
  );
  /** Lo que se vería en toda la biblioteca con la misma búsqueda y los mismos filtros. */
  const everywhere = useMemo(
    () => (place.kind === "all" ? shown.length : applyFilters(found, filters, membership).length),
    [found, chosen, membership, shown, key],
  );
  const narrowed = searching || hasFilters(filters);
  const groups = useMemo(() => {
    if (place.kind !== "groups") return null;
    const all = groupBy(arrange(comics, "title"), place.field);
    if (!narrowed) return all;
    // Un grupo sale entero si contiene algo de lo que se pide.
    const matches = new Set(shown);
    return all.filter((group) => group.comics.some((comic) => matches.has(comic)));
  }, [comics, shown, key, narrowed]);
  const suggestions = useMemo(
    () => (searching ? suggest(comics, corrected ?? query, membership) : []),
    [comics, query, corrected, searching, membership],
  );
  return { key, searching, narrowed, corrected, membership, pool, shown, groups, everywhere, suggestions };
}
