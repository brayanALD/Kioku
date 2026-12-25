import { Check, FolderMinus, FolderPlus, MoveLeft, MoveRight, Pencil, Plus, RotateCcw, Star, StarOff, Trash2, X } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Menu } from "../controls/Menu";
import type { Collection, Comic, SharedDetails } from "../engine";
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

const many = (count: number) => (count === 1 ? "1 cómic" : `${count} cómics`);

/** Acciones sobre todos los cómics elegidos. Ocupa el sitio de los filtros. */
export function SelectionBar(props: Props) {
  const { comics, hidden, shown, collections, inside, onAll, onClear, onRead, onFavorite } = props;
  const [doubt, setDoubt] = useState<Doubt | null>(null);
  const [editing, setEditing] = useState(false);
  const count = comics.length;

  /** Cambiar el estado de un cómic a medias pierde la página por la que se iba. */
  function mark(read: boolean) {
    const halfway = comics.filter(isUnderway).length;
    if (halfway === 0) return onRead(read);
    setDoubt({
      text: `${halfway === 1 ? "Uno está" : `${halfway} están`} a medias: se perderá la página por la que ibas.`,
      action: read ? "Marcar como leídos" : "Marcar como no leídos",
      onConfirm: () => onRead(read),
    });
  }

  if (doubt) {
    return (
      <div className="selection-bar" role="alertdialog" aria-label="Confirmar">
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
          Cancelar
        </button>
      </div>
    );
  }
  return (
    <div className="selection-bar" role="toolbar" aria-label="Cómics seleccionados">
      <strong role="status">
        {count === 0 ? "Elige cómics" : count === 1 ? "1 seleccionado" : `${count} seleccionados`}
        {hidden > 0 && <small> · {hidden === 1 ? "1 no se ve" : `${hidden} no se ven`} ahora</small>}
      </strong>
      {shown > count - hidden && (
        <button className="chip" title="Elegir todos los que se ven (Ctrl + A)" onClick={onAll}>
          Todos ({shown})
        </button>
      )}
      <div className="selection-actions">
        <Menu
          icon={Check}
          label="Estado"
          disabled={count === 0}
          items={[
            { icon: Check, label: "Marcar como leídos", onSelect: () => mark(true), disabled: comics.every(isFinished) },
            { icon: RotateCcw, label: "Marcar como no leídos", onSelect: () => mark(false) },
          ]}
        />
        <Menu
          icon={FolderPlus}
          label="Organizar"
          disabled={count === 0}
          items={[
            { icon: Star, label: "Añadir a favoritos", onSelect: () => onFavorite(true) },
            { icon: StarOff, label: "Quitar de favoritos", onSelect: () => onFavorite(false) },
            ...collections
              .filter((collection) => collection !== inside)
              .map(({ id, name }) => ({ icon: FolderPlus, label: `Añadir a ${name}`, onSelect: () => props.onAdd(id) })),
            { icon: Plus, label: "Nueva colección…", onSelect: props.onNewCollection },
            ...(inside
              ? [{ icon: FolderMinus, label: `Sacar de ${inside.name}`, onSelect: () => props.onLeave(inside.id) }]
              : []),
          ]}
        />
        <Menu
          icon={Pencil}
          label="Editar"
          disabled={count === 0}
          items={[
            { icon: Pencil, label: "Serie, autor, editorial y género…", onSelect: () => setEditing(true) },
            { icon: MoveRight, label: "Leer como occidentales", onSelect: () => props.onDirection(false) },
            { icon: MoveLeft, label: "Leer como manga", onSelect: () => props.onDirection(true) },
          ]}
        />
        <button
          className="button"
          disabled={count === 0}
          title="Quitar de la biblioteca"
          onClick={() =>
            setDoubt({
              text: `¿Quitar ${many(count)} de la biblioteca? Se perderán su progreso y sus marcadores. Los archivos no se borran.`,
              action: `Quitar ${many(count)}`,
              onConfirm: props.onRemove,
            })
          }
        >
          <Trash2 />
          <span>Quitar</span>
        </button>
      </div>
      <button className="button icon-only" aria-label="Dejar de seleccionar" title="Dejar de seleccionar (Esc)" onClick={onClear}>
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
