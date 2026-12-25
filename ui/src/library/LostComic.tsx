import { FileSearch, FolderSearch, Trash2 } from "lucide-react";
import { useState } from "react";
import { engine } from "../engine";
import { t } from "../i18n";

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
  const { common } = t;
  const text = t.library.lost;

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
          <strong>{title}</strong>
          {text.offline}
        </p>
        <button className="button" onClick={onClose}>
          {common.close}
        </button>
      </div>
    );
  }
  const locateButton = (
    <button className={stage === "lost" ? "button primary" : "button"} onClick={() => void locate()}>
      <FileSearch />
      {stage === "lost" ? text.locate : text.another}
    </button>
  );
  return (
    <div className="notice error" role="alert">
      <div>
        {stage === "lost" && (
          <p>
            {text.notFound[0]}
            <strong>{title}</strong>
            {text.notFound[1]}
            {others > 0 && text.others(others)}
          </p>
        )}
        {stage === "different" && (
          <p>
            {text.different[0]}
            <strong>{title}</strong>
            {text.different[1]}
            {text.pages(pages)}
            {text.useAsk}
          </p>
        )}
        {stage === "removing" && (
          <p>
            {text.removeAsk[0]}
            <strong>{title}</strong>
            {text.removeAsk[1]}
          </p>
        )}
        {error && <p>{error}</p>}
      </div>
      {stage === "different" && (
        <button
          className="button primary"
          onClick={() => engine.useLocatedComic(id).then(onFound, (reason) => setError(String(reason)))}
        >
          {text.use}
        </button>
      )}
      {stage !== "removing" && locateButton}
      {stage === "lost" && others > 0 && (
        <button className="button" onClick={onSearchFolder}>
          <FolderSearch />
          {text.searchFolder}
        </button>
      )}
      {stage === "lost" && (
        <button className="button" onClick={() => setStage("removing")}>
          <Trash2 />
          {common.remove}
        </button>
      )}
      {stage === "removing" && (
        <button className="button danger" onClick={onRemove}>
          {common.remove}
        </button>
      )}
      <button className="button" onClick={stage === "lost" ? onClose : () => setStage("lost")}>
        {stage === "lost" ? common.close : common.cancel}
      </button>
    </div>
  );
}

/** Qué hacer con todos los cómics que faltan, encima de su lista. */
export function LostComics({ count, onSearchFolder }: { count: number; onSearchFolder: () => void }) {
  return (
    <div className="notice">
      <p>{t.library.lost.several(count)}</p>
      <button className="button primary" onClick={onSearchFolder}>
        <FolderSearch />
        {t.library.lost.searchFolder}
      </button>
    </div>
  );
}
