// Qué cómics van juntos en la estantería.
import type { Comic } from "../../engine";
import { arrange, isUnderway, type Order } from "../collection";
import { plain, type Group as NamedGroup, type Place } from "../places";
import type { Group } from "./boards";

export interface ShelfGroup extends Group<Comic> {
  /** Lugar que lo muestra solo, si existe. */
  place?: Place;
}

/** Lecturas a medias que caben de frente en la primera balda. */
const MAX_UNDERWAY = 8;

interface Options {
  place: Place;
  /** Series, autores o similares, si es lo que se está viendo. */
  groups: readonly NamedGroup[] | null;
  shown: readonly Comic[];
  order: Order;
  /** Se está buscando o filtrando. */
  narrowed: boolean;
}

export function shelfGroups({ place, groups, shown, order, narrowed }: Options): ShelfGroup[] {
  if (groups && place.kind === "groups") {
    const { field } = place;
    return groups.map(({ name, comics }) => ({ name, items: comics, place: { kind: "group", field, value: name } }));
  }
  const inSeries = place.kind === "group" && place.field === "series";
  // Un orden que no es por nombre se perdería al separar las series.
  const bySeries = order === "title" && !inSeries && place.kind !== "recent" ? series(shown) : [{ name: "", items: shown }];
  if (place.kind !== "all" || narrowed) return bySeries;
  const underway = arrange(shown.filter(isUnderway), "read").slice(0, MAX_UNDERWAY);
  return underway.length > 0 ? [{ name: "Leyendo ahora", items: underway, covers: true }, ...bySeries] : bySeries;
}

/** Cada serie con más de un tomo en su sitio, y lo demás junto al final. */
function series(comics: readonly Comic[]): ShelfGroup[] {
  const found = new Map<string, Comic[]>();
  for (const comic of comics) {
    const key = plain(comic.details.series);
    const known = found.get(key);
    if (known) known.push(comic);
    else found.set(key, [comic]);
  }
  const isSeries = (key: string) => key !== "" && (found.get(key)?.length ?? 0) > 1;
  const groups = [...found].flatMap<ShelfGroup>(([key, items]) => {
    const name = items[0]?.details.series ?? "";
    return isSeries(key) ? [{ name, items, place: { kind: "group", field: "series", value: name } }] : [];
  });
  const loose = comics.filter(({ details }) => !isSeries(plain(details.series)));
  if (loose.length === 0) return groups;
  return [...groups, { name: groups.length > 0 ? "Sueltos" : "", items: loose }];
}
