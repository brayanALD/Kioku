import { useState } from "react";
import { engine, type ImportKind, type ImportProgress, type ImportSummary } from "../engine";

/**
 * Elegir archivos o una carpeta, añadir lo que se ha soltado, revisar las carpetas ya
 * conocidas, o decir dónde está ahora una.
 */
export type ImportTask = ImportKind | "review" | { replaces: number };

export type ImportState =
  /** `searching`: se ha pedido buscar novedades, y merece decirlo aunque aún no haya avance. */
  | { kind: "running"; searching: boolean; progress: ImportProgress | null }
  | { kind: "done"; summary: ImportSummary }
  | { kind: "failed"; reason: string }
  | null;

/** Lo único que merece un aviso si nadie ha pedido la revisión. */
const isNews = ({ added, moved, review }: ImportSummary) => added + moved + (review?.newlyLost ?? 0) > 0;

/** Añadir cómics y revisar carpetas. Lo comparten la biblioteca y Configuración. */
export function useImporter(refresh: () => Promise<void>) {
  const [state, setState] = useState<ImportState>(null);

  /** `quiet` solo avisa si hay algo nuevo. */
  async function run(task: ImportTask, quiet = false) {
    const review = task === "review";
    setState({ kind: "running", searching: review && !quiet, progress: null });
    const listener = (progress: ImportProgress) =>
      // Un aviso rezagado no debe reemplazar el resultado final.
      setState((current) => (current?.kind === "running" ? { ...current, progress } : current));
    try {
      const summary = review
        ? await reviewOrChoose(listener, quiet)
        : typeof task === "object"
          ? await engine.import("folder", listener, task.replaces)
          : await engine.import(task, listener);
      if (summary) await refresh();
      setState(summary && (!quiet || isNews(summary)) ? { kind: "done", summary } : null);
    } catch (reason) {
      setState(quiet ? null : { kind: "failed", reason: String(reason) });
      await refresh();
    }
  }
  return { state, running: state?.kind === "running", run, dismiss: () => setState(null) };
}

export type Importer = ReturnType<typeof useImporter>;

/** Sin ninguna carpeta que revisar, lo útil es elegir la primera. */
async function reviewOrChoose(listener: (progress: ImportProgress) => void, quiet: boolean) {
  const folders = await engine.folders();
  if (folders.length > 0) return engine.review(listener);
  return quiet ? null : engine.import("folder", listener);
}
