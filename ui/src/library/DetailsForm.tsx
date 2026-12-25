import { useState } from "react";
import type { Comic, ComicDetails } from "../engine";
import { t } from "../i18n";

const FIELDS: { name: keyof ComicDetails; short?: boolean }[] = [
  { name: "series" },
  { name: "volume", short: true },
  { name: "number", short: true },
  { name: "title" },
  { name: "author" },
  { name: "publisher" },
  { name: "genre" },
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
      {FIELDS.map(({ name, short }, index) => (
        <label key={name} className={short ? "short" : undefined}>
          {t.common.fields[name]}
          <input
            className="field"
            value={details[name]}
            maxLength={300}
            autoFocus={index === 0}
            onChange={(event) => setDetails({ ...details, [name]: event.target.value })}
          />
        </label>
      ))}
      <p>{t.library.details.formHint}</p>
      <button className="button primary">{t.common.save}</button>
      <button type="button" className="button" onClick={onCancel}>
        {t.common.cancel}
      </button>
      {comic.edited && (
        <button type="button" className="button" onClick={onDetect}>
          {t.library.details.detect}
        </button>
      )}
    </form>
  );
}
