import { useState } from "react";
import type { Comic } from "../engine";
import { isFinished, readingStatus } from "./collection";
import { Cover } from "./Cover";

interface Props {
  comic: Comic;
  onOpen: () => void;
  onRemove: () => void;
  onClose: () => void;
}

export function Details({ comic, onOpen, onRemove, onClose }: Props) {
  const [confirming, setConfirming] = useState(false);
  const started = comic.readOrder !== null && !isFinished(comic);
  return (
    <aside
      className="details"
      aria-label="Detalles del cómic"
      onKeyDown={(event) => event.key === "Escape" && onClose()}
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
