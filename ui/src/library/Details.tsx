import { BookOpen, Check, Pencil, Plus, RotateCcw, Star, Trash2, X } from "lucide-react";
import { useState } from "react";
import { useReturnFocus } from "../controls/popup";
import type { Collection, Comic, ComicDetails } from "../engine";
import { isFinished, isUnderway, readingDay, readingStatus } from "./collection";
import { Cover } from "./Cover";
import { DetailsForm } from "./DetailsForm";
import { FIELDS, valuesOf, type Field } from "./places";

const FACT_NAMES: Record<Field, string> = {
  series: "Serie",
  author: "Autor",
  publisher: "Editorial",
  genre: "Género",
};

interface Props {
  comic: Comic;
  collections: Collection[];
  onOpen: () => void;
  onFavorite: (favorite: boolean) => void;
  onRead: (read: boolean) => void;
  /** Muestra los demás cómics con ese dato. */
  onExplore: (field: Field, value: string) => void;
  onCollection: (id: number, included: boolean) => void;
  onNewCollection: () => void;
  onEdit: (details: ComicDetails) => void;
  onDetect: () => void;
  onRemove: () => void;
  onClose: () => void;
}

export function Details(props: Props) {
  const { comic, collections, onOpen, onFavorite, onRead, onExplore, onCollection, onNewCollection } = props;
  const { onEdit, onDetect, onRemove, onClose } = props;
  useReturnFocus();
  const [confirming, setConfirming] = useState(false);
  const [editing, setEditing] = useState(false);
  const finished = isFinished(comic);
  const day = readingDay(comic);

  return (
    <aside
      className="details surface"
      aria-label="Detalles del cómic"
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        if (editing) setEditing(false);
        else onClose();
      }}
    >
      <div className="details-head">
        <span>Detalles</span>
        <button className="button icon-only" aria-label="Cerrar los detalles" title="Cerrar (Esc)" onClick={onClose}>
          <X />
        </button>
      </div>
      <div className="details-body">
        <Cover comic={comic} />
        <h2>{comic.title}</h2>
        <p>
          {readingStatus(comic)}
          {day && ` · última lectura: ${day}`}
        </p>
        <button className="button primary" autoFocus onClick={onOpen}>
          <BookOpen />
          {isUnderway(comic) ? "Continuar leyendo" : finished ? "Leer otra vez" : "Leer"}
        </button>
        <button className="button" aria-pressed={comic.favorite} onClick={() => onFavorite(!comic.favorite)}>
          <Star fill={comic.favorite ? "currentColor" : "none"} />
          {comic.favorite ? "En favoritos" : "Añadir a favoritos"}
        </button>
        <button className="button" onClick={() => onRead(!finished)}>
          {finished ? <RotateCcw /> : <Check />}
          {finished ? "Marcar como no leído" : "Marcar como leído"}
        </button>

        <h3>Datos</h3>
        {editing ? (
          <DetailsForm
            comic={comic}
            onSave={(details) => {
              setEditing(false);
              onEdit(details);
            }}
            onDetect={() => {
              setEditing(false);
              onDetect();
            }}
            onCancel={() => setEditing(false)}
          />
        ) : (
          <>
            <dl>
              {FIELDS.map((field) => [field, valuesOf(comic, field)] as const)
                .filter(([, values]) => values.length > 0)
                .map(([field, values]) => (
                  <div key={field}>
                    <dt>{FACT_NAMES[field]}</dt>
                    {values.map((value) => (
                      <dd key={value}>
                        <button className="link" onClick={() => onExplore(field, value)}>
                          {value}
                        </button>
                      </dd>
                    ))}
                  </div>
                ))}
            </dl>
            <button className="button" onClick={() => setEditing(true)}>
              <Pencil />
              Editar datos
            </button>
          </>
        )}

        <h3>Colecciones</h3>
        {collections.map(({ id, name, comics }) => (
          <label key={id} className="check">
            <input
              type="checkbox"
              checked={comics.includes(comic.id)}
              onChange={(event) => onCollection(id, event.target.checked)}
            />
            {name}
          </label>
        ))}
        <button className="button" onClick={onNewCollection}>
          <Plus />
          Nueva colección…
        </button>

        <h3>Archivo</h3>
        <p className="details-path">{comic.path}</p>
        {confirming ? (
          <div className="details-confirm" role="group" aria-label="Confirmar">
            <p>Se perderán el progreso, los marcadores y los datos corregidos. El archivo no se borrará.</p>
            <button className="button danger" onClick={onRemove}>
              Quitar
            </button>
            <button className="button" autoFocus onClick={() => setConfirming(false)}>
              Cancelar
            </button>
          </div>
        ) : (
          <button className="button" onClick={() => setConfirming(true)}>
            <Trash2 />
            Quitar de la biblioteca
          </button>
        )}
      </div>
    </aside>
  );
}
