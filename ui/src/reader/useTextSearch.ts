import { useEffect, useRef, useState } from "react";
import { engine, type Word } from "../engine";
import { findIn, type Hit } from "./text";

/** Suficientes para encontrar algo; con más, la frase es demasiado corta. */
const MAX_HITS = 300;

export interface TextSearch {
  query: string;
  hits: Hit[];
  /** Páginas ya miradas. */
  done: number;
  /** Ninguna de las páginas miradas tiene texto. */
  blank: boolean;
  /** Resultado que se está viendo. */
  current: number;
}

const NOTHING: TextSearch = { query: "", hits: [], done: 0, blank: true, current: 0 };

/** Busca página a página, y enseña lo que va encontrando. */
export function useTextSearch(openedId: number, pageCount: number) {
  const [state, setState] = useState(NOTHING);
  const words = useRef(new Map<number, Word[]>());
  const turn = useRef(0);
  useEffect(
    () => () => {
      turn.current++;
    },
    [],
  );

  async function search(query: string) {
    const own = ++turn.current;
    if (query.trim() === "") return setState(NOTHING);
    setState({ ...NOTHING, query });
    const hits: Hit[] = [];
    let blank = true;
    for (let page = 0; page < pageCount && hits.length < MAX_HITS; page++) {
      let text = words.current.get(page);
      if (!text) {
        // Una página que no se puede leer no detiene la búsqueda.
        text = await engine.pageWords(openedId, page).catch(() => []);
        words.current.set(page, text);
      }
      if (own !== turn.current) return;
      if (text.length > 0) blank = false;
      hits.push(...findIn(text, query, page));
      // Avisar en cada página sería más lento que buscar.
      if (page % 8 === 7 || page === pageCount - 1 || hits.length >= MAX_HITS) {
        const found = hits.slice(0, MAX_HITS);
        setState((before) => ({ ...before, hits: found, done: page + 1, blank }));
      }
    }
  }
  return { ...state, search, choose: (current: number) => setState((before) => ({ ...before, current })) };
}
