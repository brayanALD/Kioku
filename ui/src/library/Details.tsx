import { BookOpen, Check, Pencil, Plus, RotateCcw, Star, Trash2, X } from "lucide-react";
import { useState } from "react";
import { useReturnFocus } from "../controls/popup";
import type { Collection, Comic, ComicDetails } from "../engine";
import { t } from "../i18n";
import { isFinished, isUnderway, readingDay, readingStatus } from "./collection";
import { Cover } from "./Cover";
import { DetailsForm } from "./DetailsForm";
import { FIELDS, valuesOf, type Field } from "./places";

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
  const { common, library } = t;
  const text = library.details;
  const [confirming, setConfirming] = useState(false);
  const [editing, setEditing] = useState(false);
  const finished = isFinished(comic);
  const day = readingDay(comic);

  return (
    <aside
      className="details surface"
      aria-label={text.title}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        if (editing) setEditing(false);
        else onClose();
      }}
    >
      <div className="details-head">
        <span>{common.details}</span>
        <button className="button icon-only" aria-label={text.close} title={common.closeKey} onClick={onClose}>
          <X />
        </button>
      </div>
      <div className="details-body">
        <Cover comic={comic} />
        <h2>{comic.title}</h2>
        <p>
          {readingStatus(comic)}
          {day && text.lastRead(day)}
        </p>
        <button className="button primary" autoFocus onClick={onOpen}>
          <BookOpen />
          {isUnderway(comic) ? text.continue : finished ? text.readAgain : text.read}
        </button>
        <button className="button" aria-pressed={comic.favorite} onClick={() => onFavorite(!comic.favorite)}>
          <Star fill={comic.favorite ? "currentColor" : "none"} />
          {comic.favorite ? text.inFavorites : text.addFavorites}
        </button>
        <button className="button" onClick={() => onRead(!finished)}>
          {finished ? <RotateCcw /> : <Check />}
          {finished ? text.markUnread : text.markRead}
        </button>

        <h3>{text.data}</h3>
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
                    <dt>{common.fields[field]}</dt>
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
              {text.editData}
            </button>
          </>
        )}

        <h3>{common.collections}</h3>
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
          {common.newCollectionMore}
        </button>

        <h3>{text.file}</h3>
        <p className="details-path">{comic.path}</p>
        {confirming ? (
          <div className="details-confirm" role="group" aria-label={common.confirm}>
            <p>{text.removeAsk}</p>
            <button className="button danger" onClick={onRemove}>
              {common.remove}
            </button>
            <button className="button" autoFocus onClick={() => setConfirming(false)}>
              {common.cancel}
            </button>
          </div>
        ) : (
          <button className="button" onClick={() => setConfirming(true)}>
            <Trash2 />
            {text.remove}
          </button>
        )}
      </div>
    </aside>
  );
}
