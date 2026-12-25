import { FileSearch, FolderSearch, Trash2 } from "lucide-react";
import { useState } from "react";
import { engine } from "../engine";

interface Props {
  id: number;
  title: string;
  /** Su unidad no responde: no se sabe si el archivo sigue ahí. */
  offline: boolean;
  /** Otros cómics cuyo archivo también falta. */
  others: number;
  /** Busca en otra carpeta todos los que faltan. */
  onSearchFolder: () => void;
  /** Se encontró: ya se puede abrir. */
  onFound: () => void;
  onRemove: () => void;
  onClose: () => void;
}

/** Aviso de un cómic que ya no está donde estaba, con lo que se puede hacer. */
export function LostComic({ id, title, offline, others, onSearchFolder, onFound, onRemove, onClose }: Props) {
  const [stage, setStage] = useState<"lost" | "different" | "removing">("lost");
  const [pages, setPages] = useState(0);
  const [error, setError] = useState<string | null>(null);

  async function locate() {
    setError(null);
    try {
      const found = await engine.locateComic(id);
      if (found?.kind === "same") onFound();
      if (found?.kind === "different") {
        setPages(found.pages);
        setStage("different");
      }
    } catch (reason) {
      setError(String(reason));
    }
  }

  if (offline) {
    return (
      <div className="notice error" role="alert">
        <p>
          <strong>{title}</strong> está en una unidad que ahora no responde. Conéctala y ábrelo otra vez: no se ha
          perdido nada.
        </p>
        <button className="button" onClick={onClose}>
          Cerrar
        </button>
      </div>
    );
  }
  const locateButton = (
    <button className={stage === "lost" ? "button primary" : "button"} onClick={() => void locate()}>
      <FileSearch />
      {stage === "lost" ? "Localizar…" : "Elegir otro"}
    </button>
  );
  return (
    <div className="notice error" role="alert">
      <div>
        {stage === "lost" && (
          <p>
            No se encontró <strong>{title}</strong>. Si lo has movido, localízalo y conservará su progreso.
            {others > 0 && ` También ${others === 1 ? "falta otro cómic" : `faltan otros ${others}`}: busca su carpeta y se recuperarán juntos.`}
          </p>
        )}
        {stage === "different" && (
          <p>
            Ese archivo no es el que Kioku conocía de <strong>{title}</strong>: tiene{" "}
            {pages === 1 ? "1 página" : `${pages} páginas`}. ¿Usarlo de todos modos?
          </p>
        )}
        {stage === "removing" && (
          <p>
            ¿Quitar <strong>{title}</strong> de la biblioteca? Se perderán su progreso, sus marcadores y sus datos.
          </p>
        )}
        {error && <p>{error}</p>}
      </div>
      {stage === "different" && (
        <button
          className="button primary"
          onClick={() => engine.useLocatedComic(id).then(onFound, (reason) => setError(String(reason)))}
        >
          Usarlo
        </button>
      )}
      {stage !== "removing" && locateButton}
      {stage === "lost" && others > 0 && (
        <button className="button" onClick={onSearchFolder}>
          <FolderSearch />
          Buscar en una carpeta…
        </button>
      )}
      {stage === "lost" && (
        <button className="button" onClick={() => setStage("removing")}>
          <Trash2 />
          Quitar
        </button>
      )}
      {stage === "removing" && (
        <button className="button danger" onClick={onRemove}>
          Quitar
        </button>
      )}
      <button className="button" onClick={stage === "lost" ? onClose : () => setStage("lost")}>
        {stage === "lost" ? "Cerrar" : "Cancelar"}
      </button>
    </div>
  );
}

/** Qué hacer con todos los cómics que faltan, encima de su lista. */
export function LostComics({ count, onSearchFolder }: { count: number; onSearchFolder: () => void }) {
  return (
    <div className="notice">
      <p>
        {count === 1 ? "Kioku buscó el archivo de este cómic y no está" : `Kioku buscó los archivos de estos ${count} cómics y no están`}
        . Si has movido la carpeta, dile dónde: conservarán su progreso. Para quitarlos, usa Seleccionar.
      </p>
      <button className="button primary" onClick={onSearchFolder}>
        <FolderSearch />
        Buscar en una carpeta…
      </button>
    </div>
  );
}
