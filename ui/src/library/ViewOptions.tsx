import { BookCopy, Pencil, Trash2 } from "lucide-react";
import { Choice } from "../controls/Choice";
import { Select } from "../controls/Select";
import { t } from "../i18n";
import { COVER_SIZE } from "../preferences";
import type { Order } from "./collection";
import type { Suggestion } from "./search";
import { sortOptions, standingOptions, type Standing } from "./views";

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
  const text = t.library.options;
  return (
    <div className="view-options">
      {results && (results.text !== "" || results.corrected) && (
        <p className="results" role="status">
          {results.corrected && (
            <span>
              {t.library.results.nothingWith(results.query)} <strong>{t.library.results.quoted(results.corrected)}</strong>:{" "}
            </span>
          )}
          {results.text}
        </p>
      )}
      {collection && (
        <>
          <button className="chip" aria-label={text.renameCollection} title={text.renameCollection} onClick={collection.onRename}>
            <Pencil />
            <span className="chip-name">{text.rename}</span>
          </button>
          <button
            className="chip"
            aria-label={text.deleteCollection}
            title={text.deleteCollectionHint}
            onClick={collection.onDelete}
          >
            <Trash2 />
            <span className="chip-name">{t.common.delete}</span>
          </button>
        </>
      )}
      {(order || size !== null) && (
        <div className="view-order">
          {standing && <Choice label={text.books} value={standing} options={standingOptions()} onChange={onStanding} />}
          {order && (
            <label>
              <span className="order-label">{text.sortBy}</span>
              <Select
                label={text.sortBy}
                title={movable ? text.byHandHint : undefined}
                value={order}
                onChange={onOrder}
              >
                {byHand && <option value="manual">{movable ? text.byHandDrag : text.byHand}</option>}
                {sortOptions().map(([sort, name]) => (
                  <option key={sort} value={sort}>
                    {name}
                  </option>
                ))}
              </Select>
            </label>
          )}
          {size !== null && (
            <input
              type="range"
              aria-label={text.coverSize}
              title={text.coverSizeKey}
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
        <div className="suggestions" role="group" aria-label={text.suggestions}>
          {everywhere > 0 && (
            <button className="chip" onClick={onEverywhere}>
              <BookCopy />
              {text.everywhere(everywhere)}
            </button>
          )}
          {suggestions.map((suggestion) => (
            <button
              key={`${suggestion.criterion}-${suggestion.key}`}
              className="chip"
              title={text.filterBy(suggestion.label)}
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
