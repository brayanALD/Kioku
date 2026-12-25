// Buscar en el texto de una página. No conoce React ni cómo se lee el texto.
import type { Word } from "../engine";
import type { Area } from "../pageShape";
import { plain } from "../library/places";

export interface Hit {
  page: number;
  /** Texto de alrededor, partido en lo de antes, lo encontrado y lo de después. */
  snippet: readonly [before: string, match: string, after: string];
  /** Una zona por renglón. */
  areas: Area[];
}

/** Zona que se resalta en una página. */
export interface Mark {
  page: number;
  area: Area;
  /** Es el resultado que se está viendo. */
  current: boolean;
}

const WORDS_BEFORE = 5;
const WORDS_AFTER = 8;

/** Apariciones de una frase en una página, aunque cambie de renglón o de acentos. */
export function findIn(words: readonly Word[], query: string, page: number): Hit[] {
  const wanted = plain(query).replace(/\s+/g, " ");
  if (wanted === "") return [];
  let text = "";
  const starts = words.map(([word]) => {
    const start = text.length;
    text += `${plain(word)} `;
    return start;
  });
  /** Palabra que ocupa una posición del texto. */
  const wordAt = (position: number) => {
    let [low, high] = [0, starts.length - 1];
    while (low < high) {
      const middle = (low + high + 1) >> 1;
      if ((starts[middle] ?? 0) <= position) low = middle;
      else high = middle - 1;
    }
    return low;
  };

  const hits: Hit[] = [];
  for (let at = text.indexOf(wanted); at >= 0; at = text.indexOf(wanted, at + wanted.length)) {
    const [from, to] = [wordAt(at), wordAt(at + wanted.length - 1) + 1];
    const join = (start: number, end: number) =>
      words.slice(Math.max(0, start), end).map(([word]) => word).join(" ");
    hits.push({
      page,
      snippet: [join(from - WORDS_BEFORE, from), join(from, to), join(to, to + WORDS_AFTER)],
      areas: linesOf(words.slice(from, to)),
    });
  }
  return hits;
}

/** Une las palabras de un mismo renglón en una sola zona. */
function linesOf(words: readonly Word[]): Area[] {
  const lines: Area[] = [];
  for (const [, left, top, right, bottom] of words) {
    const last = lines.at(-1);
    const middle = (top + bottom) / 2;
    if (last && middle > last.y && middle < last.y + last.height && left >= last.x) {
      const end = Math.max(last.x + last.width, right);
      const [upper, lower] = [Math.min(last.y, top), Math.max(last.y + last.height, bottom)];
      Object.assign(last, { width: end - last.x, y: upper, height: lower - upper });
    } else {
      lines.push({ x: left, y: top, width: right - left, height: bottom - top });
    }
  }
  return lines;
}

/** Zona de la página entera vista sobre lo que queda al quitar sus márgenes. */
export const within = (area: Area, drawn: Area): Area => ({
  x: (area.x - drawn.x) / drawn.width,
  y: (area.y - drawn.y) / drawn.height,
  width: area.width / drawn.width,
  height: area.height / drawn.height,
});
