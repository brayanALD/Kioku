import { engine, type ImportSummary, type Review } from "../engine";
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
  if (state.kind === "failed") {
    return (
      <div className="notice error" role="alert">
        <p>{state.reason}</p>
        <button className="button" onClick={dismiss}>
          Cerrar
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
          {total > 0 ? `Importando ${done + 1} de ${total}` : "Buscando novedades…"}
          {total > 0 ? <progress value={done} max={total} /> : <progress />}
        </label>
        <button className="button" onClick={() => void engine.cancelImport()}>
          Detener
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
            <summary>
              {failed.length === 1 ? "1 elemento con problemas" : `${failed.length} elementos con problemas`}
            </summary>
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
          Ver los que faltan
        </button>
      )}
      <button className="button" onClick={dismiss}>
        Cerrar
      </button>
    </div>
  );
}

const count = (total: number, one: string, many: string) => (total === 1 ? `1 ${one}` : `${total} ${many}`);

export function describe({ added, known, moved, cancelled, failed, review }: ImportSummary): string {
  const parts: string[] = [];
  if (added > 0) parts.push(count(added, "cómic añadido", "cómics añadidos"));
  if (moved > 0) parts.push(count(moved, "cómic encontrado en otro sitio", "cómics encontrados en otro sitio"));
  if (known > 0) parts.push(count(known, "ya estaba", "ya estaban"));
  if (cancelled) return [review ? "Revisión detenida" : "Importación detenida", ...parts].join(" · ");
  if (parts.length > 0) return parts.join(" · ");
  if (review) return "No hay cómics nuevos.";
  return failed.length > 0 ? "No se añadió ningún cómic." : "No se encontraron cómics en esa carpeta.";
}

/** Lo que se ha visto al revisar, además de los cómics nuevos. */
export function notesOf({ lost, offline, goneFolders }: Review): string[] {
  const notes: string[] = [];
  if (lost > 0) notes.push(`${count(lost, "cómic no está", "cómics no están")} en su sitio. No se ha quitado nada.`);
  for (const { place, comics } of offline) {
    notes.push(`${place} no está conectada: ${count(comics, "cómic se queda", "cómics se quedan")} como estaba${comics === 1 ? "" : "n"}.`);
  }
  for (const folder of goneFolders) notes.push(`Ya no existe la carpeta ${folder}.`);
  return notes;
}
