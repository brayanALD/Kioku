import { describe, expect, test } from "vitest";
import { comic } from "../../testing";
import { moveBefore } from "../order";
import { boardsFor, spineWidth, type Group, type ShelfOptions } from "./boards";
import { shelfGroups } from "./groups";
import { clothColor } from "./tone";

const options: ShelfOptions<number> = {
  width: 600,
  size: 200,
  spines: true,
  scale: () => 1,
  pages: () => 200,
  front: () => false,
};
const group = (name: string, count: number, start = 0): Group<number> => ({
  name,
  items: Array.from({ length: count }, (_, index) => start + index),
});

describe("baldas", () => {
  test("nada se sale ni se monta, y cada libro sale una vez y en orden", () => {
    const boards = boardsFor([group("A", 40), group("B", 3, 40), group("C", 1, 43)], options);
    for (const { pieces } of boards) {
      pieces.forEach((piece, index) => {
        const before = pieces[index - 1];
        expect(piece.x).toBeGreaterThanOrEqual(before ? before.x + before.width : 0);
        expect(piece.x + piece.width).toBeLessThanOrEqual(options.width);
      });
    }
    const all = boards.flatMap(({ pieces }) => pieces);
    expect(all.map(({ item }) => item)).toEqual(Array.from({ length: 44 }, (_, index) => index));
    expect(all.map(({ index }) => index)).toEqual(all.map(({ item }) => item));
  });

  test("los grupos cortos comparten balda y sus nombres no se pisan", () => {
    const boards = boardsFor([group("A", 2), group("B", 2, 2), group("C", 2, 4)], options);
    expect(boards.map(({ labels }) => labels.map(({ name }) => name))).toEqual([["A", "B"], ["C"]]);
    const [first, second] = boards[0]?.labels ?? [];
    expect((first?.x ?? 0) + (first?.width ?? 0)).toBeLessThanOrEqual(second?.x ?? 0);
  });

  test("lo que se está leyendo se ve de frente", () => {
    const [board] = boardsFor([group("", 3)], { ...options, front: (item) => item === 1 });
    expect(board?.pieces.map(({ as }) => as)).toEqual(["spine", "cover", "spine"]);
    expect(board?.labels).toEqual([]);
  });

  test("el adelanto ocupa una sola balda y no descuadra lo que sigue", () => {
    const boards = boardsFor([{ ...group("Leyendo ahora", 20), highlight: true }, group("B", 4, 20)], options);
    const [first, second] = boards;
    expect(first?.labels).toMatchObject([{ name: "Leyendo ahora", count: 20 }]);
    expect(first?.pieces.every(({ as }) => as === "cover")).toBe(true);
    expect(second?.labels[0]?.name).toBe("B");
    const all = boards.flatMap(({ pieces }) => pieces);
    expect(all.map(({ index }) => index)).toEqual(all.map((_, at) => at));
  });

  test("un lomo siempre se puede pulsar y nunca parece una caja", () => {
    expect(spineWidth(1, 200)).toBeGreaterThanOrEqual(24);
    expect(spineWidth(5000, 200)).toBeLessThanOrEqual(46);
    expect(spineWidth(300, 200)).toBeGreaterThan(spineWidth(100, 200));
  });

  test("una balda más estrecha que un libro no se queda sin colocar nada", () => {
    const boards = boardsFor([group("A", 3)], { ...options, width: 40, spines: false });
    expect(boards.map(({ pieces }) => pieces.length)).toEqual([1, 1, 1]);
  });
});

describe("grupos de la estantería", () => {
  const all = [
    comic(1, "Faro"),
    comic(2, "faro", { readOrder: 5, page: 4 }),
    comic(3, "Sola"),
    comic(4),
    comic(5, "Tren", { readOrder: 9, page: 2 }),
    comic(6, "Tren"),
  ];
  const base = { place: { kind: "all" }, groups: null, shown: all, order: "title", narrowed: false } as const;
  const summary = (groups: ReturnType<typeof shelfGroups>) =>
    groups.map(({ name, items }) => [name, items.map(({ id }) => id)]);

  test("primero lo que se lee, luego las series y al final lo suelto", () => {
    expect(summary(shelfGroups(base))).toEqual([
      ["Leyendo ahora", [5, 2]],
      ["Faro", [1, 2]],
      ["Tren", [5, 6]],
      ["Sueltos", [3, 4]],
    ]);
  });

  test("al buscar no se repite nada", () => {
    expect(shelfGroups({ ...base, narrowed: true }).flatMap(({ items }) => items)).toHaveLength(all.length);
  });

  test("un orden que no es por nombre no se deshace en series", () => {
    expect(summary(shelfGroups({ ...base, place: { kind: "collection", id: 1 }, order: "manual" }))).toEqual([
      ["", [1, 2, 3, 4, 5, 6]],
    ]);
    expect(shelfGroups({ ...base, place: { kind: "recent" } })).toHaveLength(1);
  });

  test("en Series, cada una lleva a la suya", () => {
    const groups = [{ name: "Faro", comics: all.slice(0, 2) }];
    expect(shelfGroups({ ...base, place: { kind: "groups", field: "series" }, groups })).toEqual([
      { name: "Faro", items: all.slice(0, 2), place: { kind: "group", field: "series", value: "Faro" } },
    ]);
  });
});

test("ordenar a mano: uno o varios, delante de otro o al final", () => {
  const order = [1, 2, 3, 4, 5];
  expect(moveBefore(order, [4], 2)).toEqual([1, 4, 2, 3, 5]);
  expect(moveBefore(order, [1], null)).toEqual([2, 3, 4, 5, 1]);
  // Los elegidos conservan su orden, aunque se eligieran al revés.
  expect(moveBefore(order, [5, 2], 4)).toEqual([1, 3, 2, 5, 4]);
  // Soltarlos sobre uno de ellos los reúne ahí.
  expect(moveBefore(order, [2, 4], 4)).toEqual([1, 3, 2, 4, 5]);
  expect(moveBefore(order, [4, 5], 5)).toEqual([1, 2, 3, 4, 5]);
});

test("el color de la tapa es el que más se ve, y nunca muy claro", () => {
  const points = (...colors: (readonly [number, number, number])[]) => colors.flatMap((color) => [...color, 255]);
  const [r, g, b] = clothColor(points([230, 30, 30], [220, 40, 30], [240, 240, 240], [20, 60, 200]));
  expect(r).toBeCloseTo(0.5);
  expect(Math.max(g, b)).toBeLessThan(0.15);
  expect(Math.max(...clothColor(points([255, 255, 255])))).toBeLessThanOrEqual(0.5);
  expect(clothColor([]).every((value) => value > 0)).toBe(true);
});
