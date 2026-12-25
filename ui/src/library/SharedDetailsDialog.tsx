import { useEffect, useRef, useState } from "react";
import type { Comic, SharedDetails } from "../engine";

const FIELDS = [
  ["series", "Serie"],
  ["author", "Autor"],
  ["publisher", "Editorial"],
  ["genre", "Género"],
] as const satisfies readonly (readonly [keyof SharedDetails, string])[];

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

  return (
    <dialog ref={dialog} className="name-dialog shared-details" aria-label="Editar varios cómics" onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onSave(change);
        }}
      >
        <h2>Editar {comics.length === 1 ? "1 cómic" : `${comics.length} cómics`}</h2>
        <p>Lo que no toques se queda como está en cada uno. Los archivos no se modifican.</p>
        {FIELDS.map(([field, name], index) => {
          const values = new Set(comics.map(({ details }) => details[field]));
          const [common = ""] = values.size === 1 ? values : [""];
          const value = change[field];
          return (
            <label key={field}>
              {name}
              <input
                className="field"
                value={value ?? common}
                placeholder={values.size > 1 && value === undefined ? `${values.size} valores distintos` : ""}
                maxLength={300}
                autoFocus={index === 0}
                onChange={(event) => setChange({ ...change, [field]: event.target.value })}
              />
              {value === "" && values.size > 0 && <small>Se borrará de todos.</small>}
            </label>
          );
        })}
        <div className="dialog-actions">
          <button type="button" className="button" onClick={() => dialog.current?.close()}>
            Cancelar
          </button>
          <button className="button primary" disabled={touched === 0}>
            Guardar
          </button>
        </div>
      </form>
    </dialog>
  );
}
