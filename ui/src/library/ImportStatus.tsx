import { engine, type ImportSummary, type Review } from "../engine";
import { t } from "../i18n";
import type { Importer } from "./useImporter";

interface Props {
  importer: Importer;
  /** Enseña los cómics que faltan. */
  onSeeLost: () => void;
}

/** Cómo va una importación o una revisión, y qué ha encontrado. */
export function ImportStatus({ importer, onSeeLost }: Props) {
  const { state, dismiss } = importer;
  if (!state) return null;
  const { common } = t;
  const text = t.library.importing;
  if (state.kind === "failed") {
    return (
      <div className="notice error" role="alert">
        <p>{state.reason}</p>
        <button className="button" onClick={dismiss}>
          {common.close}
        </button>
      </div>
    );
  }
  if (state.kind === "running") {
    // Sin avance todavía: el diálogo está abierto o se recorre la carpeta.
    if (!state.progress && !state.searching) return null;
    const { done, total } = state.progress ?? { done: 0, total: 0 };
    return (
      <div className="notice">
        <label className="notice-progress">
          {total > 0 ? text.progress(done + 1, total) : text.searching}
          {total > 0 ? <progress value={done} max={total} /> : <progress />}
        </label>
        <button className="button" onClick={() => void engine.cancelImport()}>
          {text.stop}
        </button>
      </div>
    );
  }
  const { failed, review } = state.summary;
  const notes = review ? notesOf(review) : [];
  return (
    <div className="notice" role="status">
      <div>
        <p>{describe(state.summary)}</p>
        {notes.map((note) => (
          <p key={note}>{note}</p>
        ))}
        {failed.length > 0 && (
          <details>
            <summary>{text.problems(failed.length)}</summary>
            <ul>
              {failed.map((item, index) => (
                <li key={index}>
                  <strong>{item.name}</strong>: {item.reason}
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
      {review && review.lost > 0 && (
        <button
          className="button primary"
          onClick={() => {
            dismiss();
            onSeeLost();
          }}
        >
          {text.seeLost}
        </button>
      )}
      <button className="button" onClick={dismiss}>
        {common.close}
      </button>
    </div>
  );
}

export function describe({ added, known, moved, cancelled, failed, review }: ImportSummary): string {
  const text = t.library.importing;
  const parts: string[] = [];
  if (added > 0) parts.push(text.added(added));
  if (moved > 0) parts.push(text.moved(moved));
  if (known > 0) parts.push(text.known(known));
  if (cancelled) return [review ? text.reviewStopped : text.importStopped, ...parts].join(" · ");
  if (parts.length > 0) return parts.join(" · ");
  if (review) return text.nothingNew;
  return failed.length > 0 ? text.nothingAdded : text.nothingFound;
}

/** Lo que se ha visto al revisar, además de los cómics nuevos. */
export function notesOf({ lost, offline, goneFolders }: Review): string[] {
  const text = t.library.importing;
  const notes: string[] = [];
  if (lost > 0) notes.push(text.lost(lost));
  for (const { place, comics } of offline) notes.push(text.offline(place, comics));
  for (const folder of goneFolders) notes.push(text.goneFolder(folder));
  return notes;
}
