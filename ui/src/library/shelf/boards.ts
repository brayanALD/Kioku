// Reparte los cómics en baldas. No conoce React ni dibuja nada.

export interface Piece<T> {
  /** Puesto en la lista, contando todos los grupos. */
  index: number;
  item: T;
  /** De frente, con su portada, o de canto, con su lomo. */
  as: "cover" | "spine";
  x: number;
  width: number;
  height: number;
}

export interface Group<T> {
  /** Vacío si no hace falta decirlo, como cuando no hay más grupos. */
  name: string;
  items: readonly T[];
  /** Un adelanto: todos de frente, y solo los que caben en una balda. */
  highlight?: boolean;
}

export interface Board<T> {
  pieces: Piece<T>[];
  /** Nombres en el borde de la balda, bajo el primer cómic de cada grupo. */
  labels: { name: string; count: number; group: number; x: number; width: number }[];
}

export interface ShelfOptions<T> {
  width: number;
  /** Alto de un cómic corriente. */
  size: number;
  spines: boolean;
  /** Alto respecto a un cómic corriente: el manga es más bajo. */
  scale: (item: T) => number;
  pages: (item: T) => number;
  /** El que se enseña de frente aunque los demás estén de canto. */
  front: (item: T) => boolean;
}

/** Sitio de una portada: ancho respecto a su alto. La que no encaje se dibuja algo menor. */
const COVER_RATIO = 2 / 3;
const GAP = 14;
const SPINE_GAP = 2;
const GROUP_GAP = 54;
/** Un nombre necesita sitio aunque su grupo tenga un solo cómic. */
const LABEL_WIDTH = 170;

/** Un lomo es más ancho cuantas más páginas, dentro de lo que se puede pulsar y leer. */
export const spineWidth = (pages: number, size: number) =>
  Math.round(Math.min(Math.max(17 + pages * 0.075, 24), 46) * Math.max(size / 210, 1));

/** Los grupos cortos comparten balda; los largos siguen en la de abajo. */
export function boardsFor<T>(groups: readonly Group<T>[], options: ShelfOptions<T>): Board<T>[] {
  const { width, size, spines, scale, pages, front } = options;
  const boards: Board<T>[] = [];
  let x = 0;
  let index = 0;
  const measure = (item: T, covers: boolean) => {
    const as: Piece<T>["as"] = covers || !spines || front(item) ? "cover" : "spine";
    const height = Math.round(size * scale(item));
    return { item, as, height, width: as === "cover" ? Math.round(height * COVER_RATIO) : spineWidth(pages(item), size) };
  };
  const between = (a: Piece<T>["as"], b: Piece<T>["as"]) => (a === "spine" && b === "spine" ? SPINE_GAP : GAP);
  groups.forEach((group, at) => {
    const books = group.items.map((item) => measure(item, group.highlight === true));
    const total = books.reduce((sum, book, index) => sum + book.width + (index > 0 ? between(books[index - 1]!.as, book.as) : 0), 0);
    let board = boards.at(-1);
    const least = group.name ? LABEL_WIDTH : 0;
    if (!board || x + GROUP_GAP + Math.max(total, least) > width) {
      board = { pieces: [], labels: [] };
      boards.push(board);
      x = 0;
    } else x += GROUP_GAP;
    const label = { name: group.name, count: group.items.length, group: at, x, width: 0 };
    if (group.name) board.labels.push(label);
    let before: Piece<T>["as"] | null = null;
    for (const book of books) {
      const gap = before ? between(before, book.as) : 0;
      if (before && x + gap + book.width > width) {
        if (group.highlight) break;
        board = { pieces: [], labels: [] };
        boards.push(board);
        x = 0;
      } else x += gap;
      board.pieces.push({ ...book, index: index++, x });
      x += book.width;
      before = book.as;
      if (board.labels.includes(label)) label.width = Math.max(x - label.x, LABEL_WIDTH);
    }
    if (board.labels.includes(label)) x = Math.max(x, label.x + LABEL_WIDTH);
  });
  return boards;
}
