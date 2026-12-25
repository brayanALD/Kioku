import { ArrowLeft, ArrowRight, LibraryBig, RotateCcw, X } from "lucide-react";
import { useEffect, useRef } from "react";
import { readingStatus } from "../library/collection";
import { Cover } from "../library/Cover";
import type { Volume } from "../library/series";

interface Props {
  /** Extremo del cómic al que se llegó: su final (1) o su principio (-1). */
  side: -1 | 1;
  title: string;
  /** Tomo que sigue por ese lado, si lo hay. */
  volume: Volume | null;
  /** Hay otros cómics de su serie. */
  inSeries: boolean;
  onOpen: () => void;
  onLibrary: () => void;
  onRestart: () => void;
  onClose: () => void;
}

/** Al pasar el final o el principio de un tomo, ofrece el que sigue. */
export function VolumeCard({ side, title, volume, inSeries, onOpen, onLibrary, onRestart, onClose }: Props) {
  const main = useRef<HTMLButtonElement>(null);
  useEffect(() => main.current?.focus(), []);
  const ended = side > 0;
  return (
    <div className="volume-end" onClick={(event) => event.target === event.currentTarget && onClose()}>
      <section className="volume-card surface" role="dialog" aria-label={ended ? "Fin del tomo" : "Principio del tomo"}>
        {volume && <Cover comic={volume.comic} plain large />}
        <div className="volume-text">
          <p>{ended ? `Has terminado ${title}` : `Aquí empieza ${title}`}</p>
          {volume ? (
            <>
              <h2>
                <span>{ended ? "Siguiente" : "Anterior"}</span>
                {volume.comic.title}
              </h2>
              <p>
                {readingStatus(volume.comic)}
                {volume.gap && " · Entre los dos falta algún tomo en tu biblioteca"}
              </p>
            </>
          ) : (
            <>
              <h2>Fin</h2>
              {inSeries && <p>No tienes un tomo siguiente de esta serie en tu biblioteca.</p>}
            </>
          )}
          <div className="dialog-actions">
            {volume && (
              <button ref={main} className="button primary" onClick={onOpen}>
                {ended ? <ArrowRight /> : <ArrowLeft />}
                {ended ? "Leer el siguiente" : "Abrir el anterior"}
              </button>
            )}
            <button ref={volume ? undefined : main} className={volume ? "button" : "button primary"} onClick={onLibrary}>
              <LibraryBig />
              Volver a la biblioteca
            </button>
            {ended && !volume && (
              <button className="button" onClick={onRestart}>
                <RotateCcw />
                Leer desde el principio
              </button>
            )}
          </div>
        </div>
        <button className="button icon-only round" aria-label="Seguir aquí" title="Seguir aquí (Esc)" onClick={onClose}>
          <X />
        </button>
      </section>
    </div>
  );
}
