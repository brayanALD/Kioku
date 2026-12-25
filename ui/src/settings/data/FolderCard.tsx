import { FolderInput, FolderMinus, FolderSearch, FolderSync } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Switch } from "../../controls/Switch";
import { engine, type Folder } from "../../engine";
import { t } from "../../i18n";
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
  const text = t.settings.folders;
  return (
    <section className="surface settings-card" aria-label={text.title}>
      <div>
        <h2>{text.title}</h2>
        <p>{text.hint}</p>
      </div>
      {error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )}
      {folders?.length === 0 && <p>{text.none}</p>}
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
                  {text.locate}
                </button>
              )}
              <button
                className="button icon-only"
                aria-label={text.forget(folder.path)}
                title={text.forgetHint}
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
          {text.review}
        </button>
        <button
          className={folders?.length === 0 ? "button primary" : "button"}
          disabled={importer.running}
          onClick={() => void importer.run("folder")}
        >
          <FolderInput />
          {text.add}
        </button>
      </div>
      <Switch
        label={text.onStart}
        hint={text.onStartHint}
        checked={checkOnStart}
        onChange={onCheckOnStart}
      />
    </section>
  );
}

function describe({ presence, checkedAt }: Folder): string {
  const text = t.settings.folders;
  if (presence === "offline") return text.offline;
  if (presence === "gone") return text.gone;
  return checkedAt === null ? text.never : text.checked(dayOf(checkedAt));
}
