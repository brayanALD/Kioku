import { FilePlus, FolderInput } from "lucide-react";
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { engine, type Collection, type Comic, type Layout, type Presence, type Tile } from "../engine";
import { t } from "../i18n";
import { parentOf } from "../navigation/history";
import { isTyping, useSteps } from "../navigation/inputs";
import type { Navigation } from "../navigation/useNavigation";
import { useCoverSize, usePreference } from "../preferences";
import type { Section } from "../settings/SettingsScreen";
import { saveSettings, useSettings } from "../settings/store";
import { BentoGrid } from "./bento/BentoGrid";
import { automaticTiles, board, comicContents, contentOf, flow, groupContents, readShelf, type Item } from "./bento/content";
import { DEFAULTS, moveTile, putTile, stepTile, targetKey } from "./bento/layout";
import { OrganizerPanel, tileOf, TileToolbar } from "./bento/Organizer";
import { useLayouts } from "./bento/useLayouts";
import { arrange, SORTS, type Order } from "./collection";
import { ComicList, GroupList } from "./ComicList";
import { withCulture, type Card } from "./culture/choose";
import { CulturePanel } from "./culture/CulturePanel";
import { useCards } from "./culture/useCards";
import { Details } from "./Details";
import { MaybeManga, TurnedNotice, type Turned } from "./DirectionNotices";
import { Empty, EmptyPlace } from "./Empty";
import { FilterBar } from "./FilterBar";
import { filtersKey, hasFilters, MAYBE_MANGA, NO_FILTERS, toggleFilter } from "./filters";
import { ImportStatus } from "./ImportStatus";
import { LostComic, LostComics } from "./LostComic";
import { maybeManga } from "./manga";
import { NameDialog } from "./NameDialog";
import { moveBefore } from "./order";
import { comicsIn, FIELDS, groupBy, placeKey, placeName, type Place } from "./places";
import { search } from "./search";
import { useSelection } from "./selection";
import { SelectionBar } from "./SelectionBar";
import { shelfGroups } from "./shelf/groups";
import { Shelf } from "./shelf/Shelf";
import { Sidebar, type NavEntry } from "./Sidebar";
import { Toolbar } from "./Toolbar";
import type { Importer } from "./useImporter";
import type { LibraryData } from "./useLibrary";
import { useClosingDoubt } from "../window/closing";
import { useShown } from "./useShown";
import { ViewOptions } from "./ViewOptions";
import type { Reorder } from "./useReorder";
import { STANDINGS, VIEWS } from "./views";

/** Diálogo abierto: crear una colección con unos cómics, o renombrar una. */
type Naming = { kind: "create"; comics: number[] } | { kind: "rename"; collection: Collection };

interface Props {
  data: LibraryData;
  importer: Importer;
  navigation: Navigation;
  openError: string | null;
  /** Cómic que no se pudo abrir porque su archivo falta o su unidad no responde. */
  lost: { id: number; presence: Presence } | null;
  onDismissError: () => void;
  onOpen: (id: number) => void;
  onStep: (step: -1 | 1) => void;
  /** Enseña los cómics cuyo archivo falta. */
  onSeeLost: () => void;
  onSettings: (section?: Section) => void;
  onFullscreen: () => void;
}

export function Library(props: Props) {
  const { data, importer, navigation, openError, lost, onDismissError, onOpen, onStep } = props;
  const { onSeeLost, onSettings, onFullscreen } = props;
  const { comics, collections, refresh, change, error, setError } = data;
  const { query, filters, scrollOffset, stop } = navigation;
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [naming, setNaming] = useState<Naming | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [organizing, setOrganizing] = useState(false);
  const [tile, setTile] = useState<Item | null>(null);
  /** Ficha de cultura abierta, en el sitio de los detalles. */
  const [culture, setCulture] = useState<Card | null>(null);
  const columns = useRef(0);
  const [sort, setSort] = usePreference("sort", SORTS);
  const [view, setView] = usePreference("view", VIEWS);
  const [size, setSize] = useCoverSize();
  const [standing, setStanding] = usePreference("standing", STANDINGS);
  const selection = useSelection();
  const [turned, setTurned] = useState<Turned | null>(null);
  // Quien ya abre todo de derecha a izquierda no necesita que se le proponga.
  const settings = useSettings();
  const { rightToLeft: mangaByDefault } = settings.reader;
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

  function restartScroll(change: () => void) {
    scrollOffset.current = 0;
    change();
  }

  /** Va a otro lugar. Los filtros siguen puestos, que se ven y se quitan con un clic. */
  function goTo(next: Place, text = "", kept = filters) {
    setDeleting(false);
    setCulture(null);
    navigation.goTo(next, { query: text, filters: kept });
  }

  /** El panel de la derecha es uno: los detalles de un cómic o una ficha de cultura. */
  function showDetails(id: number | null) {
    setCulture(null);
    setSelectedId(id);
  }

  // Una colección borrada ya no es un lugar al que volver.
  const place: Place =
    navigation.place.kind === "collection" && !collections.some(({ id }) => id === (navigation.place as { id: number }).id)
      ? { kind: "all" }
      : navigation.place;
  const everything = comics ?? NO_COMICS;
  const collection = place.kind === "collection" ? collections.find(({ id }) => id === place.id) : undefined;
  const order: Order = collection?.byHand ? "manual" : sort;
  const { key, searching, narrowed, corrected, membership, pool, shown, groups, everywhere, suggestions } = useShown({
    comics: everything,
    collections,
    place,
    query,
    filters,
    order,
    byHand: collection?.comics ?? NO_IDS,
  });
  // Cambiar de lugar empieza otra selección; buscar o filtrar en el mismo, no.
  const { clear: unselect } = selection;
  useEffect(() => unselect(), [unselect, stop, key]);
  const chosen = useMemo(
    () => (selection.ids.size > 0 ? everything.filter(({ id }) => selection.ids.has(id)) : NO_COMICS),
    [everything, selection.ids],
  );
  const shelf = useMemo(() => readShelf(comics ?? [], collections), [comics, collections]);
  const standingGroups = useMemo(
    () => (view === "shelf" ? shelfGroups({ place, groups, shown, order, narrowed }) : []),
    [view, key, groups, shown, order, narrowed],
  );
  const layouts = useLayouts(shelf, () => automaticTiles(shelf, columns.current));
  const { layout } = layouts;
  useClosingDoubt(() =>
    layouts.changed
      ? {
          text: t.library.bento.unsaved,
          leave: t.library.closing.closeAnyway,
          keep: { name: t.library.closing.saveAndClose, run: layouts.apply },
        }
      : null,
  );
  /** El tablero de la biblioteca, el único que se puede organizar. */
  const onBoard = view === "bento" && place.kind === "all" && !narrowed;
  const cards = useCards(settings.culture && onBoard);
  const build = useCallback(
    (count: number) => {
      if (onBoard) {
        const items = board(layout, shelf, shown, count);
        // Al organizar solo está lo que se puede mover.
        return organizing ? items : withCulture(items, cards);
      }
      if (groups && place.kind === "groups") return flow(groupContents(groups, place.field));
      return flow(comicContents(shown), narrowed);
    },
    [onBoard, layout, shelf, shown, groups, key, narrowed, organizing, cards],
  );
  const entries = useMemo(() => sections(comics ?? []), [comics]);
  const maybe = useMemo(() => (mangaByDefault ? [] : ids(everything.filter(maybeManga))), [everything, mangaByDefault]);

  useSteps({
    onStep(step) {
      if (organizing) return leaveOrganizer();
      if (step < 0 && selection.picker.active) return unselect();
      if (step < 0 && culture) return setCulture(null);
      if (step < 0 && selectedId !== null) return setSelectedId(null);
      onStep(step);
    },
    onEscape() {
      if (organizing) {
        if (tile) setTile(null);
        else leaveOrganizer();
      } else if (selection.picker.active) unselect();
      else if (culture) setCulture(null);
      else if (selectedId !== null) setSelectedId(null);
      else if (searching) navigation.refine({ query: "" });
      else navigation.up();
    },
  });

  /** Lo que se está viendo; en una lista de grupos, sus cómics que cumplen lo que se pide. */
  const visible = useMemo(() => {
    if (!groups) return shown;
    const matches = new Set(shown);
    return groups.flatMap((group) => group.comics.filter((comic) => matches.has(comic)));
  }, [groups, shown]);
  const selectAll = useEffectEvent(() => selection.add(ids(visible)));
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (!event.ctrlKey || event.key.toLowerCase() !== "a" || isTyping(event.target)) return;
      if (document.querySelector("dialog[open]")) return;
      event.preventDefault();
      selectAll();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  /** Sale de Organizar si no hay nada pendiente de guardar. */
  function leaveOrganizer() {
    if (!layouts.changed) organize(false);
  }

  if (!comics || !layouts.ready) return null;

  const selected = comics.find((comic) => comic.id === selectedId);
  const { running } = importer;
  const { common, library: texts } = t;
  const message = openError ?? error;
  const lostComic = comics.find(({ id }) => id === lost?.id);
  const lostCount = comics.filter((comic) => comic.lost).length;
  /** Los que se habían movido se reconocen al importar la carpeta en la que están ahora. */
  const searchFolder = () => void importer.run("folder");
  const showGroups = groups !== null;
  const title = nameOfPlace(place, collection);
  const parent = parentOf(place);
  const count = showGroups ? groups.length : shown.length;

  const boardShowsCurrent =
    onBoard && (layout === null || layout.tiles.some(({ target }) => target.kind === "continue"));

  function organize(open: boolean) {
    setTile(null);
    showDetails(null);
    unselect();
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

  /** Buscar o filtrar vuelve al principio de la lista. */
  const restartKey = `${query} ${filtersKey(filters)}`;
  const bento = (
    <BentoGrid
      // Otro lugar o disposición empieza desde arriba.
      key={onBoard ? `tablero-${stop}` : `${stop}-${key}-${order}`}
      build={build}
      cell={onBoard && layout ? layout.cell : DEFAULTS.cell}
      gap={onBoard && layout ? layout.gap : DEFAULTS.gap}
      dense={onBoard && layout ? layout.dense : true}
      columnsInUse={columns}
      scrollOffset={scrollOffset}
      restartKey={restartKey}
      selectedId={selectedId}
      onOpen={onOpen}
      onDetails={showDetails}
      onCulture={(card) => {
        setSelectedId(null);
        setCulture(card);
      }}
      onPlace={goTo}
      picker={selection.picker}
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

  /** Con algo buscado o filtrado, los huecos entre dos cómics no se sabría qué significan. */
  const onMove: Reorder | null =
    collection?.byHand && !narrowed
      ? (index, before) => {
          const moved = shown[index]?.id;
          if (moved === undefined) return Promise.resolve();
          // Arrastrar uno de los elegidos se los lleva a todos.
          const all = selection.ids.has(moved) ? [...selection.ids] : [moved];
          return change(engine.arrangeCollection(collection.id, moveBefore(collection.comics, all, shown[before]?.id ?? null)));
        }
      : null;

  function changeOrder(next: Order) {
    scrollOffset.current = 0;
    if (next !== "manual") {
      setSort(next);
      if (collection?.byHand) void change(engine.arrangeCollection(collection.id, null));
    } else if (collection) {
      // La primera vez se parte de lo que se está viendo; después, de lo que ya se ordenó.
      const start = collection.byHand === null ? ids(arrange(comicsIn(place, everything, collections), sort)) : collection.comics;
      void change(engine.arrangeCollection(collection.id, start));
    }
  }

  const list = {
    view: view === "list" ? ("list" as const) : ("grid" as const),
    size,
    onSize: setSize,
    picker: selection.picker,
    scrollOffset,
    restartKey,
  };
  const seeEverywhere = () => goTo({ kind: "all" }, query);
  /** Aplica una acción a lo elegido y da la selección por terminada. */
  const act = (request: Promise<unknown>) => {
    unselect();
    void change(request);
  };

  /** Cambia el sentido de unos cómics y lo dice, porque en la biblioteca no se nota. */
  function turnComics(comics: number[], rightToLeft: boolean, undoable: boolean) {
    const undo = () => {
      setTurned(null);
      void change(engine.setDirection(comics, null));
    };
    const request = engine.setDirection(comics, rightToLeft);
    void change(request);
    // Si falla, ya lo cuenta `change`.
    request.then(
      () => setTurned({ count: comics.length, rightToLeft, undo: undoable ? undo : null }),
      () => setTurned(null),
    );
  }

  const importButtons = (
    <>
      <button className="button primary" disabled={running} onClick={() => void importer.run("folder")}>
        <FolderInput />
        {common.importFolder}
      </button>
      <button className="button" disabled={running} onClick={() => void importer.run("files")}>
        <FilePlus />
        {common.importFiles}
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
                {common.close}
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
        comics={comics}
        sort={sort}
        // La búsqueda y los filtros siguen al cambiar de sección; repetir la actual los quita.
        onPlace={(next) => (placeKey(next) === key ? goTo(next, "", NO_FILTERS) : goTo(next, query))}
        onNewCollection={() => setNaming({ kind: "create", comics: [] })}
        // En el Bento ya tiene su propia tarjeta.
        current={boardShowsCurrent ? undefined : shelf.current}
        onOpen={onOpen}
        onDetails={showDetails}
        onSettings={() => onSettings()}
        onFullscreen={onFullscreen}
      />
      <main className="library-main">
        <Toolbar
          title={title}
          parent={
            parent?.kind === "groups" ? { name: common.groups[parent.field], onOpen: () => navigation.up() } : undefined
          }
          canStep={(step) => navigation.beside(step) !== undefined}
          onStep={onStep}
          tools={
            comics.length === 0
              ? null
              : {
                  searchBox,
                  query,
                  onQuery: (text) => navigation.refine({ query: text }),
                  view,
                  onView: (name) => restartScroll(() => setView(name)),
                  onOrganize: onBoard ? () => organize(true) : undefined,
                  importing: running,
                  onImport: (task) => void importer.run(task),
                }
          }
        />

        {lostComic && (
          <LostComic
            key={lostComic.id}
            id={lostComic.id}
            title={lostComic.title}
            offline={lost?.presence === "offline"}
            others={lostCount - (lostComic.lost ? 1 : 0)}
            onSearchFolder={() => {
              onDismissError();
              searchFolder();
            }}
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
              {common.close}
            </button>
          </div>
        )}
        <ImportStatus importer={importer} onSeeLost={onSeeLost} />
        {turned && <TurnedNotice turned={turned} onClose={() => setTurned(null)} />}
        {maybe.length > 0 && !running && (
          <MaybeManga
            count={maybe.length}
            seen={filtersKey(filters) === filtersKey(MAYBE_MANGA)}
            onSee={() => goTo({ kind: "all" }, "", MAYBE_MANGA)}
            onDecide={(rightToLeft) => {
              if (filtersKey(filters) === filtersKey(MAYBE_MANGA)) navigation.refine({ filters: NO_FILTERS });
              turnComics(maybe, rightToLeft, true);
            }}
          />
        )}
        {filters.file && lostCount > 0 && !importer.state && (
          <LostComics count={lostCount} onSearchFolder={searchFolder} />
        )}
        {deleting && collection && (
          <div className="notice error" role="alert">
            <p>{texts.collection.deleteAsk(collection.name)}</p>
            <button
              className="button danger"
              onClick={() => {
                goTo({ kind: "all" });
                void change(engine.deleteCollection(collection.id));
              }}
            >
              {common.delete}
            </button>
            <button className="button" autoFocus onClick={() => setDeleting(false)}>
              {common.cancel}
            </button>
          </div>
        )}

        {comics.length === 0 ? (
          <Empty title={texts.empty.title} logo>
            <p>{texts.empty.text}</p>
            <div className="empty-actions">{importButtons}</div>
            <button className="link" onClick={() => onSettings("data")}>
              {texts.empty.restore}
            </button>
          </Empty>
        ) : (
          <>
            {selection.picker.active ? (
              <SelectionBar
                comics={chosen}
                hidden={chosen.length - visible.filter(({ id }) => selection.ids.has(id)).length}
                shown={visible.length}
                collections={collections}
                inside={collection}
                onAll={() => selection.add(ids(visible))}
                onClear={unselect}
                onRead={(read) => act(engine.setRead(ids(chosen), read))}
                onFavorite={(favorite) => act(engine.setFavorite(ids(chosen), favorite))}
                onDirection={(rightToLeft) => {
                  unselect();
                  turnComics(ids(chosen), rightToLeft, false);
                }}
                onAdd={(id) => act(engine.addToCollection(id, ids(chosen)))}
                onLeave={(id) => act(engine.removeFromCollection(id, ids(chosen)))}
                onNewCollection={() => setNaming({ kind: "create", comics: ids(chosen) })}
                onEdit={(details) => act(engine.editSharedDetails(ids(chosen), details))}
                onRemove={() => act(engine.removeComics(ids(chosen)))}
              />
            ) : (
              <FilterBar
                comics={pool}
                filters={filters}
                membership={membership}
                onChange={(next) => navigation.refine({ filters: next })}
                hideFavorite={place.kind === "favorites"}
                onSelect={selection.start}
              />
            )}
            <ViewOptions
              results={onBoard ? null : { text: describeResults(count, place), corrected, query: query.trim() }}
              suggestions={suggestions}
              onSuggestion={({ criterion, key: value }) =>
                navigation.refine({ query: "", filters: toggleFilter(filters, criterion, value) })
              }
              everywhere={narrowed && place.kind !== "all" && everywhere > shown.length && count > 0 ? everywhere : 0}
              onEverywhere={seeEverywhere}
              order={onBoard || showGroups || place.kind === "recent" || count === 0 ? null : order}
              onOrder={changeOrder}
              byHand={collection !== undefined}
              standing={view === "shelf" && count > 0 ? standing : null}
              onStanding={(next) => restartScroll(() => setStanding(next))}
              size={(view === "grid" || view === "shelf") && count > 0 ? size : null}
              onSize={setSize}
              movable={onMove !== null && view !== "bento" && count > 1}
              collection={
                collection && !narrowed
                  ? { onRename: () => setNaming({ kind: "rename", collection }), onDelete: () => setDeleting(true) }
                  : null
              }
            />
            {count === 0 ? (
              <EmptyPlace
                place={place}
                name={title}
                query={query.trim()}
                filtered={hasFilters(filters)}
                nothingLost={filters.file !== undefined && lostCount === 0}
                everywhere={place.kind === "all" ? 0 : everywhere}
                onEverywhere={seeEverywhere}
                onUnfilter={() => navigation.refine({ filters: NO_FILTERS })}
                onClearSearch={() => {
                  navigation.refine({ query: "" });
                  searchBox.current?.focus();
                }}
              />
            ) : view === "bento" ? (
              bento
            ) : view === "shelf" ? (
              <Shelf
                key={`${stop}-${key}-${order}-${standing}`}
                groups={standingGroups}
                standing={standing}
                size={size}
                onSize={setSize}
                picker={selection.picker}
                alphabetical={standingGroups.length > 1}
                onMove={onMove}
                scrollOffset={scrollOffset}
                restartKey={restartKey}
                selectedId={selectedId}
                onOpen={onOpen}
                onDetails={showDetails}
                onPlace={(next) => goTo(next)}
              />
            ) : groups && place.kind === "groups" ? (
              <GroupList
                key={`${stop}-${key}-${view}`}
                {...list}
                groups={groups}
                onOpen={(value) => goTo({ kind: "group", field: place.field, value })}
              />
            ) : (
              <ComicList
                // Otra disposición empieza desde arriba.
                key={`${stop}-${key}-${order}-${view}`}
                {...list}
                comics={shown}
                alphabetical={order === "title" && place.kind !== "recent"}
                onMove={onMove}
                showDay={place.kind === "recent"}
                selectedId={selectedId}
                onOpen={onOpen}
                onDetails={showDetails}
              />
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
          onExplore={(field, value) => goTo({ kind: "group", field, value }, "", NO_FILTERS)}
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
      {culture && !selected && (
        <CulturePanel
          card={culture}
          owned={culture.find ? search(comics, culture.find.name, membership).comics.length : 0}
          onSeeOwned={() => goTo({ kind: "all" }, culture.find?.name, NO_FILTERS)}
          onAnother={() => setCulture(cards[(cards.findIndex(({ id }) => id === culture.id) + 1) % cards.length] ?? null)}
          onHide={() => {
            setCulture(null);
            saveSettings({ ...settings, culture: false });
          }}
          onClose={() => setCulture(null)}
        />
      )}
      {naming && (
        <NameDialog
          title={naming.kind === "create" ? common.newCollection : texts.collection.rename}
          initial={naming.kind === "create" ? "" : naming.collection.name}
          action={naming.kind === "create" ? texts.collection.create : common.save}
          onSubmit={async (name) => {
            if (naming.kind === "create") {
              await engine.createCollection(name, naming.comics);
              unselect();
            }
            else await engine.renameCollection(naming.collection.id, name);
            await refresh();
          }}
          onClose={() => setNaming(null)}
        />
      )}
    </div>
  );
}

const NO_COMICS: Comic[] = [];
const NO_IDS: number[] = [];
const ids = (comics: Comic[]) => comics.map((comic) => comic.id);

function describeResults(count: number, place: Place): string {
  if (count === 0) return "";
  const { comics, groups } = t.library.results;
  return place.kind === "groups" ? groups[place.field](count) : comics(count);
}

/** Secciones de la barra lateral. Autores y similares solo salen si hay alguno. */
function sections(comics: Comic[]): NavEntry[] {
  const count = (place: Place) => comicsIn(place, comics, []).length;
  const grouped = FIELDS.map((field) => ({
    place: { kind: "groups", field } as const,
    count: groupBy(comics, field).length,
  })).filter((entry) => entry.count > 0);
  return [
    { place: { kind: "all" }, count: comics.length },
    ...grouped,
    { place: { kind: "favorites" }, count: count({ kind: "favorites" }) },
    { place: { kind: "recent" }, count: count({ kind: "recent" }) },
  ];
}

const nameOfPlace = (place: Place, collection: Collection | undefined): string =>
  place.kind === "collection" ? (collection?.name ?? "") : placeName(place);
