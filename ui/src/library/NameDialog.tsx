import { useEffect, useRef, useState } from "react";
import { t } from "../i18n";

interface Props {
  title: string;
  initial: string;
  action: string;
  /** Si falla, el mensaje se muestra aquí y se puede corregir el nombre. */
  onSubmit: (name: string) => Promise<void>;
  onClose: () => void;
}

/** Pide el nombre de una colección. */
export function NameDialog({ title, initial, action, onSubmit, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => dialog.current?.showModal(), []);

  return (
    <dialog ref={dialog} className="name-dialog" aria-label={title} onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit(name).then(
            () => dialog.current?.close(),
            (reason) => setError(String(reason)),
          );
        }}
      >
        <h2>{title}</h2>
        <label>
          {t.library.collection.name}
          <input className="field" value={name} maxLength={80} autoFocus onChange={(event) => setName(event.target.value)} />
        </label>
        {error && <p role="alert">{error}</p>}
        <div className="dialog-actions">
          <button type="button" className="button" onClick={() => dialog.current?.close()}>
            {t.common.cancel}
          </button>
          <button className="button primary" disabled={!name.trim()}>
            {action}
          </button>
        </div>
      </form>
    </dialog>
  );
}
