import { expect, test } from "vitest";
import { moveInBoard, moveInGrid, type Box } from "./roving";

test("en la cuadrícula las flechas siguen filas y columnas sin salirse", () => {
  // Tres filas: 4, 4 y 2.
  const grid = { count: 10, columns: 4, rows: 2 };
  const go = (key: string, from: number) => moveInGrid(key, from, grid);
  expect([go("ArrowRight", 3), go("ArrowDown", 1), go("ArrowUp", 5), go("ArrowUp", 2)]).toEqual([4, 5, 1, 2]);
  expect([go("ArrowDown", 7), go("ArrowDown", 9), go("ArrowRight", 9), go("ArrowLeft", 0)]).toEqual([9, 9, 9, 0]);
  expect([go("Home", 7), go("End", 2), go("PageDown", 0), go("PageUp", 9)]).toEqual([0, 9, 8, 1]);
  expect(go("Enter", 1)).toBeNull();
});

test("en el Bento se va a la tarjeta más cercana en esa dirección", () => {
  const box = (x: number, y: number, width: number, height: number): Box => ({ x, y, width, height });
  // Una grande, dos pequeñas a su derecha y dos anchas debajo.
  const boxes = [box(0, 0, 400, 400), box(410, 0, 100, 195), box(410, 205, 100, 195), box(0, 410, 250, 200), box(260, 410, 250, 200)];
  const go = (key: string, from: number) => moveInBoard(key, from, boxes, 600);
  expect([go("ArrowDown", 1), go("ArrowLeft", 2)]).toEqual([2, 0]);
  expect([1, 2]).toContain(go("ArrowRight", 0));
  expect([go("ArrowDown", 2), go("ArrowUp", 3), go("ArrowDown", 4)]).toEqual([4, 0, 4]);
  expect([go("Home", 4), go("End", 0)]).toEqual([0, 4]);
  expect(go("a", 0)).toBeNull();
});
