import { useState } from "react";
import { coverUrl, type Comic } from "../engine";
import { isFinished } from "./collection";

interface Props {
  comic: Comic;
  /** Solo la imagen, sin avance ni favorito. */
  plain?: boolean;
}

/** Portada con avance de lectura. Si no se puede crear, muestra el título. */
export function Cover({ comic, plain = false }: Props) {
  // Se recuerda la ruta: si el archivo reaparece en otra, se vuelve a intentar.
  const [failedPath, setFailedPath] = useState<string | null>(null);
  const failed = failedPath === comic.path;
  const progress = isFinished(comic) ? 1 : comic.page / comic.pageCount;
  return (
    <span className="cover">
      {failed ? (
        <span className="cover-fallback">{comic.title}</span>
      ) : (
        <img src={coverUrl(comic.id)} alt="" draggable={false} onError={() => setFailedPath(comic.path)} />
      )}
      {!plain && comic.favorite && (
        <span className="cover-favorite" role="img" aria-label="Favorito">
          ★
        </span>
      )}
      {!plain && comic.readOrder !== null && (
        <span className="cover-progress" aria-hidden="true">
          <span style={{ width: `${progress * 100}%` }} />
        </span>
      )}
    </span>
  );
}
