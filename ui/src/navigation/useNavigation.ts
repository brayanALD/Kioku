import { useRef, useState } from "react";
import { NO_FILTERS, type Filters } from "../library/filters";
import { loadPlace, savePlace, type Place } from "../library/places";
import { beside, changeComic, changeLibrary, goUp, libraryAt, libraryStop, move, shownLibrary, start, visit, type History } from "./history";

/** Lugar que se ve y camino recorrido. Se recuerda el lugar al reabrir Kioku. */
export function useNavigation() {
  const [history, setHistory] = useState(() => start(loadPlace()));
  /** Posición de la lista. Cambia sin parar: no debe redibujar nada. */
  const scrollOffset = useRef(0);
  const { place, query, filters } = shownLibrary(history);

  /** Muestra otra parada tras anotar en la actual hasta dónde se había bajado. */
  function show(change: (history: History) => History) {
    const next = change(changeLibrary(history, { scroll: scrollOffset.current }));
    const shown = shownLibrary(next);
    scrollOffset.current = shown.scroll;
    savePlace(shown.place);
    setHistory(next);
  }

  return {
    place,
    query,
    filters,
    /** Distinto en cada parada: la lista se crea de nuevo y recupera su posición. */
    stop: libraryAt(history),
    scrollOffset,
    goTo: (next: Place, { query: text = "", filters: chosen = NO_FILTERS } = {}) =>
      show((from) => visit(from, libraryStop(next, text, chosen))),
    /** Cambia lo que se busca o se filtra sin salir del lugar. */
    refine(change: { query?: string; filters?: Filters }) {
      scrollOffset.current = 0;
      setHistory(changeLibrary(history, { ...change, scroll: 0 }));
    },
    up: () => show(goUp),
    opened: (id: number) => show((from) => visit(from, { kind: "comic", id })),
    changedComic: (id: number) => show((from) => changeComic(from, id)),
    /** Lo que hay un paso atrás o adelante, si lo hay. */
    beside: (step: -1 | 1) => beside(history, step),
    reading: history.stops[history.at]?.kind === "comic",
    move: (step: -1 | 1) => show((from) => move(from, step)),
  };
}

export type Navigation = ReturnType<typeof useNavigation>;
