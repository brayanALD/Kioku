import { useState } from "react";
import type { Comic, ComicDetails } from "../engine";
import { isFinished, readingStatus } from "./collection";
import { Cover } from "./Cover";
import { DetailsForm } from "./DetailsForm";

const FACTS: [keyof ComicDetails, string][] = [
  ["series", "Serie"],
  ["author", "Autor"],
  ["publisher", "Editorial"],
  ["genre", "Género"],
];

interface Props {
  comic: Comic;
  onOpen: () => void;
  onEdit: (details: ComicDetails) => void;
  onDetect: () => void;
  onRemove: () => void;
  onClose: () => void;
}

export function Details({ comic, onOpen, onEdit, onDetect, onRemove, onClose }: Props) {
  const [confirming, setConfirming] = useState(false);
  const [editing, setEditing] = useState(false);
  const started = comic.readOrder !== null && !isFinished(comic);
  return (
    <aside
      className="details"
      aria-label="Detalles del cómic"
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        if (editing) setEditing(false);
        else onClose();
      }}
    >
      <Cover comic={comic} />
      <h2>{comic.title}</h2>
      <p>{readingStatus(comic)}</p>
      <button className="button primary" autoFocus onClick={onOpen}>
        {started ? "Continuar leyendo" : "Leer"}
      </button>
      <button className="button" onClick={onClose}>
        Cerrar detalles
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
            {FACTS.filter(([name]) => comic.details[name]).map(([name, label]) => (
              <div key={name}>
                <dt>{label}</dt>
                <dd>{comic.details[name]}</dd>
              </div>
            ))}
          </dl>
          <button className="button" onClick={() => setEditing(true)}>
            Editar datos
          </button>
        </>
      )}
      <h3>Archivo</h3>
      <p className="details-path">{comic.path}</p>
      {confirming ? (
        <div className="details-confirm" role="group" aria-label="Confirmar">
          <p>Se perderá el progreso guardado. El archivo no se borrará.</p>
          <button className="button danger" onClick={onRemove}>
            Quitar
          </button>
          <button className="button" autoFocus onClick={() => setConfirming(false)}>
            Cancelar
          </button>
        </div>
      ) : (
        <button className="button" onClick={() => setConfirming(true)}>
          Quitar de la biblioteca
        </button>
      )}
    </aside>
  );
}
