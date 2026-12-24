// Coloca tarjetas de distinto tamaño en una rejilla. No conoce React ni los cómics.
import type { Layout, Tile, TileSize, TileTarget } from "../../engine";
import { plain } from "../places";

/** Columnas y filas que ocupa cada tamaño. */
const SPANS: Record<TileSize, readonly [width: number, height: number]> = {
  small: [1, 2],
  medium: [2, 2],
  portrait: [2, 3],
  tall: [2, 4],
  wide: [3, 3],
  large: [4, 4],
};
/** Con cuatro columnas, tres dejarían un hueco difícil de rellenar. */
const NARROW: Partial<typeof SPANS> = { portrait: [2, 4], wide: [4, 3] };

export const MIN_COLUMNS = 4;
const MAX_COLUMNS = 24;
export const CELL_RANGE = [100, 200] as const;
export const GAP_RANGE = [4, 28] as const;
/** Alto de una fila respecto al ancho de una celda. */
export const ROW_RATIO = 0.77;

export const DEFAULTS: Omit<Layout, "name" | "tiles"> = { cell: 130, gap: 16, dense: true, showRest: true };

/** Siempre un número par: así las tarjetas de dos columnas encajan. */
export function columnsFor(width: number, cell: number, gap: number): number {
  const pairs = Math.round((width + gap) / (cell + gap) / 2);
  return Math.min(Math.max(pairs * 2, MIN_COLUMNS), MAX_COLUMNS);
}

/** Lugar de una tarjeta, en celdas. */
export interface Slot {
  column: number;
  row: number;
  width: number;
  height: number;
}

/**
 * Coloca las tarjetas en orden, cada una en el primer sitio donde cabe.
 *
 * Con `dense` se aprovechan también los huecos que quedaron atrás, y la tarjeta
 * que linda con un hueco pequeño crece una celda para taparlo.
 */
export function pack(sizes: readonly TileSize[], columns: number, dense: boolean): { slots: Slot[]; rows: number } {
  // Cada fila es un número: su bit n indica si la columna n está ocupada.
  const taken: number[] = [];
  const isFree = ({ column, row, width, height }: Slot) => {
    const mask = ((1 << width) - 1) << column;
    for (let y = row; y < row + height; y++) if ((taken[y] ?? 0) & mask) return false;
    return true;
  };
  const occupy = ({ column, row, width, height }: Slot) => {
    const mask = ((1 << width) - 1) << column;
    for (let y = row; y < row + height; y++) taken[y] = (taken[y] ?? 0) | mask;
  };

  const cursor = { row: 0, column: 0 };
  // La rejilla solo se llena: cada tamaño puede seguir donde acabó el anterior igual.
  const firstRow = new Map<TileSize, number>();
  const slots = sizes.map((size) => {
    const [width, height] = (columns === MIN_COLUMNS && NARROW[size]) || SPANS[size];
    let row = dense ? (firstRow.get(size) ?? 0) : cursor.row;
    let column = dense ? 0 : cursor.column;
    for (; ; row++, column = 0) {
      while (column + width <= columns && !isFree({ column, row, width, height })) column++;
      if (column + width <= columns) break;
    }
    const slot = { column, row, width, height };
    occupy(slot);
    firstRow.set(size, row);
    cursor.row = row;
    cursor.column = column + width;
    return slot;
  });

  if (dense) {
    // El final de la rejilla puede quedar irregular: ahí no hay huecos que tapar.
    const last = Math.max(0, ...slots.map((slot) => slot.row));
    for (const slot of slots) {
      const beside = { ...slot, column: slot.column + slot.width, width: 1 };
      if (beside.column < columns && slot.row < last && isFree(beside)) {
        slot.width++;
        occupy(beside);
      }
    }
    for (const slot of slots) {
      const below = { ...slot, row: slot.row + slot.height, height: 1 };
      if (below.row < last && isFree(below)) {
        slot.height++;
        occupy(below);
      }
    }
  }
  return { slots, rows: taken.length };
}

/** Identifica lo que muestra una tarjeta. */
export function targetKey(target: TileTarget): string {
  if (target.kind === "continue") return target.kind;
  return `${target.kind}-${target.kind === "series" ? plain(target.value) : target.value}`;
}

const keyOf = (tile: Tile) => targetKey(tile.target);

/** Lleva una tarjeta al sitio de otra; al final si `over` no es una de las elegidas. */
export function moveTile(tiles: Tile[], tile: Tile, over: string): Tile[] {
  const key = keyOf(tile);
  const known = tiles.find((other) => keyOf(other) === key);
  const others = tiles.filter((other) => other !== known);
  const to = tiles.findIndex((other) => keyOf(other) === over);
  others.splice(to < 0 ? others.length : to, 0, known ?? tile);
  return others;
}

/** Adelanta o atrasa una tarjeta un puesto. */
export function stepTile(tiles: Tile[], tile: Tile, step: -1 | 1): Tile[] {
  const at = tiles.findIndex((other) => keyOf(other) === keyOf(tile));
  if (at < 0) return [...tiles, tile];
  const neighbour = tiles[at + step];
  return neighbour ? moveTile(tiles, tile, keyOf(neighbour)) : tiles;
}

/** Cambia una tarjeta; si aún no estaba elegida, la añade al final. */
export function putTile(tiles: Tile[], tile: Tile): Tile[] {
  const key = keyOf(tile);
  return tiles.some((other) => keyOf(other) === key)
    ? tiles.map((other) => (keyOf(other) === key ? tile : other))
    : [...tiles, tile];
}

export const removeTile = (tiles: Tile[], target: TileTarget) =>
  tiles.filter((tile) => keyOf(tile) !== targetKey(target));
