import { FolderInput, FolderMinus, FolderSearch, FolderSync } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Switch } from "../../controls/Switch";
import { engine, type Folder } from "../../engine";
import { dayOf } from "../../library/collection";
import type { Importer } from "../../library/useImporter";

interface Props {
  importer: Importer;
  checkOnStart: boolean;
  onCheckOnStart: (check: boolean) => void;
}

/** Carpetas en las que se buscan cómics nuevos, siempre a petición. */
export function FolderCard({ importer, checkOnStart, onCheckOnStart }: Props) {
  const [folders, setFolders] = useState<Folder[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => engine.folders().then(setFolders, (reason) => setError(String(reason))), []);
  // Al terminar una revisión cambian sus fechas, y puede haber alguna más.
  useEffect(() => void (importer.running || load()), [load, importer.running]);

  const forget = (id: number) => engine.forgetFolder(id).then(load, (reason) => setError(String(reason)));
  return (
    <section className="surface settings-card" aria-label="Carpetas">
      <div>
        <h2>Carpetas</h2>
        <p>Kioku recuerda las carpetas que importas y busca en ellas cómics nuevos cuando se lo pides.</p>
      </div>
      {error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )}
      {folders?.length === 0 && <p>Todavía no hay ninguna. Añade la carpeta en la que guardas tus cómics.</p>}
      {folders && folders.length > 0 && (
        <ul className="data-rows">
          {folders.map((folder) => (
            <li key={folder.id} data-presence={folder.presence}>
              <span className="data-name">
                <strong title={folder.path}>{folder.path}</strong>
                <small>{describe(folder)}</small>
              </span>
              {folder.presence === "gone" && (
                <button className="button" disabled={importer.running} onClick={() => void importer.run({ replaces: folder.id })}>
                  <FolderSearch />
                  Localizar…
                </button>
              )}
              <button
                className="button icon-only"
                aria-label={`Dejar de buscar en ${folder.path}`}
                title="Dejar de buscar aquí. Sus cómics se quedan en la biblioteca"
                onClick={() => void forget(folder.id)}
              >
                <FolderMinus />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="data-actions">
        <button
          className={folders?.length ? "button primary" : "button"}
          disabled={importer.running || !folders?.length}
          onClick={() => void importer.run("review")}
        >
          <FolderSync />
          Buscar novedades
        </button>
        <button
          className={folders?.length === 0 ? "button primary" : "button"}
          disabled={importer.running}
          onClick={() => void importer.run("folder")}
        >
          <FolderInput />
          Añadir carpeta…
        </button>
      </div>
      <Switch
        label="Buscar novedades al abrir Kioku"
        hint="Solo avisa si encuentra algo o si falta algún cómic."
        checked={checkOnStart}
        onChange={onCheckOnStart}
      />
    </section>
  );
}

function describe({ presence, checkedAt }: Folder): string {
  if (presence === "offline") return "Su unidad no está conectada.";
  if (presence === "gone") return "Ya no está aquí. Si la has movido, localízala y sus cómics conservarán su progreso.";
  return checkedAt === null ? "Aún no se ha revisado." : `Revisada ${dayOf(checkedAt)}.`;
}
