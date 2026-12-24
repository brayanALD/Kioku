import { useState } from "react";
import type { Comic, ComicDetails } from "../engine";

const FIELDS: { name: keyof ComicDetails; label: string; short?: boolean }[] = [
  { name: "series", label: "Serie" },
  { name: "volume", label: "Volumen", short: true },
  { name: "number", label: "Número", short: true },
  { name: "title", label: "Título" },
  { name: "author", label: "Autor" },
  { name: "publisher", label: "Editorial" },
  { name: "genre", label: "Género" },
];

interface Props {
  comic: Comic;
  onSave: (details: ComicDetails) => void;
  onDetect: () => void;
  onCancel: () => void;
}

/** Corrige los datos de un cómic. El archivo no se modifica. */
export function DetailsForm({ comic, onSave, onDetect, onCancel }: Props) {
  const [details, setDetails] = useState(comic.details);
  return (
    <form
      className="details-form"
      onSubmit={(event) => {
        event.preventDefault();
        onSave(details);
      }}
    >
      {FIELDS.map(({ name, label, short }, index) => (
        <label key={name} className={short ? "short" : undefined}>
          {label}
          <input
            className="field"
            value={details[name]}
            maxLength={300}
            autoFocus={index === 0}
            onChange={(event) => setDetails({ ...details, [name]: event.target.value })}
          />
        </label>
      ))}
      <p>Se guarda solo en Kioku. Separa varios autores o géneros con comas.</p>
      <button className="button primary">Guardar</button>
      <button type="button" className="button" onClick={onCancel}>
        Cancelar
      </button>
      {comic.edited && (
        <button type="button" className="button" onClick={onDetect}>
          Volver a los datos detectados
        </button>
      )}
    </form>
  );
}
