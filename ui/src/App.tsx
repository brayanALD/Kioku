import { lazy, Suspense, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { DropTarget, opensOnDrop } from "./DropTarget";
import { coverUrl, engine, type Comic, type Drag, type OpenedComic, type Presence } from "./engine";
import { coverAppears, coverInSight, fly, onImpatience, rectOf, type Rect } from "./flight";
import { t } from "./i18n";
import { useLanguage } from "./i18n/language";
import { LOST } from "./library/filters";
import { Library } from "./library/Library";
import { neighbours, seriesOf } from "./library/series";
import { useImporter } from "./library/useImporter";
import { useLibrary } from "./library/useLibrary";
import { isTyping } from "./navigation/inputs";
import { useNavigation } from "./navigation/useNavigation";
import { startMode } from "./reader/mode";
import { Reader } from "./reader/Reader";
import { actionFor, keyOf, loadShortcuts } from "./reader/shortcuts";
import type { Entrance } from "./reader/useCeremony";
import { SettingsScreen, type Section } from "./settings/SettingsScreen";
import { bookOpens, useSettings } from "./settings/store";
import { useWelcome } from "./welcome/newcomer";
import { useBeforeClosing, useClosingDoubt } from "./window/closing";
import { ClosingDialog } from "./window/ClosingDialog";
import { changeScreen, toggled, useScreenMode, whenClosed, whenOpened } from "./window/fullscreen";

/** Se carga aparte: casi siempre no hace falta. */
const Welcome = lazy(() => import("./welcome/Welcome"));

const toggleApp = () => changeScreen((mode) => toggled(mode, false)).catch(console.error);

export function App() {
  // Al cambiar de idioma se vuelve a dibujar todo lo que cuelga de aquí.
  useLanguage();
  /** Apartado de Configuración que se ve, si está abierta. */
  const [configuring, setConfiguring] = useState<Section | null>(null);
  const [opened, setOpened] = useState<OpenedComic | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  /** Cómic que no se pudo abrir porque su archivo falta o su unidad no responde. */
  const [lost, setLost] = useState<{ id: number; presence: Presence } | null>(null);
  /** Cómic abierto desde Windows que no estaba en la biblioteca, y si se queda en ella. */
  const [guest, setGuest] = useState<{ id: number; stays: boolean } | null>(null);
  const [entrance, setEntrance] = useState<Entrance | null>(null);
  /**
   * La biblioteca sigue detrás del lector mientras la portada va (`in`), mientras se prepara
   * para recibirla (`waiting`) y mientras vuelve (`out`).
   */
  const [passing, setPassing] = useState<"in" | "waiting" | "out" | null>(null);
  /** Lo que se está arrastrando sobre la ventana. */
  const [drag, setDrag] = useState<Drag | null>(null);
  const busy = useRef(false);
  const library = useLibrary();
  const importer = useImporter(library.refresh);
  const navigation = useNavigation();

  /** Es la primera vez que se abre Kioku, o se ha pedido otra vez desde Configuración. */
  const [newcomer, welcomed] = useWelcome();
  const [touring, setTouring] = useState(false);

  const { reader, book, checkOnStart } = useSettings();
  const screenMode = useScreenMode();

  const report = (reason: unknown) => setError(String(reason));

  /** Muestra un cómic. Si se ve como un libro, primero aparece cerrado. */
  function enter(comic: OpenedComic, home: HTMLElement | null) {
    const staged = startMode(comic.mode, reader, comic.strip).view === "book" && bookOpens(book);
    // Si la ventana va a cambiar de tamaño, la portada llegaría a otro sitio.
    const travels = home !== null && whenOpened(screenMode, reader.fullscreen) === screenMode;
    const cover = coverUrl({ id: comic.comicId ?? 0, manga: comic.mode.rightToLeft ?? false });
    setEntrance(staged ? { cover, home: travels ? home : null } : null);
    setPassing(staged && travels ? "in" : null);
    setOpened(comic);
  }

  /**
   * Abre un cómic y lo muestra. Devuelve `null` si no se pudo o no había nada que abrir.
   * `show` sustituye a la entrada normal, por ejemplo al cambiar de tomo.
   */
  async function open(request: () => Promise<OpenedComic | null>, id?: number, show = enter) {
    if (busy.current) return null;
    busy.current = true;
    const home = id === undefined ? null : coverInSight(id);
    setOpening(true);
    setError(null);
    setLost(null);
    try {
      const comic = await request();
      if (comic) show(comic, home);
      return comic;
    } catch (reason) {
      const presence = id === undefined ? "here" : await engine.comicPresence(id).catch(() => "here" as const);
      if (id !== undefined && presence !== "here") setLost({ id, presence });
      setError(String(reason));
      // El aviso se muestra en la biblioteca, y su ficha dice ahora si falta.
      setConfiguring(null);
      void library.refresh();
      return null;
    } finally {
      busy.current = false;
      setOpening(false);
    }
  }

  const read = async (id: number) => {
    if (await open(() => engine.openComic(id), id)) navigation.opened(id);
  };

  /** Abre lo que se ha pedido desde Windows. */
  const openRequested = useEffectEvent(async (request = engine.startupComic) => {
    const comic = await open(request);
    if (comic?.comicId == null) return;
    navigation.opened(comic.comicId);
    if (comic.added) setGuest({ id: comic.comicId, stays: reader.keepOpened });
  });
  useEffect(() => {
    void openRequested();
    return engine.onOpenRequested(() => void openRequested());
  }, []);

  const onDrag = useEffectEvent((next: Drag) => {
    setDrag(next.phase === "over" && next.items > 0 ? next : null);
    if (next.phase !== "dropped" || next.items === 0) return;
    if (opensOnDrop(next, opened !== null)) void openRequested(engine.openDropped);
    else if (!importer.running) {
      // El resultado se cuenta en la biblioteca.
      setConfiguring(null);
      void importer.run("dropped");
    }
  });
  useEffect(() => engine.onDrag((next) => onDrag(next)), []);

  const checkFolders = useEffectEvent(() => {
    if (checkOnStart) void importer.run("review", true);
  });
  useEffect(() => checkFolders(), []);

  // Al abrir y al cerrar un cómic cambian su ficha y su avance.
  const { refresh } = library;
  useEffect(() => void refresh(), [refresh, opened]);

  /** Atrás o Adelante. Volver a un cómic lo abre otra vez. */
  async function step(by: -1 | 1) {
    const stop = navigation.beside(by);
    if (stop?.kind === "comic" && !(await open(() => engine.openComic(stop.id), stop.id))) return;
    navigation.move(by);
  }

  const { comics } = library;
  const current = opened?.comicId ?? null;
  const volumes = useMemo(() => neighbours(comics ?? [], current), [comics, current]);
  const series = useMemo(() => {
    const comic = comics?.find(({ id }) => id === current);
    return comics && comic ? seriesOf(comics, comic).map(({ id }) => id) : [];
  }, [comics, current]);

  /** Un tomo ya leído se abre por el final si se llega a él hacia atrás. */
  async function changeVolume(volume: Comic) {
    const backwards = volume.finished && volumes.previous?.comic === volume;
    const request = async () => {
      const comic = await engine.openComic(volume.id);
      return backwards ? { ...comic, startPage: comic.pageCount - 1 } : comic;
    };
    // Quien pasa de un tomo a otro sigue leyendo: no hay portada que vuelva a abrirse.
    const goOn = (comic: OpenedComic) => {
      setEntrance(null);
      setOpened(comic);
    };
    if (await open(request, undefined, goOn)) navigation.changedComic(volume.id);
  }

  /** La portada vuelve a su sitio de la biblioteca, si ese sitio está a la vista. */
  async function flyHome(id: number, exit: Rect) {
    const manga = comics?.find((comic) => comic.id === id)?.manga;
    setPassing("waiting");
    await refresh();
    const home = await coverAppears(id);
    if (!home) return;
    const flight = fly(coverUrl({ id, manga }), exit, rectOf(home), home);
    const calm = onImpatience(flight.skip);
    setPassing("out");
    await flight.landed;
    calm();
    flight.remove();
  }

  async function closeReader(exit: Rect | null) {
    const stays = !guest || guest.stays;
    // Al salir de la pantalla completa, la biblioteca cambia de tamaño y con ella su sitio.
    if (exit && current !== null && stays && whenClosed(screenMode) === screenMode) await flyHome(current, exit);
    setPassing(null);
    setOpened(null);
    if (guest && !stays) void library.change(engine.removeComics([guest.id]));
    setGuest(null);
    if (navigation.reading) navigation.move(-1);
  }

  // Quien cierra Kioku sin cerrar antes el cómic tampoco quería guardarlo.
  useBeforeClosing(() => (guest && !guest.stays ? engine.removeComics([guest.id]) : undefined));
  useClosingDoubt(() => {
    const progress = importer.state?.kind === "running" ? importer.state.progress : null;
    if (!progress) return null;
    return {
      text: t.library.closing.importing(progress.done + 1, progress.total),
      leave: t.library.closing.stopAndClose,
    };
  });

  function seeLost() {
    setConfiguring(null);
    navigation.goTo({ kind: "all" }, { filters: LOST });
  }

  const reading = opened !== null;
  const fillScreen = useEffectEvent(() =>
    changeScreen((mode) => whenOpened(mode, reader.fullscreen), reader.screen).catch(report),
  );
  useEffect(() => {
    if (!reading) return;
    fillScreen();
    return () => void changeScreen(whenClosed).catch(console.error);
  }, [reading]);

  // Fuera del lector, el mismo atajo amplía la aplicación entera.
  useEffect(() => {
    if (reading) return;
    function onKey(event: KeyboardEvent) {
      const key = keyOf(event);
      if (!key || (isTyping(event.target) && !/^F\d+$/.test(key))) return;
      if (actionFor(loadShortcuts(), key) !== "fullscreen") return;
      event.preventDefault();
      toggleApp();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [reading]);

  return (
    <>
      {(!opened || passing !== null) && (
        <div className="behind" inert={opened !== null}>
          <div className="backdrop" aria-hidden="true" />
          {configuring ? (
            <SettingsScreen
              start={configuring}
              importer={importer}
              refresh={refresh}
              onSeeLost={seeLost}
              onTour={() => setTouring(true)}
              onClose={() => setConfiguring(null)}
            />
          ) : (
            <Library
              data={library}
              importer={importer}
              navigation={navigation}
              openError={error}
              lost={lost}
              onDismissError={() => {
                setError(null);
                setLost(null);
              }}
              onOpen={(id) => void read(id)}
              onStep={(by) => void step(by)}
              onSeeLost={seeLost}
              onSettings={(section = "appearance") => setConfiguring(section)}
              onFullscreen={toggleApp}
            />
          )}
        </div>
      )}
      {opened && (
        <Reader
          key={opened.id}
          comic={opened}
          volumes={volumes}
          series={series}
          error={error}
          guest={guest?.id === opened.comicId ? guest : null}
          onGuest={(stays) => setGuest(guest && { ...guest, stays })}
          entrance={entrance}
          onLanded={() => setPassing(null)}
          leaving={passing === "out"}
          onClose={(exit) => void closeReader(exit)}
          onVolume={(volume) => void changeVolume(volume)}
        />
      )}
      {drag && <DropTarget drag={drag} reading={opened !== null} busy={importer.running} />}
      {(touring || newcomer) && !opened && comics && (
        <Suspense>
          <Welcome
            onClose={() => {
              setTouring(false);
              welcomed();
            }}
            onImport={
              comics.length === 0 && !importer.running
                ? () => {
                    setConfiguring(null);
                    void importer.run("folder");
                  }
                : null
            }
          />
        </Suspense>
      )}
      <ClosingDialog />
      {opening && !opened && (
        <p className="opening" role="status">
          {t.common.opening}
        </p>
      )}
    </>
  );
}
