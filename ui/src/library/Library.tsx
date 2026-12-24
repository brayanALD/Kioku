import { ArrowLeft, Download, FilePlus, FolderInput, LayoutGrid, List, Pencil, Search, Trash2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { engine, type Collection, type Comic, type ImportKind } from "../engine";
import { Logo } from "../Logo";
import { Choice } from "../controls/Choice";
import { Menu } from "../controls/Menu";
import { usePreference } from "../preferences";
import { arrange, SORTS, toContinue, type Sort } from "./collection";
import { ComicList, GroupList } from "./ComicList";
import { Details } from "./Details";
import { ImportStatus, type ImportState } from "./ImportStatus";
import { NameDialog } from "./NameDialog";
import { comicsIn, FIELDS, groupBy, placeKey, search, usePlace, type Place } from "./places";
import { FIELD_NAMES, Sidebar, type NavEntry } from "./Sidebar";
import type { View } from "./VirtualGrid";

const SORT_NAMES: Record<Sort, string> = {
  title: "Nombre",
  added: "Añadidos recientemente",
  read: "Última lectura",
};
const VIEWS = ["grid", "list"] as const;
const VIEW_OPTIONS = [
  ["grid", "Cuadrícula", LayoutGrid],
  ["list", "Lista", List],
] as const;

/** Diálogo abierto: crear una colección con unos cómics, o renombrar una. */
type Naming = { kind: "create"; comics: number[] } | { kind: "rename"; collection: Collection };

interface Props {
  openError: string | null;
  onDismissError: () => void;
  onOpen: (id: number) => void;
  onSettings: () => void;
  /** La búsqueda se conserva al volver del lector. */
  query: string;
  onQuery: (query: string) => void;
  scrollOffset: RefObject<number>;
}

export function Library(props: Props) {
  const { openError, onDismissError, onOpen, onSettings, query, onQuery, scrollOffset } = props;
  const [comics, setComics] = useState<Comic[] | null>(null);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [importing, setImporting] = useState<ImportState>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [naming, setNaming] = useState<Naming | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [savedPlace, setPlace] = usePlace();
  const [sort, setSort] = usePreference("sort", SORTS);
  const [view, setView] = usePreference<View>("view", VIEWS);
  const searchBox = useRef<HTMLInputElement>(null);

  const refresh = useCallback(async () => {
    try {
      const [allComics, allCollections] = await Promise.all([engine.libraryComics(), engine.collections()]);
      setComics(allComics);
      setCollections(allCollections);
    } catch (reason) {
      setComics((current) => current ?? []);
      setError(String(reason));
    }
  }, []);
  useEffect(() => void refresh(), [refresh]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (!event.ctrlKey || event.key.toLowerCase() !== "f") return;
      event.preventDefault();
      searchBox.current?.select();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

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

  function goTo(next: Place) {
    restartScroll(() => {
      onQuery("");
      setDeleting(false);
      setPlace(next);
    });
  }

  // Una colección borrada ya no es un lugar al que volver.
  const place: Place =
    savedPlace.kind === "collection" && !collections.some(({ id }) => id === savedPlace.id)
      ? { kind: "all" }
      : savedPlace;
  const searching = query.trim() !== "";
  const key = placeKey(place);

  const shown = useMemo(() => {
    const all = comics ?? [];
    if (searching) return arrange(search(all, query), "title");
    return arrange(comicsIn(place, all, collections), place.kind === "recent" ? "read" : sort);
    // `key` representa a `place`, que se crea en cada dibujado.
  }, [comics, collections, key, sort, query, searching]);
  const groups = useMemo(
    () => (place.kind === "groups" ? groupBy(arrange(comics ?? [], "title"), place.field) : null),
    [comics, key],
  );
  const current = useMemo(() => toContinue(comics ?? []), [comics]);
  const entries = useMemo(() => navigation(comics ?? []), [comics]);
  if (!comics) return null;

  const selected = comics.find((comic) => comic.id === selectedId);
  const running = importing?.kind === "running";
  const message = openError ?? error;
  const collection = place.kind === "collection" ? collections.find(({ id }) => id === place.id) : undefined;
  const showGroups = groups !== null && !searching;
  const title = searching ? "Resultados" : placeName(place, collection);

  const importButtons = (
    <>
      <button className="button primary" disabled={running} onClick={() => void runImport("folder")}>
        <FolderInput />
        Importar carpeta
      </button>
      <button className="button" disabled={running} onClick={() => void runImport("files")}>
        <FilePlus />
        Importar archivos
      </button>
    </>
  );

  return (
    <div className="library">
      <Sidebar
        place={searching ? null : place}
        entries={entries}
        collections={collections}
        onPlace={goTo}
        onNewCollection={() => setNaming({ kind: "create", comics: [] })}
        current={current}
        onOpen={onOpen}
        onSettings={onSettings}
      />
      <main className="library-main">
        <header className="toolbar">
          {place.kind === "group" && !searching && (
            <button className="button" onClick={() => goTo({ kind: "groups", field: place.field })}>
              <ArrowLeft />
              {FIELD_NAMES[place.field]}
            </button>
          )}
          <h1 title={title}>{title}</h1>
          {comics.length > 0 && (
            <>
              <label className="search">
                <Search />
                <input
                  ref={searchBox}
                  type="search"
                  placeholder="Buscar (Ctrl+F)"
                  aria-label="Buscar en toda la biblioteca"
                  value={query}
                  onChange={(event) => restartScroll(() => onQuery(event.target.value))}
                  onKeyDown={(event) => event.key === "Escape" && onQuery("")}
                />
              </label>
              <Choice
                label="Vista"
                value={view}
                options={VIEW_OPTIONS}
                onChange={(name) => restartScroll(() => setView(name))}
              />
              <Menu
                icon={Download}
                label="Importar"
                primary
                disabled={running}
                items={[
                  { icon: FolderInput, label: "Importar carpeta", onSelect: () => void runImport("folder") },
                  { icon: FilePlus, label: "Importar archivos", onSelect: () => void runImport("files") },
                ]}
              />
            </>
          )}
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
        {deleting && collection && !searching && (
          <div className="notice error" role="alert">
            <p>¿Eliminar la colección "{collection.name}"? Sus cómics seguirán en la biblioteca.</p>
            <button
              className="button danger"
              onClick={() => {
                goTo({ kind: "all" });
                void change(engine.deleteCollection(collection.id));
              }}
            >
              Eliminar
            </button>
            <button className="button" autoFocus onClick={() => setDeleting(false)}>
              Cancelar
            </button>
          </div>
        )}

        {comics.length === 0 ? (
          <Empty title="Tu biblioteca está vacía" logo>
            <p>
              Importa cómics CBZ, CBR, CB7, CBT o PDF, y carpetas de imágenes. Los archivos se quedan donde están y nunca se
              modifican.
            </p>
            <div className="empty-actions">{importButtons}</div>
          </Empty>
        ) : (
          <>
            <div className="view-options">
              {!showGroups && !searching && place.kind !== "recent" && shown.length > 0 && (
                <label>
                  Ordenar por{" "}
                  <select className="select" value={sort} onChange={(event) => restartScroll(() => setSort(event.target.value as Sort))}>
                    {SORTS.map((name) => (
                      <option key={name} value={name}>
                        {SORT_NAMES[name]}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {(searching || place.kind === "group") && shown.length > 0 && (
                <AddAll
                  collections={collections}
                  count={shown.length}
                  onAdd={(id) => void change(engine.addToCollection(id, ids(shown)))}
                  onCreate={() => setNaming({ kind: "create", comics: ids(shown) })}
                />
              )}
              {collection && !searching && (
                <>
                  <button className="button" onClick={() => setNaming({ kind: "rename", collection })}>
                    <Pencil />
                    Renombrar
                  </button>
                  <button className="button" onClick={() => setDeleting(true)}>
                    <Trash2 />
                    Eliminar colección
                  </button>
                </>
              )}
            </div>
            {showGroups && place.kind === "groups" ? (
              groups.length > 0 ? (
                <GroupList
                  key={`${key}-${view}`}
                  groups={groups}
                  view={view}
                  onOpen={(value) => goTo({ kind: "group", field: place.field, value })}
                  scrollOffset={scrollOffset}
                />
              ) : (
                <Empty title="Aquí no hay nada todavía">
                  <p>Completa los datos de tus cómics en Detalles → Editar datos.</p>
                </Empty>
              )
            ) : shown.length > 0 ? (
              <ComicList
                // Otra disposición empieza desde arriba.
                key={searching ? `buscar-${view}` : `${key}-${sort}-${view}`}
                comics={shown}
                view={view}
                showDay={place.kind === "recent" && !searching}
                selectedId={selectedId}
                onOpen={onOpen}
                onDetails={setSelectedId}
                scrollOffset={scrollOffset}
                restartKey={query}
              />
            ) : (
              <EmptyPlace place={place} query={searching ? query : null} />
            )}
          </>
        )}
      </main>
      {selected && (
        <Details
          key={selected.id}
          comic={selected}
          collections={collections}
          onOpen={() => onOpen(selected.id)}
          onFavorite={(favorite) => void change(engine.setFavorite(selected.id, favorite))}
          onRead={(read) => void change(engine.setRead(selected.id, read))}
          onExplore={(field, value) => goTo({ kind: "group", field, value })}
          onCollection={(id, included) =>
            void change(
              included ? engine.addToCollection(id, [selected.id]) : engine.removeFromCollection(id, selected.id),
            )
          }
          onNewCollection={() => setNaming({ kind: "create", comics: [selected.id] })}
          onEdit={(details) => void change(engine.editDetails(selected.id, details))}
          onDetect={() => void change(engine.detectDetails(selected.id))}
          onRemove={() => {
            setSelectedId(null);
            void change(engine.removeComic(selected.id));
          }}
          onClose={() => setSelectedId(null)}
        />
      )}
      {naming && (
        <NameDialog
          title={naming.kind === "create" ? "Nueva colección" : "Renombrar colección"}
          initial={naming.kind === "create" ? "" : naming.collection.name}
          action={naming.kind === "create" ? "Crear" : "Guardar"}
          onSubmit={async (name) => {
            if (naming.kind === "create") await engine.createCollection(name, naming.comics);
            else await engine.renameCollection(naming.collection.id, name);
            await refresh();
          }}
          onClose={() => setNaming(null)}
        />
      )}
    </div>
  );
}

const ids = (comics: Comic[]) => comics.map((comic) => comic.id);

/** Secciones de la barra lateral. Autores y similares solo salen si hay alguno. */
function navigation(comics: Comic[]): NavEntry[] {
  const count = (place: Place) => comicsIn(place, comics, []).length;
  const grouped = FIELDS.map((field) => ({
    place: { kind: "groups", field } as const,
    name: FIELD_NAMES[field],
    count: groupBy(comics, field).length,
  })).filter((entry) => entry.count > 0);
  return [
    { place: { kind: "all" }, name: "Biblioteca", count: comics.length },
    ...grouped,
    { place: { kind: "favorites" }, name: "Favoritos", count: count({ kind: "favorites" }) },
    { place: { kind: "recent" }, name: "Lectura reciente", count: count({ kind: "recent" }) },
  ];
}

function placeName(place: Place, collection: Collection | undefined): string {
  switch (place.kind) {
    case "groups":
      return FIELD_NAMES[place.field];
    case "group":
      return place.value;
    case "collection":
      return collection?.name ?? "";
    default:
      return { all: "Biblioteca", favorites: "Favoritos", recent: "Lectura reciente" }[place.kind];
  }
}

interface AddAllProps {
  collections: Collection[];
  count: number;
  onAdd: (collection: number) => void;
  onCreate: () => void;
}

/** Añade a una colección todos los cómics que se están viendo. */
function AddAll({ collections, count, onAdd, onCreate }: AddAllProps) {
  return (
    <select
      className="select"
      value=""
      aria-label="Añadir a una colección los cómics mostrados"
      onChange={({ target: { value } }) => (value === "new" ? onCreate() : onAdd(Number(value)))}
    >
      <option value="" disabled>
        {count === 1 ? "Añadir a colección…" : `Añadir los ${count} a colección…`}
      </option>
      {collections.map(({ id, name }) => (
        <option key={id} value={id}>
          {name}
        </option>
      ))}
      <option value="new">Nueva colección…</option>
    </select>
  );
}

function EmptyPlace({ place, query }: { place: Place; query: string | null }) {
  if (query !== null) {
    return (
      <Empty title="Sin resultados">
        <p>Ningún cómic contiene "{query.trim()}" en su nombre, serie, autor, editorial o género.</p>
      </Empty>
    );
  }
  if (place.kind === "favorites") {
    return (
      <Empty title="Aún no tienes favoritos">
        <p>Márcalos desde los Detalles de un cómic.</p>
      </Empty>
    );
  }
  if (place.kind === "recent") {
    return (
      <Empty title="Aún no has leído nada">
        <p>Los cómics que abras aparecerán aquí.</p>
      </Empty>
    );
  }
  return (
    <Empty title="Aquí no hay cómics">
      <p>Añádelos desde sus Detalles, o todos a la vez desde una serie o una búsqueda.</p>
    </Empty>
  );
}

function Empty({ title, logo = false, children }: { title: string; logo?: boolean; children: ReactNode }) {
  return (
    <div className="empty">
      {logo && <Logo size={104} />}
      <h2>{title}</h2>
      {children}
    </div>
  );
}
