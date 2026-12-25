import { FilePlus, FolderInput, LibraryBig, Pencil, Trash2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { engine, type Collection, type Comic, type ImportKind, type Layout, type Tile } from "../engine";
import { parentOf } from "../navigation/history";
import { useSteps } from "../navigation/inputs";
import type { Navigation } from "../navigation/useNavigation";
import { usePreference } from "../preferences";
import { BentoGrid } from "./bento/BentoGrid";
import { automaticTiles, board, comicContents, contentOf, flow, groupContents, readShelf, type Item } from "./bento/content";
import { DEFAULTS, moveTile, putTile, stepTile, targetKey } from "./bento/layout";
import { OrganizerPanel, tileOf, TileToolbar } from "./bento/Organizer";
import { useLayouts } from "./bento/useLayouts";
import { AddAll } from "./AddAll";
import { arrange, SORTS, type Sort } from "./collection";
import { ComicList, GroupList } from "./ComicList";
import { Details } from "./Details";
import { Empty, EmptyPlace } from "./Empty";
import { ImportStatus, type ImportState } from "./ImportStatus";
import { LostComic } from "./LostComic";
import { NameDialog } from "./NameDialog";
import { comicsIn, FIELDS, groupBy, placeKey, search, type Place } from "./places";
import { FIELD_NAMES, Sidebar, type NavEntry } from "./Sidebar";
import { Toolbar } from "./Toolbar";
import type { LibraryData } from "./useLibrary";
import { SORT_OPTIONS, VIEWS } from "./views";

/** Diálogo abierto: crear una colección con unos cómics, o renombrar una. */
type Naming = { kind: "create"; comics: number[] } | { kind: "rename"; collection: Collection };

interface Props {
  data: LibraryData;
  navigation: Navigation;
  openError: string | null;
  /** Cómic que no se pudo abrir porque su archivo ya no está. */
  lost: number | null;
  onDismissError: () => void;
  onOpen: (id: number) => void;
  onStep: (step: -1 | 1) => void;
  onSettings: () => void;
  onFullscreen: () => void;
}

export function Library(props: Props) {
  const { data, navigation, openError, lost, onDismissError, onOpen, onStep, onSettings, onFullscreen } = props;
  const { comics, collections, refresh, change, error, setError } = data;
  const { query, scrollOffset, stop } = navigation;
  const [importing, setImporting] = useState<ImportState>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [naming, setNaming] = useState<Naming | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [organizing, setOrganizing] = useState(false);
  const [tile, setTile] = useState<Item | null>(null);
  const columns = useRef(0);
  const [sort, setSort] = usePreference("sort", SORTS);
  const [view, setView] = usePreference("view", VIEWS);
  const searchBox = useRef<HTMLInputElement>(null);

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

  function restartScroll(change: () => void) {
    scrollOffset.current = 0;
    change();
  }

  function goTo(next: Place, text = "") {
    setDeleting(false);
    navigation.goTo(next, text);
  }

  // Una colección borrada ya no es un lugar al que volver.
  const place: Place =
    navigation.place.kind === "collection" && !collections.some(({ id }) => id === (navigation.place as { id: number }).id)
      ? { kind: "all" }
      : navigation.place;
  const searching = query.trim() !== "";
  const key = placeKey(place);

  const found = useMemo(() => (searching ? search(comics ?? [], query) : (comics ?? [])), [comics, query, searching]);
  const shown = useMemo(
    () => arrange(comicsIn(place, found, collections), place.kind === "recent" ? "read" : sort),
    // `key` representa a `place`, que se crea en cada dibujado.
    [found, collections, key, sort],
  );
  const groups = useMemo(() => {
    if (place.kind !== "groups") return null;
    const all = groupBy(arrange(comics ?? [], "title"), place.field);
    if (!searching) return all;
    // Un grupo sale entero si contiene algo de lo que se busca.
    const matches = new Set(found);
    return all.filter((group) => group.comics.some((comic) => matches.has(comic)));
  }, [comics, found, key, searching]);
  const shelf = useMemo(() => readShelf(comics ?? [], collections), [comics, collections]);
  const layouts = useLayouts(shelf, () => automaticTiles(shelf, columns.current));
  const { layout } = layouts;
  /** El tablero de la biblioteca, el único que se puede organizar. */
  const onBoard = view === "bento" && place.kind === "all" && !searching;
  const build = useCallback(
    (count: number) => {
      if (onBoard) return board(layout, shelf, shown, count);
      if (groups && place.kind === "groups") return flow(groupContents(groups, place.field));
      return flow(comicContents(shown), searching);
    },
    [onBoard, layout, shelf, shown, groups, key, searching],
  );
  const entries = useMemo(() => sections(comics ?? []), [comics]);

  useSteps({
    onStep(step) {
      if (organizing) return leaveOrganizer();
      if (step < 0 && selectedId !== null) return setSelectedId(null);
      onStep(step);
    },
    onEscape() {
      if (organizing) {
        if (tile) setTile(null);
        else leaveOrganizer();
      } else if (selectedId !== null) setSelectedId(null);
      else if (searching) navigation.search("");
      else navigation.up();
    },
  });

  /** Sale de Organizar si no hay nada pendiente de guardar. */
  function leaveOrganizer() {
    if (!layouts.changed) organize(false);
  }

  if (!comics || !layouts.ready) return null;

  const selected = comics.find((comic) => comic.id === selectedId);
  const running = importing?.kind === "running";
  const message = openError ?? error;
  const lostComic = comics.find(({ id }) => id === lost);
  const collection = place.kind === "collection" ? collections.find(({ id }) => id === place.id) : undefined;
  const showGroups = groups !== null;
  const title = placeName(place, collection);
  const parent = parentOf(place);
  const count = showGroups ? groups.length : shown.length;

  const boardShowsCurrent =
    onBoard && (layout === null || layout.tiles.some(({ target }) => target.kind === "continue"));

  function organize(open: boolean) {
    setTile(null);
    setSelectedId(null);
    setOrganizing(open);
  }

  /** Cambia las tarjetas elegidas y deja seleccionada la que se tocó. */
  const arrangeTile = (item: Item, change: (tiles: Layout["tiles"], tile: Tile) => Layout["tiles"]) => {
    layouts.edit((current) => {
      const own = tileOf(item, current.tiles);
      return own ? { ...current, tiles: change(current.tiles, own) } : current;
    });
    setTile(item);
  };

  const bento = (
    <BentoGrid
      // Otro lugar o disposición empieza desde arriba.
      key={onBoard ? `tablero-${stop}` : `${stop}-${key}-${sort}`}
      build={build}
      cell={onBoard && layout ? layout.cell : DEFAULTS.cell}
      gap={onBoard && layout ? layout.gap : DEFAULTS.gap}
      dense={onBoard && layout ? layout.dense : true}
      columnsInUse={columns}
      scrollOffset={scrollOffset}
      restartKey={query}
      selectedId={selectedId}
      onOpen={onOpen}
      onDetails={setSelectedId}
      onPlace={goTo}
      organizing={
        organizing
          ? {
              selected: tile?.key ?? null,
              onSelect: setTile,
              onMove: (item, over) => arrangeTile(item, (tiles, own) => moveTile(tiles, own, over)),
              onStep: (item, step) => arrangeTile(item, (tiles, own) => stepTile(tiles, own, step)),
            }
          : null
      }
    />
  );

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

  if (organizing && onBoard) {
    return (
      <div className="library">
        <OrganizerPanel
          layouts={layouts}
          shelf={shelf}
          onAdd={(added) => {
            layouts.edit((current) => ({ ...current, tiles: putTile(current.tiles, added) }));
            const content = contentOf(added.target, shelf);
            setTile(content && { ...added, key: targetKey(added.target), content, placed: true });
          }}
          onClose={() => organize(false)}
          onError={(reason) => setError(String(reason))}
        />
        <main className="library-main">
          <TileToolbar layouts={layouts} selected={tile} onRemoved={() => setTile(null)} />
          {error && (
            <div className="notice error" role="alert">
              <p>{error}</p>
              <button className="button" onClick={() => setError(null)}>
                Cerrar
              </button>
            </div>
          )}
          {bento}
        </main>
      </div>
    );
  }

  return (
    <div className="library">
      <Sidebar
        place={place}
        entries={entries}
        collections={collections}
        // La búsqueda sigue al cambiar de sección; repetir la actual la quita.
        onPlace={(next) => goTo(next, placeKey(next) === key ? "" : query)}
        onNewCollection={() => setNaming({ kind: "create", comics: [] })}
        // En el Bento ya tiene su propia tarjeta.
        current={boardShowsCurrent ? undefined : shelf.current}
        onOpen={onOpen}
        onSettings={onSettings}
        onFullscreen={onFullscreen}
      />
      <main className="library-main">
        <Toolbar
          title={title}
          parent={
            parent?.kind === "groups" ? { name: FIELD_NAMES[parent.field], onOpen: () => navigation.up() } : undefined
          }
          canStep={(step) => navigation.beside(step) !== undefined}
          onStep={onStep}
          tools={
            comics.length === 0
              ? null
              : {
                  searchBox,
                  query,
                  onQuery: navigation.search,
                  view,
                  onView: (name) => restartScroll(() => setView(name)),
                  onOrganize: onBoard ? () => organize(true) : undefined,
                  importing: running,
                  onImport: (kind) => void runImport(kind),
                }
          }
        />

        {lostComic && (
          <LostComic
            key={lostComic.id}
            id={lostComic.id}
            title={lostComic.title}
            onFound={() => {
              onDismissError();
              void refresh().then(() => onOpen(lostComic.id));
            }}
            onRemove={() => {
              onDismissError();
              void change(engine.removeComics([lostComic.id]));
            }}
            onClose={onDismissError}
          />
        )}
        {message && !lostComic && (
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
        {deleting && collection && (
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
              {searching && (
                <p className="results" role="status">
                  {describeResults(count, showGroups)} con «{query.trim()}» en {title}
                  {place.kind !== "all" && found.length > (showGroups ? 0 : shown.length) && (
                    <button className="button" onClick={() => goTo({ kind: "all" }, query)}>
                      <LibraryBig />
                      Ver {found.length === 1 ? "el único" : `los ${found.length}`} de toda la biblioteca
                    </button>
                  )}
                </p>
              )}
              {!onBoard && !showGroups && place.kind !== "recent" && shown.length > 0 && (
                <label>
                  Ordenar por{" "}
                  <select className="select" value={sort} onChange={(event) => restartScroll(() => setSort(event.target.value as Sort))}>
                    {SORT_OPTIONS.map(([name, text]) => (
                      <option key={name} value={name}>
                        {text}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {(searching || place.kind === "group") && !showGroups && shown.length > 0 && (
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
            {view === "bento" && (showGroups ? groups : shown).length > 0 ? (
              bento
            ) : showGroups && place.kind === "groups" ? (
              groups.length > 0 ? (
                <GroupList
                  key={`${stop}-${key}-${view}`}
                  groups={groups}
                  view={view === "list" ? "list" : "grid"}
                  onOpen={(value) => goTo({ kind: "group", field: place.field, value })}
                  scrollOffset={scrollOffset}
                />
              ) : searching ? (
                <EmptyPlace place={place} name={title} query={query} />
              ) : (
                <Empty title="Aquí no hay nada todavía">
                  <p>Completa los datos de tus cómics en Detalles → Editar datos.</p>
                </Empty>
              )
            ) : shown.length > 0 ? (
              <ComicList
                // Otra disposición empieza desde arriba.
                key={`${stop}-${key}-${sort}-${view}`}
                comics={shown}
                view={view === "list" ? "list" : "grid"}
                showDay={place.kind === "recent"}
                selectedId={selectedId}
                onOpen={onOpen}
                onDetails={setSelectedId}
                scrollOffset={scrollOffset}
                restartKey={query}
              />
            ) : (
              <EmptyPlace place={place} name={title} query={searching ? query : null} />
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
          onFavorite={(favorite) => void change(engine.setFavorite([selected.id], favorite))}
          onRead={(read) => void change(engine.setRead([selected.id], read))}
          onExplore={(field, value) => goTo({ kind: "group", field, value })}
          onCollection={(id, included) =>
            void change(
              included ? engine.addToCollection(id, [selected.id]) : engine.removeFromCollection(id, [selected.id]),
            )
          }
          onNewCollection={() => setNaming({ kind: "create", comics: [selected.id] })}
          onEdit={(details) => void change(engine.editDetails(selected.id, details))}
          onDetect={() => void change(engine.detectDetails(selected.id))}
          onRemove={() => {
            setSelectedId(null);
            void change(engine.removeComics([selected.id]));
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

function describeResults(count: number, groups: boolean): string {
  if (count === 0) return "Nada";
  if (groups) return count === 1 ? "1 grupo" : `${count} grupos`;
  return count === 1 ? "1 cómic" : `${count} cómics`;
}

/** Secciones de la barra lateral. Autores y similares solo salen si hay alguno. */
function sections(comics: Comic[]): NavEntry[] {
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
