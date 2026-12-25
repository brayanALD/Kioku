import { describe, expect, test } from "vitest";
import type { Place } from "../library/places";
import { beside, changeComic, changeLibrary, goUp, libraryStop, move, shownLibrary, start, visit } from "./history";

const all: Place = { kind: "all" };
const series: Place = { kind: "groups", field: "series" };
const akira: Place = { kind: "group", field: "series", value: "Akira" };

describe("historial", () => {
  test("volver recupera el lugar, la búsqueda y la posición, y avanzar los repite", () => {
    let history = changeLibrary(start(all), { query: "faro", filters: { state: ["unread"] }, scroll: 840 });
    history = visit(history, libraryStop({ kind: "favorites" }));
    expect(shownLibrary(history)).toMatchObject({ place: { kind: "favorites" }, query: "", scroll: 0 });
    const back = move(history, -1);
    expect(shownLibrary(back)).toMatchObject({ place: all, query: "faro", filters: { state: ["unread"] }, scroll: 840 });
    expect(shownLibrary(move(back, 1)).place).toEqual({ kind: "favorites" });
  });

  test("ir a otro sitio olvida lo que quedaba por delante", () => {
    const history = visit(move(visit(start(all), libraryStop(series)), -1), libraryStop({ kind: "recent" }));
    expect(beside(history, 1)).toBeUndefined();
    expect(history.stops).toHaveLength(2);
  });

  test("repetir el mismo sitio no añade pasos", () => {
    const history = visit(start(all), libraryStop(series));
    expect(visit(history, libraryStop(series))).toBe(history);
    expect(visit(history, libraryStop(series, "a")).stops).toHaveLength(3);
    expect(visit(history, libraryStop(series, "", { state: ["read"] })).stops).toHaveLength(3);
  });

  test("detrás de un cómic sigue su biblioteca, y se puede volver a abrir", () => {
    const place = changeLibrary(visit(start(all), libraryStop(akira)), { scroll: 300 });
    const reading = visit(place, { kind: "comic", id: 7 });
    expect(shownLibrary(reading)).toMatchObject({ place: akira, scroll: 300 });
    expect(beside(move(reading, -1), 1)).toEqual({ kind: "comic", id: 7 });
  });

  test("pasar al siguiente tomo no alarga el camino de vuelta", () => {
    const reading = changeComic(visit(start(akira), { kind: "comic", id: 7 }), 8);
    expect(reading.stops).toHaveLength(2);
    expect(beside(move(reading, -1), 1)).toEqual({ kind: "comic", id: 8 });
  });

  test("subir de una serie vuelve a la lista donde estaba", () => {
    const list = changeLibrary(visit(start(all), libraryStop(series)), { scroll: 500 });
    const inside = visit(list, libraryStop(akira));
    expect(shownLibrary(goUp(inside))).toMatchObject({ place: series, scroll: 500 });
    // Desde un cómic se puede llegar a una serie sin pasar por la lista.
    const direct = goUp(visit(start(all), libraryStop(akira)));
    expect(shownLibrary(direct).place).toEqual(series);
    const top = start(all);
    expect(goUp(top)).toBe(top);
  });

  test("no crece sin fin y conserva el principio", () => {
    let history = start(all);
    for (let step = 0; step < 500; step++) history = visit(history, libraryStop(step % 2 ? series : akira));
    expect(history.stops).toHaveLength(100);
    expect(history.at).toBe(99);
    expect(history.stops[0].place).toEqual(all);
  });
});
