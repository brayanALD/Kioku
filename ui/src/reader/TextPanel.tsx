import { ChevronDown, ChevronUp, Search } from "lucide-react";
import { useEffect, useState } from "react";
import type { TextSearch } from "./useTextSearch";

/** Espera desde la última tecla: buscar en cientos de páginas no es instantáneo. */
const TYPING_MS = 220;

interface Props {
  text: TextSearch & { search: (query: string) => Promise<void> };
  pageCount: number;
  onHit: (index: number) => void;
}

/** Busca palabras dentro de un PDF que guarde su texto. */
export function TextPanel({ text, pageCount, onHit }: Props) {
  const [typed, setTyped] = useState(text.query);
  const { hits, done, blank, current, query, search } = text;
  useEffect(() => {
    if (typed === query) return;
    const timer = window.setTimeout(() => void search(typed), TYPING_MS);
    return () => window.clearTimeout(timer);
  }, [typed]);
  const finished = done === pageCount || hits.length > 0;

  return (
    <>
      <label className="search">
        <Search />
        <input
          type="search"
          placeholder="Buscar en el texto"
          aria-label="Buscar en el texto"
          autoFocus
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || hits.length === 0) return;
            const step = event.shiftKey ? -1 : 1;
            onHit((current + step + hits.length) % hits.length);
          }}
        />
      </label>
      {query !== "" && (
        <div className="text-found" role="status">
          <span>
            {hits.length > 0
              ? `${current + 1} de ${hits.length}`
              : !finished
                ? `Buscando… página ${done} de ${pageCount}`
                : blank
                  ? "Este PDF son imágenes: no guarda texto en el que buscar."
                  : "No aparece en el texto."}
          </span>
          {hits.length > 1 && (
            <>
              <button
                className="button icon-only"
                aria-label="Resultado anterior"
                title="Resultado anterior (Mayús + Intro)"
                onClick={() => onHit((current - 1 + hits.length) % hits.length)}
              >
                <ChevronUp />
              </button>
              <button
                className="button icon-only"
                aria-label="Resultado siguiente"
                title="Resultado siguiente (Intro)"
                onClick={() => onHit((current + 1) % hits.length)}
              >
                <ChevronDown />
              </button>
            </>
          )}
        </div>
      )}
      <ol className="panel-body hits">
        {hits.map(({ page, snippet: [before, match, after] }, index) => (
          <li key={index}>
            <button aria-current={index === current || undefined} onClick={() => onHit(index)}>
              <small>Página {page + 1}</small>
              <span>
                {before} <mark>{match}</mark> {after}
              </span>
            </button>
          </li>
        ))}
      </ol>
    </>
  );
}
