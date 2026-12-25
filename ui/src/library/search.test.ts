import { describe, expect, test } from "vitest";
import { comic } from "../testing";
import { membershipOf } from "./filters";
import { mistakes, search, suggest } from "./search";

const comics = [
  ...[1, 5, 12, 15].map((number) =>
    comic(number, "El faro de Ámbar", {
      title: `El faro de Ámbar #${number}`,
      path: `C:/Faro ${String(number).padStart(2, "0")}.cbz`,
      details: { number: String(number), author: "Lucía Ferrer" },
    }),
  ),
  comic(20, "Robot Jardinero", { title: "Robot Jardinero Vol. 2 #1-10", path: "C:/r.pdf", details: { author: "Ibáñez", number: "1-10" } }),
];
const membership = membershipOf([{ id: 1, name: "Para el verano", comics: [20], byHand: null }]);
const ids = (query: string) => search(comics, query, membership).comics.map(({ id }) => id);

describe("búsqueda", () => {
  test("no distingue acentos ni orden, y mira todos los datos", () => {
    expect(ids("ambar 12")).toEqual([12]);
    expect(ids("12 FARO")).toEqual([12]);
    expect(ids("ibanez")).toEqual([20]);
    expect(ids("pdf")).toEqual([20]);
    expect(ids("verano")).toEqual([20]);
    expect(ids("  ")).toHaveLength(5);
  });

  test("un número es ese número, no otro que lo contiene", () => {
    expect(ids("faro 5")).toEqual([5]);
    expect(ids("faro #5")).toEqual([5]);
    expect(ids("faro 05")).toEqual([5]);
    // Sin terminar de escribir, sirve de principio; con un espacio detrás, ya no.
    expect(ids("faro 0")).toEqual([1, 5]);
    expect(ids("faro 0 ")).toEqual([]);
  });

  test("corrige erratas solo si no hay nada, y dice qué buscó", () => {
    expect(search(comics, "farro 12", membership)).toMatchObject({ corrected: "faro 12", comics: [{ id: 12 }] });
    expect(search(comics, "jardinreo", membership).corrected).toBe("jardinero");
    expect(search(comics, "faro", membership).corrected).toBeNull();
    // Muy distinto o muy corto: mejor nada que algo que no se ha pedido.
    expect(search(comics, "zanahoria", membership)).toEqual({ comics: [], corrected: null });
    expect(ids("fxo")).toEqual([]);
  });

  test("cuenta las erratas habituales", () => {
    expect([mistakes("faro", "faro"), mistakes("farro", "faro"), mistakes("afro", "faro"), mistakes("fro", "faro")]).toEqual([0, 1, 1, 1]);
    expect(mistakes("abcdef", "uvwxyz", 2)).toBe(2);
  });

  test("propone filtros por su nombre, con los que más cómics tienen delante", () => {
    expect(suggest(comics, "ferr", membership).map(({ label, count }) => [label, count])).toEqual([["Autor: Lucía Ferrer", 4]]);
    expect(suggest(comics, "a", membership)).toEqual([]);
    expect(suggest(comics, "faro 5", membership).map(({ criterion, key }) => [criterion, key])).toEqual([["series", "el faro de ambar"]]);
  });
});

test("lo que se recuerda entre búsquedas no se queda viejo", () => {
  const before = [comic(1, "Faro", { details: { author: "Ana" } }), comic(2, "Luna")];
  const alone = membershipOf([]);
  expect(search(before, "eva", alone).comics).toEqual([]);
  expect(suggest(before, "eva", alone)).toEqual([]);
  // Una corrección a mano llega como otro objeto; una colección nueva, como otra pertenencia.
  const after = [comic(1, "Faro", { details: { author: "Eva" } }), before[1]!];
  expect(search(after, "eva", alone).comics.map(({ id }) => id)).toEqual([1]);
  expect(suggest(after, "eva", alone).map(({ label }) => label)).toEqual(["Autor: Eva"]);
  const summer = membershipOf([{ id: 7, name: "Verano", comics: [2], byHand: null }]);
  expect(search(after, "verano", summer).comics.map(({ id }) => id)).toEqual([2]);
  expect(suggest(after, "verano", summer).map(({ label }) => label)).toEqual(["Colección: Verano"]);
});
