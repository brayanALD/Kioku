import { Check, FolderMinus, FolderPlus, MoveLeft, MoveRight, Pencil, Plus, RotateCcw, Star, StarOff, Trash2, X } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Menu } from "../controls/Menu";
import type { Collection, Comic, SharedDetails } from "../engine";
import { t } from "../i18n";
import { isFinished, isUnderway } from "./collection";
import { SharedDetailsDialog } from "./SharedDetailsDialog";

interface Props {
  /** Cómics elegidos, también los que ahora no se ven. */
  comics: Comic[];
  /** De ellos, los que la búsqueda o los filtros esconden. */
  hidden: number;
  /** Cómics que se están viendo. */
  shown: number;
  collections: Collection[];
  /** Colección en la que se está. */
  inside: Collection | undefined;
  onAll: () => void;
  onClear: () => void;
  onRead: (read: boolean) => void;
  onFavorite: (favorite: boolean) => void;
  onDirection: (rightToLeft: boolean) => void;
  onAdd: (collection: number) => void;
  onLeave: (collection: number) => void;
  onNewCollection: () => void;
  onEdit: (change: SharedDetails) => void;
  onRemove: () => void;
}

/** Algo que borra datos y conviene confirmar. */
interface Doubt {
  text: ReactNode;
  action: string;
  onConfirm: () => void;
}

/** Acciones sobre todos los cómics elegidos. Ocupa el sitio de los filtros. */
export function SelectionBar(props: Props) {
  const { comics, hidden, shown, collections, inside, onAll, onClear, onRead, onFavorite } = props;
  const [doubt, setDoubt] = useState<Doubt | null>(null);
  const [editing, setEditing] = useState(false);
  const count = comics.length;
  const { common } = t;
  const texts = t.library.selection;

  /** Cambiar el estado de un cómic a medias pierde la página por la que se iba. */
  function mark(read: boolean) {
    const halfway = comics.filter(isUnderway).length;
    if (halfway === 0) return onRead(read);
    setDoubt({
      text: texts.halfway(halfway),
      action: read ? texts.markRead : texts.markUnread,
      onConfirm: () => onRead(read),
    });
  }

  if (doubt) {
    return (
      <div className="selection-bar" role="alertdialog" aria-label={common.confirm}>
        <strong>{doubt.text}</strong>
        <button
          className="button danger"
          onClick={() => {
            setDoubt(null);
            doubt.onConfirm();
          }}
        >
          {doubt.action}
        </button>
        <button className="button" autoFocus onClick={() => setDoubt(null)}>
          {common.cancel}
        </button>
      </div>
    );
  }
  return (
    <div className="selection-bar" role="toolbar" aria-label={texts.title}>
      <strong role="status">
        {count === 0 ? texts.choose : texts.chosen(count)}
        {hidden > 0 && <small> · {texts.hidden(hidden)}</small>}
      </strong>
      {shown > count - hidden && (
        <button className="chip" title={texts.allHint} onClick={onAll}>
          {texts.all(shown)}
        </button>
      )}
      <div className="selection-actions">
        <Menu
          icon={Check}
          label={texts.state}
          disabled={count === 0}
          items={[
            { icon: Check, label: texts.markRead, onSelect: () => mark(true), disabled: comics.every(isFinished) },
            { icon: RotateCcw, label: texts.markUnread, onSelect: () => mark(false) },
          ]}
        />
        <Menu
          icon={FolderPlus}
          label={common.organize}
          disabled={count === 0}
          items={[
            { icon: Star, label: texts.addFavorites, onSelect: () => onFavorite(true) },
            { icon: StarOff, label: texts.removeFavorites, onSelect: () => onFavorite(false) },
            ...collections
              .filter((collection) => collection !== inside)
              .map(({ id, name }) => ({ icon: FolderPlus, label: texts.addTo(name), onSelect: () => props.onAdd(id) })),
            { icon: Plus, label: common.newCollectionMore, onSelect: props.onNewCollection },
            ...(inside
              ? [{ icon: FolderMinus, label: texts.takeOut(inside.name), onSelect: () => props.onLeave(inside.id) }]
              : []),
          ]}
        />
        <Menu
          icon={Pencil}
          label={common.edit}
          disabled={count === 0}
          items={[
            { icon: Pencil, label: texts.editShared, onSelect: () => setEditing(true) },
            { icon: MoveRight, label: texts.readWestern, onSelect: () => props.onDirection(false) },
            { icon: MoveLeft, label: texts.readManga, onSelect: () => props.onDirection(true) },
          ]}
        />
        <button
          className="button"
          disabled={count === 0}
          title={texts.removeHint}
          onClick={() =>
            setDoubt({
              text: texts.removeAsk(count),
              action: texts.removeAll(count),
              onConfirm: props.onRemove,
            })
          }
        >
          <Trash2 />
          <span>{common.remove}</span>
        </button>
      </div>
      <button className="button icon-only" aria-label={texts.leave} title={texts.leaveKey} onClick={onClear}>
        <X />
      </button>
      {editing && (
        <SharedDetailsDialog
          comics={comics}
          onSave={(change) => {
            setEditing(false);
            props.onEdit(change);
          }}
          onClose={() => setEditing(false)}
        />
      )}
    </div>
  );
}
