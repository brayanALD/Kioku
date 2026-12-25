import { describe, expect, test } from "vitest";
import type { Collection } from "../engine";
import { comic } from "../testing";
import {
  activeFilters,
  applyFilters,
  facetsOf,
  filtersKey,
  formatName,
  hasFilters,
  membershipOf,
  NO_FILTERS,
  stateOf,
  toggleFilter,
  withFilter,
  type Filters,
} from "./filters";

const comics = [
  comic(1, "Akira", { path: "C:/1.cbz", manga: true, details: { author: "Otomo", genre: "Acción, Drama" } }),
  comic(2, "Akira", { path: "C:/2.PDF", manga: true, readOrder: 3, page: 4, details: { author: "Ótomo" } }),
  comic(3, "Faro", { path: "C:/3.cbz", readOrder: 5, page: 2, finished: true, favorite: true }),
  comic(4, "Faro", { path: "C:/Vol. 4", details: { genre: "drama" } }),
];
const collections: Collection[] = [
  { id: 7, name: "Verano", comics: [1, 3, 4], byHand: null },
  { id: 8, name: "Terror", comics: [2], byHand: null },
];
const membership = membershipOf(collections);
const ids = (filters: Filters) => applyFilters(comics, filters, membership).map(({ id }) => id);

describe("filtros", () => {
  test("los mangas de una colección, sin leer y en CBZ", () => {
    expect(ids({ kind: ["manga"], collection: ["7"], state: ["unread"], format: ["CBZ"] })).toEqual([1]);
  });

  test("dentro de un criterio se suman y entre criterios se cruzan", () => {
    expect(ids(NO_FILTERS)).toEqual([1, 2, 3, 4]);
    expect(ids({ state: ["unread", "reading"] })).toEqual([1, 2, 4]);
    expect(ids({ state: ["unread", "reading"], series: ["akira"] })).toEqual([1, 2]);
    expect(ids({ genre: ["drama"] })).toEqual([1, 4]);
    expect(ids({ favorite: ["yes"], state: ["unread"] })).toEqual([]);
  });

  test("releer un cómic no lo devuelve a pendientes", () => {
    expect(comics.map(stateOf)).toEqual(["unread", "reading", "read", "unread"]);
  });

  test("reconoce el formato, también el de las carpetas con un punto", () => {
    expect(comics.map(formatName)).toEqual(["CBZ", "PDF", "CBZ", "Carpeta"]);
  });

  test("cada valor dice cuántos quedarían con los demás filtros puestos", () => {
    const counts = (filters: Filters, criterion: Parameters<typeof facetsOf>[2]) =>
      facetsOf(comics, filters, criterion, membership).map(({ name, count }) => [name, count]);
    expect(counts({}, "author")).toEqual([["Otomo", 2]]);
    // El propio criterio no se resta: se puede cambiar de uno a otro.
    expect(counts({ format: ["CBZ"] }, "format")).toEqual([["Carpeta", 1], ["CBZ", 2], ["PDF", 1]]);
    expect(counts({ format: ["CBZ"] }, "collection")).toEqual([["Verano", 2]]);
    // Uno elegido que ya no tiene cómics sigue a la vista, para poder quitarlo.
    expect(counts({ format: ["PDF"], collection: ["7"] }, "format")).toEqual([["Carpeta", 1], ["CBZ", 2], ["PDF", 0]]);
  });

  test("se ponen y se quitan sin dejar restos", () => {
    const one = toggleFilter(NO_FILTERS, "format", "PDF");
    const two = toggleFilter(one, "format", "CBZ");
    expect(two).toEqual({ format: ["PDF", "CBZ"] });
    expect(hasFilters(toggleFilter(one, "format", "PDF"))).toBe(false);
    expect(withFilter({ ...two, state: ["read"] }, "format", [])).toEqual({ state: ["read"] });
    expect(filtersKey(two)).toBe(filtersKey({ format: ["CBZ", "PDF"] }));
  });

  test("los activos se nombran como en la biblioteca", () => {
    const filters = { state: ["unread"], series: ["akira"], collection: ["8", "99"] };
    expect(activeFilters(comics, filters, membership).map(({ name }) => name)).toEqual(["Sin leer", "Terror", "99", "Akira"]);
  });
});
