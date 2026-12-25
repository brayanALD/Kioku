import { BookCopy, Pencil, Trash2 } from "lucide-react";
import { Choice } from "../controls/Choice";
import { Select } from "../controls/Select";
import { COVER_SIZE } from "../preferences";
import type { Order } from "./collection";
import type { Suggestion } from "./search";
import { SORT_OPTIONS, STANDING_OPTIONS, type Standing } from "./views";

interface Props {
  /** Cuánto se ve. En el tablero, que mezcla cómics y series, es `null`. */
  results: { text: string; corrected: string | null; query: string } | null;
  suggestions: Suggestion[];
  onSuggestion: (suggestion: Suggestion) => void;
  /** Cómics de más que hay en el resto de la biblioteca; 0 si no hay más. */
  everywhere: number;
  onEverywhere: () => void;
  /** `null` si el lugar tiene su propio orden. */
  order: Order | null;
  onOrder: (order: Order) => void;
  /** Se ve una colección: se puede ordenar a mano. */
  byHand: boolean;
  /** Cómo se colocan los libros en la estantería; `null` en las demás vistas. */
  standing: Standing | null;
  onStanding: (standing: Standing) => void;
  /** `null` si las portadas no cambian de tamaño en esta vista. */
  size: number | null;
  onSize: (size: number) => void;
  /** Se pueden arrastrar para ordenarlos. */
  movable: boolean;
  /** Acciones de la colección que se está viendo. */
  collection: { onRename: () => void; onDelete: () => void } | null;
}

/** Resultado de la búsqueda, orden y tamaño de las portadas. */
export function ViewOptions(props: Props) {
  const { results, suggestions, onSuggestion, everywhere, onEverywhere, collection } = props;
  const { order, onOrder, byHand, standing, onStanding, size, onSize, movable } = props;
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
      {collection && (
        <>
          <button className="chip" aria-label="Renombrar la colección" title="Renombrar la colección" onClick={collection.onRename}>
            <Pencil />
            <span className="chip-name">Renombrar</span>
          </button>
          <button
            className="chip"
            aria-label="Eliminar la colección"
            title="Eliminar la colección. Sus cómics se quedan"
            onClick={collection.onDelete}
          >
            <Trash2 />
            <span className="chip-name">Eliminar</span>
          </button>
        </>
      )}
      {(order || size !== null) && (
        <div className="view-order">
          {standing && <Choice label="Libros" value={standing} options={STANDING_OPTIONS} onChange={onStanding} />}
          {order && (
            <label>
              <span className="order-label">Ordenar por</span>
              <Select
                label="Ordenar por"
                title={movable ? "Arrastra un cómic a su sitio, o muévelo con Ctrl y las flechas" : undefined}
                value={order}
                onChange={onOrder}
              >
                {byHand && <option value="manual">{movable ? "A mano: arrástralos" : "A mano"}</option>}
                {SORT_OPTIONS.map(([name, text]) => (
                  <option key={name} value={name}>
                    {text}
                  </option>
                ))}
              </Select>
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
      {(everywhere > 0 || suggestions.length > 0) && (
        <div className="suggestions" role="group" aria-label="Sugerencias de la búsqueda">
          {everywhere > 0 && (
            <button className="chip" onClick={onEverywhere}>
              <BookCopy />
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
        </div>
      )}
    </div>
  );
}
