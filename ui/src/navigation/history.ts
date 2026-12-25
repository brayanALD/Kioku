// Por dónde se ha pasado, como en un navegador. No conoce React.
import { filtersKey, NO_FILTERS, type Filters } from "../library/filters";
import { placeKey, type Place } from "../library/places";

/** Lo que muestra la biblioteca: un lugar, lo que se busca y se filtra en él y hasta dónde se bajó. */
export interface LibraryStop {
  kind: "library";
  place: Place;
  query: string;
  filters: Filters;
  scroll: number;
}

export type Stop = LibraryStop | { kind: "comic"; id: number };

export interface History {
  /** Nunca está vacía y siempre empieza en la biblioteca. */
  stops: readonly [LibraryStop, ...Stop[]];
  at: number;
}

const MAX_STOPS = 100;

export const libraryStop = (place: Place, query = "", filters = NO_FILTERS): LibraryStop => ({
  kind: "library",
  place,
  query,
  filters,
  scroll: 0,
});

export const start = (place: Place): History => ({ stops: [libraryStop(place)], at: 0 });

/** Lo que distingue a una parada de otra. La posición no cuenta. */
const keyOf = (stop: Stop) =>
  stop.kind === "comic" ? `comic ${stop.id}` : [placeKey(stop.place), stop.query, filtersKey(stop.filters)].join(" ");

/** Posición de la biblioteca que se ve, o que hay detrás del cómic abierto. */
export function libraryAt({ stops, at }: History): number {
  let index = at;
  while (index > 0 && stops[index]?.kind !== "library") index--;
  return index;
}

export function shownLibrary(history: History): LibraryStop {
  const stop = history.stops[libraryAt(history)];
  return stop?.kind === "library" ? stop : history.stops[0];
}

/** Va a un sitio nuevo. Lo que quedaba por delante se olvida. */
export function visit(history: History, stop: Stop): History {
  const here = history.stops[history.at];
  if (here && keyOf(here) === keyOf(stop)) return history;
  const [first, ...rest] = history.stops.slice(0, history.at + 1) as [LibraryStop, ...Stop[]];
  // La primera parada se conserva: siempre hay una biblioteca a la que volver.
  const kept = rest.slice(Math.max(0, rest.length - MAX_STOPS + 2));
  return { stops: [first, ...kept, stop], at: kept.length + 1 };
}

/** Cambia la biblioteca que se ve sin añadir un paso, como al buscar o filtrar. */
export function changeLibrary(history: History, change: Partial<Omit<LibraryStop, "kind">>): History {
  const index = libraryAt(history);
  const stops = history.stops.map((stop, at) =>
    at === index && stop.kind === "library" ? { ...stop, ...change } : stop,
  ) as unknown as History["stops"];
  return { ...history, stops };
}

/** Pone otro cómic en el sitio del que se está leyendo, como el siguiente tomo. */
export function changeComic(history: History, id: number): History {
  if (history.stops[history.at]?.kind !== "comic") return visit(history, { kind: "comic", id });
  const stops = history.stops.slice(0, history.at) as unknown as History["stops"];
  return { stops: [...stops, { kind: "comic", id }] as unknown as History["stops"], at: history.at };
}

/** Lo que hay un paso atrás (-1) o adelante (1). */
export const beside = ({ stops, at }: History, step: -1 | 1): Stop | undefined => stops[at + step];

export const move = (history: History, step: -1 | 1): History =>
  beside(history, step) ? { ...history, at: history.at + step } : history;

/** Lugar que contiene a otro: una serie está dentro de Series. */
export const parentOf = (place: Place): Place | null =>
  place.kind === "group" ? { kind: "groups", field: place.field } : null;

/** Sube un nivel. Si ya se venía de ahí, vuelve atrás y conserva su posición. */
export function goUp(history: History): History {
  const parent = parentOf(shownLibrary(history).place);
  if (!parent) return history;
  const before = beside(history, -1);
  const cameFrom = before?.kind === "library" && placeKey(before.place) === placeKey(parent);
  return cameFrom ? move(history, -1) : visit(history, libraryStop(parent));
}
