import { FileSearch, Trash2 } from "lucide-react";
import { useState } from "react";
import { engine } from "../engine";

interface Props {
  id: number;
  title: string;
  /** Se encontró: ya se puede abrir. */
  onFound: () => void;
  onRemove: () => void;
  onClose: () => void;
}

/** Aviso de un cómic que ya no está donde estaba, con lo que se puede hacer. */
export function LostComic({ id, title, onFound, onRemove, onClose }: Props) {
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
            No se encontró <strong>{title}</strong>. Si lo has movido, localízalo y conservará su progreso. Si está en
            un disco externo, conéctalo.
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
