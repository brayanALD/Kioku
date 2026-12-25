import { describe, expect, it } from "vitest";
import { comic } from "../testing";
import { inOrder, peek } from "./collection";
import { readFolds, toggleFold } from "./folds";

describe("colecciones de la barra lateral", () => {
  it("cada una se despliega por su cuenta, y se olvidan las que ya no existen", () => {
    const some = readFolds('{"folded":false,"open":[3,9]}');
    expect(toggleFold(some, 5, [3, 5]).open).toEqual([3, 5]);
    expect(toggleFold(some, 3, [3, 5, 9]).open).toEqual([9]);
    expect(toggleFold({ folded: true, open: [] }, 5, [5])).toEqual({ folded: true, open: [5] });
  });

  it("lo guardado puede estar dañado", () => {
    for (const text of [null, "", "no es json", "7", "null", '{"open":"todas"}']) {
      expect(readFolds(text), String(text)).toEqual({ folded: false, open: [] });
    }
    expect(readFolds('{"folded":1,"open":[2,"3",2.5,2]}')).toEqual({ folded: false, open: [2] });
  });

  it("de una larga enseña ocho, desde el que toca leer", () => {
    const read = { readOrder: 1, page: 19, finished: true };
    const volumes = Array.from({ length: 30 }, (_, index) => comic(index + 1, "Faro", index < 12 ? read : {}));
    const ids = (list: readonly { id: number }[]) => list.map(({ id }) => id);
    expect(ids(peek(volumes))).toEqual([13, 14, 15, 16, 17, 18, 19, 20]);
    // Cerca del final siguen siendo ocho.
    expect(ids(peek(volumes.slice(0, 14)))).toEqual([7, 8, 9, 10, 11, 12, 13, 14]);
    expect(ids(peek(volumes.slice(0, 12)))).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(peek(volumes.slice(0, 3))).toHaveLength(3);
  });

  it("respeta el orden dado a mano", () => {
    const comics = [comic(1, "B"), comic(2, "A"), comic(3, "C")];
    const collection = { id: 1, name: "Mía", comics: [3, 1, 2, 99], byHand: true };
    expect(inOrder(collection, comics, "title").map(({ id }) => id)).toEqual([3, 1, 2]);
    expect(inOrder({ ...collection, byHand: null }, comics, "title").map(({ id }) => id)).toEqual([2, 1, 3]);
  });
});
