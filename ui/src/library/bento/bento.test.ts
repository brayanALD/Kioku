import { describe, expect, test } from "vitest";
import type { Collection, Comic, Tile, TileSize, TileTarget } from "../../engine";
import { arrange } from "../collection";
import { automaticTiles, board, readShelf } from "./content";
import { columnsFor, DEFAULTS, moveTile, pack, putTile, removeTile, stepTile, targetKey, type Slot } from "./layout";

const comic = (id: number, series = "", extra: Partial<Comic> = {}): Comic => ({
  id,
  title: `${series || "Cómic"} ${id}`,
  details: { series, volume: "", number: "", title: "", author: "", publisher: "", genre: "" },
  edited: false,
  path: `C:/${id}.cbz`,
  page: 0,
  pageCount: 20,
  readOrder: null,
  readAt: null,
  favorite: false,
  ...extra,
});

/** Celdas vacías por encima de la última fila en la que empieza una tarjeta. */
function holes(slots: Slot[], columns: number): number {
  const last = Math.max(...slots.map(({ row }) => row));
  const cells = new Set<number>();
  for (const { column, row, width, height } of slots) {
    for (let y = row; y < row + height; y++) {
      for (let x = column; x < column + width; x++) {
        const cell = y * columns + x;
        expect(x, "dentro de la rejilla").toBeLessThan(columns);
        expect(cells.has(cell), "sin solaparse").toBe(false);
        cells.add(cell);
      }
    }
  }
  let empty = 0;
  for (let cell = 0; cell < last * columns; cell++) if (!cells.has(cell)) empty++;
  return empty;
}

describe("colocación", () => {
  test("las columnas siguen al ancho y nunca bajan de cuatro", () => {
    expect(columnsFor(1148, 130, 16)).toBe(8);
    expect(columnsFor(880, 130, 16)).toBe(6);
    expect(columnsFor(300, 130, 16)).toBe(4);
    expect(columnsFor(9000, 100, 4)).toBe(24);
  });

  test("respeta el orden y aprovecha los huecos si se pide", () => {
    const sizes: TileSize[] = ["wide", "large", "wide", "small"];
    const loose = pack(sizes, 8, false).slots;
    expect(loose.map(({ column, row }) => [column, row])).toEqual([
      [0, 0],
      [3, 0],
      [0, 3],
      [7, 3],
    ]);
    // La pequeña sube al hueco que quedó a la derecha de la grande.
    expect(pack(sizes, 8, true).slots[3]).toMatchObject({ column: 7, row: 0 });
  });

  test("ninguna combinación se solapa ni se sale", () => {
    const names: TileSize[] = ["small", "medium", "portrait", "tall", "wide", "large"];
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647);
    for (let round = 0; round < 200; round++) {
      const sizes = Array.from({ length: 1 + (random() % 40) }, () => names[random() % 6] ?? "small");
      const columns = 4 + 2 * (random() % 11);
      for (const dense of [true, false]) holes(pack(sizes, columns, dense).slots, columns);
    }
  });

  test("diez mil tarjetas se colocan al instante", () => {
    const sizes = Array.from({ length: 10_000 }, (_, index): TileSize => (index % 9 === 8 ? "tall" : "small"));
    const start = performance.now();
    const { slots } = pack(sizes, 8, true);
    expect(performance.now() - start).toBeLessThan(500);
    expect(holes(slots, 8)).toBe(0);
  });
});

describe("cambios", () => {
  const tile = (value: number): Tile => ({ target: { kind: "comic", value }, size: "small", featured: false });
  const order = (tiles: Tile[]) => tiles.map(({ target }) => target.kind === "comic" && target.value);
  const tiles = [1, 2, 3, 4].map(tile);

  test("mover en los dos sentidos y añadir", () => {
    expect(order(moveTile(tiles, tile(1), "comic-3"))).toEqual([2, 3, 1, 4]);
    expect(order(moveTile(tiles, tile(4), "comic-2"))).toEqual([1, 4, 2, 3]);
    expect(order(moveTile(tiles, tile(9), "comic-1"))).toEqual([9, 1, 2, 3, 4]);
    expect(order(moveTile(tiles, tile(1), "comic-99"))).toEqual([2, 3, 4, 1]);
    expect(order(stepTile(tiles, tile(2), 1))).toEqual([1, 3, 2, 4]);
    expect(stepTile(tiles, tile(4), 1)).toBe(tiles);
  });

  test("cambiar y quitar", () => {
    expect(putTile(tiles, { ...tile(2), size: "large" })[1]?.size).toBe("large");
    expect(order(putTile(tiles, tile(9)))).toEqual([1, 2, 3, 4, 9]);
    expect(order(removeTile(tiles, { kind: "comic", value: 3 }))).toEqual([1, 2, 4]);
    expect(targetKey({ kind: "series", value: " Ákira " })).toBe("series-akira");
  });
});

describe("contenido", () => {
  const collections: Collection[] = [
    { id: 1, name: "Verano", comics: [1, 2, 3] },
    { id: 2, name: "Vacía", comics: [] },
    { id: 3, name: "Tren", comics: [4] },
  ];
  const library = (count: number) =>
    Array.from({ length: count }, (_, index) =>
      comic(index + 1, index % 5 < 2 ? `Serie ${index % 14}` : "", { favorite: index === 6 }),
    );

  test("la propuesta automática no deja huecos con ningún ancho", () => {
    for (const reading of [true, false]) {
      const comics = library(120);
      if (reading) comics[9] = comic(10, "", { readOrder: 4, page: 3 });
      for (const own of [collections, []]) {
        const shelf = readShelf(comics, own);
        for (const columns of [4, 6, 8, 10, 12, 16]) {
          const items = board(null, shelf, arrange(comics, "title"), columns);
          const { slots } = pack(items.map(({ size }) => size), columns, true);
          expect(holes(slots, columns), `${columns} columnas`).toBe(0);
          expect(new Set(items.map(({ key }) => key)).size).toBe(items.length);
          expect(items[0]?.key).toBe(reading ? "continue" : "comic-7");
        }
      }
    }
  });

  test("el primer bloque es recto aunque haya pocos cómics", () => {
    const comics = [comic(1), ...Array.from({ length: 13 }, (_, index) => comic(index + 2, "Kumo"))];
    for (const columns of [4, 6, 8, 10, 12]) {
      const items = automaticTiles(readShelf(comics, []), columns);
      const { slots, rows } = pack(items.map(({ size }) => size), columns, true);
      const cells = slots.reduce((total, { width, height }) => total + width * height, 0);
      expect([rows, cells], `${columns} columnas`).toEqual([4, 4 * columns]);
    }
  });

  test("apenas deja huecos en bibliotecas al azar", () => {
    let seed = 11;
    const random = () => (seed = (seed * 16807) % 2147483647);
    let empty = 0;
    let total = 0;
    for (let round = 0; round < 150; round++) {
      const names = 1 + (random() % 30);
      const comics = Array.from({ length: 30 + (random() % 300) }, (_, index) =>
        comic(index + 1, random() % 100 < random() % 100 ? `Serie ${random() % names}` : ""),
      );
      const columns = 4 + 2 * (random() % 6);
      const items = board(null, readShelf(comics, collections), comics, columns);
      const { slots, rows } = pack(items.map(({ size }) => size), columns, true);
      empty += holes(slots, columns);
      total += rows * columns;
    }
    expect(empty / total).toBeLessThan(0.005);
  });

  test("bibliotecas de pocos cómics", () => {
    for (const count of [1, 2, 3, 5]) {
      const comics = library(count);
      const items = board(null, readShelf(comics, []), comics, 8);
      expect(items.length).toBeGreaterThan(0);
      expect(items.length).toBeLessThanOrEqual(count);
    }
    expect(automaticTiles(readShelf([], []), 8)).toEqual([]);
  });

  test("lo elegido va primero y el resto no se repite", () => {
    const comics = [comic(1, "Kumo"), comic(2, "Kumo"), comic(3), comic(4), comic(5, "Sola")];
    const targets: TileTarget[] = [
      { kind: "comic", value: 4 },
      { kind: "series", value: "KUMO" },
      { kind: "comic", value: 99 },
      { kind: "continue" },
      { kind: "collection", value: 1 },
    ];
    const layout = { ...DEFAULTS, name: "A", tiles: targets.map((target) => ({ target, size: "small" as const, featured: false })) };
    const shelf = readShelf(comics, collections);
    const keys = (showRest: boolean) => board({ ...layout, showRest }, shelf, comics, 8).map(({ key }) => key);
    expect(keys(false)).toEqual(["comic-4", "series-kumo", "collection-1"]);
    expect(keys(true)).toEqual(["comic-4", "series-kumo", "collection-1", "comic-3", "comic-5"]);
  });
});
