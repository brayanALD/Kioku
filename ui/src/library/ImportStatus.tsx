import { engine, type ImportProgress, type ImportSummary } from "../engine";

export type ImportState =
  | { kind: "running"; progress: ImportProgress | null }
  | { kind: "done"; summary: ImportSummary }
  | null;

export function ImportStatus({ state, onDismiss }: { state: ImportState; onDismiss: () => void }) {
  if (!state) return null;
  if (state.kind === "running") {
    // Sin avance todavía: el diálogo está abierto o se recorre la carpeta.
    if (!state.progress) return null;
    const { done, total } = state.progress;
    return (
      <div className="notice">
        <label className="notice-progress">
          Importando {done + 1} de {total}
          <progress value={done} max={total} />
        </label>
        <button className="button" onClick={() => void engine.cancelImport()}>
          Detener
        </button>
      </div>
    );
  }
  const { failed } = state.summary;
  return (
    <div className="notice" role="status">
      <div>
        <p>{describe(state.summary)}</p>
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
      <button className="button" onClick={onDismiss}>
        Cerrar
      </button>
    </div>
  );
}

function describe({ added, known, moved, cancelled, failed }: ImportSummary): string {
  const parts: string[] = [];
  if (added > 0) parts.push(added === 1 ? "1 cómic añadido" : `${added} cómics añadidos`);
  if (moved > 0) parts.push(moved === 1 ? "1 con la ubicación actualizada" : `${moved} con la ubicación actualizada`);
  if (known > 0) parts.push(known === 1 ? "1 ya estaba" : `${known} ya estaban`);
  if (cancelled) return ["Importación detenida", ...parts].join(" · ");
  if (parts.length > 0) return parts.join(" · ");
  return failed.length > 0 ? "No se añadió ningún cómic." : "No se encontraron cómics CBZ, CBR o PDF en esa carpeta.";
}
