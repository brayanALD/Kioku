import { describe, expect, test } from "vitest";
import type { Comic, ComicDetails } from "../engine";
import { comic } from "../testing";
import { neighbours, seriesOf, toContinue } from "./series";

const volume = (id: number, details: Partial<ComicDetails>, extra: Partial<Omit<Comic, "details">> = {}) =>
  comic(id, "Faro", { details, ...extra });
const ids = (comics: Comic[], id: number) => {
  const { previous, next } = neighbours(comics, id);
  return [previous?.comic.id ?? null, next?.comic.id ?? null];
};

describe("tomos vecinos", () => {
  test("sigue el número, no el orden de llegada ni el del texto", () => {
    const comics = [volume(1, { number: "10" }), volume(2, { number: "2" }), volume(3, { number: "1" })];
    expect(ids(comics, 3)).toEqual([null, 2]);
    expect(ids(comics, 2)).toEqual([3, 1]);
    expect(neighbours(comics, 2).next?.gap).toBe(true);
    expect(neighbours(comics, 3).next?.gap).toBe(false);
  });

  test("entiende los tomos que reúnen varios números", () => {
    const comics = [volume(1, { number: "1-10" }), volume(2, { number: "11-20" }), volume(3, { number: "21" })];
    expect(ids(comics, 2)).toEqual([1, 3]);
    expect(neighbours(comics, 2).next?.gap).toBe(false);
    // El 5 ya está dentro del primero: no va antes ni después.
    expect(ids([...comics, volume(4, { number: "5" })], 1)).toEqual([null, 2]);
  });

  test("salta el mismo tomo en otro formato y prefiere el del actual", () => {
    const comics = [
      volume(1, { number: "1" }, { path: "C:/a/1.cbz" }),
      volume(2, { number: "1" }, { path: "C:/b/1.pdf" }),
      volume(3, { number: "2" }, { path: "C:/b/2.pdf" }),
      volume(4, { number: "2" }, { path: "C:/a/2.cbz" }),
    ];
    expect(ids(comics, 1)).toEqual([null, 4]);
    expect(ids(comics, 2)).toEqual([null, 3]);
  });

  test("ordena por volumen y después por número", () => {
    const comics = [
      volume(1, { volume: "1", number: "2" }),
      volume(2, { volume: "2", number: "1" }),
      volume(3, { volume: "1", number: "1" }),
    ];
    expect(ids(comics, 1)).toEqual([3, 2]);
    expect(neighbours(comics, 1).next?.gap).toBe(false);
  });

  test("si el orden no está claro, no propone nada", () => {
    const mixed = [volume(1, { volume: "1" }), volume(2, { number: "2" }), volume(3, { number: "Especial" }), volume(4, {})];
    for (const { id } of mixed) expect(ids(mixed, id)).toEqual([null, null]);
    expect(ids([comic(1), comic(2)], 1)).toEqual([null, null]);
    expect(neighbours(mixed, null)).toEqual({ previous: null, next: null });
  });

  test("nunca salta a otra serie ni a otra edición", () => {
    const comics = [
      volume(1, { number: "1", publisher: "Marea" }),
      comic(2, "Faros", { details: { number: "2" } }),
      volume(3, { number: "2", publisher: "Otra" }),
    ];
    expect(ids(comics, 1)).toEqual([null, null]);
    expect(ids([...comics, comic(4, "FARO", { details: { number: "3" } })], 1)).toEqual([null, 4]);
    expect(seriesOf(comics, comics[0]!).map(({ id }) => id)).toEqual([1, 3]);
  });
});

test("tras terminar un tomo se propone el siguiente", () => {
  const done = volume(1, { number: "1" }, { finished: true, page: 19, readOrder: 9 });
  const next = volume(2, { number: "2" });
  const half = comic(3, "Otra", { page: 4, readOrder: 5 });
  expect(toContinue([done, next, half])).toBe(next);
  expect(toContinue([done, { ...next, finished: true }, half])).toBe(half);
  expect(toContinue([{ ...done, readOrder: 2 }, next, half])).toBe(half);
  // Marcado a mano como leído: no es una lectura.
  expect(toContinue([{ ...done, readOrder: 0 }, next])).toBeUndefined();
});
