import { useCallback, useEffect, useMemo, useState, type RefObject } from "react";
import { engine, type Comic, type ImportKind } from "../engine";
import { Logo } from "../Logo";
import { usePreference, type Theme } from "../preferences";
import { arrange, SECTIONS, SORTS, toContinue, type Sort } from "./collection";
import { ComicList, type View } from "./ComicList";
import { Details } from "./Details";
import { ImportStatus, type ImportState } from "./ImportStatus";
import { SECTION_NAMES, Sidebar } from "./Sidebar";

const SORT_NAMES: Record<Sort, string> = {
  title: "Nombre",
  added: "Añadidos recientemente",
  read: "Última lectura",
};
const VIEWS = ["grid", "list"] as const;
const VIEW_NAMES: Record<View, string> = { grid: "Cuadrícula", list: "Lista" };

interface Props {
  theme: Theme;
  onTheme: (theme: Theme) => void;
  openError: string | null;
  onDismissError: () => void;
  onOpen: (id: number) => void;
  scrollOffset: RefObject<number>;
}

export function Library({ theme, onTheme, openError, onDismissError, onOpen, scrollOffset }: Props) {
  const [comics, setComics] = useState<Comic[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [importing, setImporting] = useState<ImportState>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [section, setSection] = usePreference("section", SECTIONS);
  const [sort, setSort] = usePreference("sort", SORTS);
  const [view, setView] = usePreference<View>("view", VIEWS);

  const refresh = useCallback(async () => {
    try {
      setComics(await engine.libraryComics());
    } catch (reason) {
      setComics([]);
      setError(String(reason));
    }
  }, []);
  useEffect(() => void refresh(), [refresh]);

  async function runImport(kind: ImportKind) {
    setError(null);
    setImporting({ kind: "running", progress: null });
    try {
      const summary = await engine.import(kind, (progress) =>
        // Un aviso rezagado no debe reemplazar el resultado final.
        setImporting((state) => (state?.kind === "running" ? { kind: "running", progress } : state)),
      );
      if (summary) await refresh();
      setImporting(summary && { kind: "done", summary });
    } catch (reason) {
      setImporting(null);
      setError(String(reason));
      await refresh();
    }
  }

  /** Aplica un cambio y vuelve a leer la biblioteca, también si falla. */
  async function change(request: Promise<unknown>) {
    try {
      await request;
    } catch (reason) {
      setError(String(reason));
    }
    await refresh();
  }

  function restartScroll(change: () => void) {
    scrollOffset.current = 0;
    change();
  }

  const shown = useMemo(() => arrange(comics ?? [], section, sort), [comics, section, sort]);
  const current = useMemo(() => toContinue(comics ?? []), [comics]);
  if (!comics) return null;

  const selected = comics.find((comic) => comic.id === selectedId);
  const readCount = comics.filter((comic) => comic.readOrder !== null).length;
  const running = importing?.kind === "running";
  const message = openError ?? error;

  const importButtons = (
    <>
      <button className="button primary" disabled={running} onClick={() => void runImport("folder")}>
        Importar carpeta
      </button>
      <button className="button" disabled={running} onClick={() => void runImport("files")}>
        Importar archivos
      </button>
    </>
  );

  return (
    <div className="library">
      <Sidebar
        section={section}
        counts={{ all: comics.length, recent: readCount }}
        onSection={(name) => restartScroll(() => setSection(name))}
        current={current}
        onOpen={onOpen}
        theme={theme}
        onTheme={onTheme}
      />
      <main className="library-main">
        <header className="toolbar">
          <h1>{SECTION_NAMES[section]}</h1>
          {comics.length > 0 && importButtons}
        </header>

        {message && (
          <div className="notice error" role="alert">
            <p>{message}</p>
            <button
              className="button"
              onClick={() => {
                setError(null);
                onDismissError();
              }}
            >
              Cerrar
            </button>
          </div>
        )}
        <ImportStatus state={importing} onDismiss={() => setImporting(null)} />

        {comics.length === 0 ? (
          <div className="empty">
            <Logo size={104} />
            <h2>Tu biblioteca está vacía</h2>
            <p>Importa cómics CBZ, CBR, CBT o PDF, y carpetas de imágenes. Los archivos se quedan donde están y nunca se modifican.</p>
            <div className="empty-actions">{importButtons}</div>
          </div>
        ) : shown.length === 0 ? (
          <div className="empty">
            <h2>Aún no has leído nada</h2>
            <p>Los cómics que abras aparecerán aquí.</p>
          </div>
        ) : (
          <>
            <div className="view-options">
              {section === "all" && (
                <label>
                  Ordenar por{" "}
                  <select value={sort} onChange={(event) => restartScroll(() => setSort(event.target.value as Sort))}>
                    {SORTS.map((name) => (
                      <option key={name} value={name}>
                        {SORT_NAMES[name]}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <div className="segmented" role="group" aria-label="Vista">
                {VIEWS.map((name) => (
                  <button key={name} aria-pressed={view === name} onClick={() => restartScroll(() => setView(name))}>
                    {VIEW_NAMES[name]}
                  </button>
                ))}
              </div>
            </div>
            <ComicList
              // Otra disposición empieza desde arriba.
              key={`${section}-${sort}-${view}`}
              comics={shown}
              view={view}
              selectedId={selectedId}
              onOpen={onOpen}
              onDetails={setSelectedId}
              scrollOffset={scrollOffset}
            />
          </>
        )}
      </main>
      {selected && (
        <Details
          key={selected.id}
          comic={selected}
          onOpen={() => onOpen(selected.id)}
          onEdit={(details) => void change(engine.editDetails(selected.id, details))}
          onDetect={() => void change(engine.detectDetails(selected.id))}
          onRemove={() => {
            setSelectedId(null);
            void change(engine.removeComic(selected.id));
          }}
          onClose={() => setSelectedId(null)}
        />
      )}
    </div>
  );
}
