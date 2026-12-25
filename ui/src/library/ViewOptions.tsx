import { LibraryBig, Pencil, Trash2 } from "lucide-react";
import { COVER_SIZE } from "../preferences";
import type { Sort } from "./collection";
import type { Suggestion } from "./search";
import { SORT_OPTIONS } from "./views";

interface Props {
  /** Cuánto se ve. En el tablero, que mezcla cómics y series, es `null`. */
  results: { text: string; corrected: string | null; query: string } | null;
  suggestions: Suggestion[];
  onSuggestion: (suggestion: Suggestion) => void;
  /** Cómics de más que hay en el resto de la biblioteca; 0 si no hay más. */
  everywhere: number;
  onEverywhere: () => void;
  /** `null` si el lugar tiene su propio orden. */
  sort: Sort | null;
  onSort: (sort: Sort) => void;
  /** `null` si las portadas no cambian de tamaño en esta vista. */
  size: number | null;
  onSize: (size: number) => void;
  /** Acciones de la colección que se está viendo. */
  collection: { onRename: () => void; onDelete: () => void } | null;
}

/** Resultado de la búsqueda, orden y tamaño de las portadas. */
export function ViewOptions(props: Props) {
  const { results, suggestions, onSuggestion, everywhere, onEverywhere, sort, onSort, size, onSize, collection } = props;
  return (
    <div className="view-options">
      {results && (results.text !== "" || results.corrected) && (
        <p className="results" role="status">
          {results.corrected && (
            <span>
              Nada con «{results.query}». Se muestra <strong>«{results.corrected}»</strong>:{" "}
            </span>
          )}
          {results.text}
        </p>
      )}
      {everywhere > 0 && (
        <button className="chip" onClick={onEverywhere}>
          <LibraryBig />
          Ver los {everywhere} de toda la biblioteca
        </button>
      )}
      {suggestions.map((suggestion) => (
        <button
          key={`${suggestion.criterion}-${suggestion.key}`}
          className="chip"
          title={`Filtrar por ${suggestion.label}`}
          onClick={() => onSuggestion(suggestion)}
        >
          <span className="chip-name">{suggestion.label}</span> <small>{suggestion.count}</small>
        </button>
      ))}
      {collection && (
        <>
          <button className="chip" onClick={collection.onRename}>
            <Pencil />
            Renombrar
          </button>
          <button className="chip" onClick={collection.onDelete}>
            <Trash2 />
            Eliminar colección
          </button>
        </>
      )}
      {(sort || size !== null) && (
        <div className="view-order">
          {sort && (
            <label>
              <span>Ordenar por</span>
              <select className="select" aria-label="Ordenar por" value={sort} onChange={(event) => onSort(event.target.value as Sort)}>
                {SORT_OPTIONS.map(([name, text]) => (
                  <option key={name} value={name}>
                    {text}
                  </option>
                ))}
              </select>
            </label>
          )}
          {size !== null && (
            <input
              type="range"
              aria-label="Tamaño de las portadas"
              title="Tamaño de las portadas (Ctrl + rueda)"
              min={COVER_SIZE.min}
              max={COVER_SIZE.max}
              step={COVER_SIZE.step}
              value={size}
              onChange={(event) => onSize(Number(event.target.value))}
            />
          )}
        </div>
      )}
    </div>
  );
}
