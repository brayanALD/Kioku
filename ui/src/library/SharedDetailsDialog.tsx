import { useEffect, useRef, useState } from "react";
import type { Comic, SharedDetails } from "../engine";
import { t } from "../i18n";
import { FIELDS } from "./places";

interface Props {
  comics: Comic[];
  onSave: (change: SharedDetails) => void;
  onClose: () => void;
}

/** Corrige los datos que varios cómics pueden tener iguales. Solo cambia lo que se toca. */
export function SharedDetailsDialog({ comics, onSave, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [change, setChange] = useState<SharedDetails>({});
  useEffect(() => dialog.current?.showModal(), []);
  const touched = Object.keys(change).length;
  const text = t.library.shared;

  return (
    <dialog ref={dialog} className="name-dialog shared-details" aria-label={text.title} onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onSave(change);
        }}
      >
        <h2>{text.heading(comics.length)}</h2>
        <p>{text.hint}</p>
        {FIELDS.map((field, index) => {
          const values = new Set(comics.map(({ details }) => details[field]));
          const [common = ""] = values.size === 1 ? values : [""];
          const value = change[field];
          return (
            <label key={field}>
              {t.common.fields[field]}
              <input
                className="field"
                value={value ?? common}
                placeholder={values.size > 1 && value === undefined ? text.different(values.size) : ""}
                maxLength={300}
                autoFocus={index === 0}
                onChange={(event) => setChange({ ...change, [field]: event.target.value })}
              />
              {value === "" && values.size > 0 && <small>{text.erased}</small>}
            </label>
          );
        })}
        <div className="dialog-actions">
          <button type="button" className="button" onClick={() => dialog.current?.close()}>
            {t.common.cancel}
          </button>
          <button className="button primary" disabled={touched === 0}>
            {t.common.save}
          </button>
        </div>
      </form>
    </dialog>
  );
}
