import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState, type CSSProperties } from "react";
import { engine, pageUrl, type Comic, type OpenedComic, type PageSize, type PageView } from "../engine";
import type { Neighbours, Volume } from "../library/series";
import { useSteps } from "../navigation/inputs";
import { loadPage } from "../pageImages";
import { FITS, turnEffect, useFit, usePageTransition, type Fit } from "../preferences";
import { leavesTurn, motionAllowed, saveSettings, useSettings } from "../settings/store";
import { changeScreen, toggled, useScreenMode } from "../window/fullscreen";
import { useActivity } from "./activity";
import { Bars } from "./Bars";
import { BookView } from "./book/BookView";
import type { LoadPage } from "./book/textures";
import { canScroll, type Zone } from "./gestures";
import { useHint } from "./hint";
import { Loupe } from "./Loupe";
import { startMode, type ChosenMode } from "./mode";
import { FIT_NAMES, Panel, type PanelTab } from "./Panel";
import { createProgressSaver } from "./progress";
import { actionFor, keyOf, useShortcuts, type Action } from "./shortcuts";
import { buildSpreads } from "./spreads";
import { Stage } from "./Stage";
import { setTimer, useTimer } from "./timer";
import { VolumeCard } from "./VolumeCard";
import { useBookLoupe, useZoom, ZOOM_STEP, type Point } from "./zoom";

const SCROLL_STEP_PX = 120;
/** Soltar la tecla de la lupa antes de este tiempo la deja fija. */
const TAP_MS = 250;
/** Ya se explicó por qué las hojas del libro no giran solas. */
const STILL_LEAVES_KEY = "kioku.stillLeaves";

interface Props {
  comic: OpenedComic;
  volumes: Neighbours;
  /** Fichas de su serie, incluida la suya. */
  series: number[];
  /** Motivo por el que no se pudo abrir otro tomo. */
  error: string | null;
  /** Se abrió desde Windows y no estaba en la biblioteca. `stays`: se queda en ella. */
  guest: { stays: boolean } | null;
  onGuest: (stays: boolean) => void;
  onClose: () => void;
  /** Cambia a otro tomo sin salir del lector. */
  onVolume: (volume: Comic) => void;
}

export function Reader(props: Props) {
  const { comic, volumes, series, error: openError, guest, onGuest, onClose, onVolume } = props;
  const lastPage = comic.pageCount - 1;
  const [page, setPage] = useState(comic.startPage);
  const [bookmarks, setBookmarks] = useState(comic.bookmarks);
  const [fit, setFit] = useFit();
  const [transition, setTransition] = usePageTransition();
  const [panel, setPanel] = useState<PanelTab | null>(null);
  const [error, setError] = useState<string | null>(null);
  const settings = useSettings();
  const [mode, setMode] = useState(() => startMode(comic.mode, settings.reader));
  const screenMode = useScreenMode();
  const fullscreen = screenMode !== "window";
  const { controls } = settings.reader;
  /** Las barras tienen su sitio y no tapan nada; con un clic en el centro se apartan. */
  const docked = controls === "docked" && !fullscreen;
  const [bare, setBare] = useState(false);
  const activity = useActivity(controls === "edges" ? "edges" : "move", settings.reader.hideAfter);
  const [hint, say] = useHint();
  const { shortcuts, assign, restore } = useShortcuts();
  const stage = useRef<HTMLDivElement>(null);
  const { zoom, zoomBy, zoomTo, resetZoom } = useZoom(stage);
  const bookLoupe = useBookLoupe(stage, zoom, zoomTo);
  /** Dónde se abrió la lupa de la vista plana, o `null` si está cerrada. */
  const [lens, setLens] = useState<Point | null>(null);
  const pointer = useRef<Point>({ x: window.innerWidth / 2, y: window.innerHeight / 2 });
  const loupeSince = useRef(0);
  const timer = useTimer();
  const enterAtEnd = useRef(false);
  /** Extremo por el que se ha querido salir del tomo. */
  const [edge, setEdge] = useState<-1 | 1 | null>(null);

  const [bookFails, setBookFails] = useState(false);
  const [bookNotice, setBookNotice] = useState(false);
  const [guestNotice, setGuestNotice] = useState(guest !== null);
  const [explained, setExplained] = useState(() => localStorage.getItem(STILL_LEAVES_KEY) !== null);
  const view: PageView = mode.view === "book" && bookFails ? "double" : mode.view;
  const paired = view !== "single";
  const sizes = usePageSizes(comic.id, paired);
  const spreads = useMemo(
    () => buildSpreads(comic.pageCount, { paired, firstAlone: mode.firstAlone }, sizes),
    [comic.pageCount, paired, mode.firstAlone, sizes],
  );
  const position = spreads.findIndex((pages) => pages.includes(page));
  const spread = spreads[position] ?? [page];
  // Solo existen la vista actual y sus vecinas; el resto no ocupa memoria.
  const neighbors = [1, 2, -1].map((step) => spreads[position + step] ?? []);

  const effect = turnEffect(transition);
  const load = useCallback<LoadPage>(
    (target, urgent, signal) => loadPage(pageUrl(comic.id, target), urgent, signal),
    [comic.id],
  );

  const saver = useMemo(
    () =>
      createProgressSaver(
        (value) => engine.saveProgress(comic.id, value).then(() => setError(null)),
        (reason) => setError(`No se está guardando tu progreso. ${reason}`),
      ),
    [comic.id],
  );
  // Ver la última página, aunque sea en pareja, cuenta como terminar.
  const reached = spread.includes(lastPage) ? lastPage : page;
  useEffect(() => saver.push(reached), [saver, reached]);

  function goTo(target: number) {
    enterAtEnd.current = false;
    setEdge(null);
    setPage(target);
  }

  function turn(step: number, atEnd = false) {
    const next = spreads[position + step]?.[0];
    if (next === undefined) {
      // Al principio solo hay algo que ofrecer si existe un tomo anterior.
      if (step > 0 || volumes.previous) setEdge(step > 0 ? 1 : -1);
      return;
    }
    enterAtEnd.current = atEnd;
    setPage(next);
  }

  async function openVolume(volume: Volume | null) {
    if (!volume) return;
    await saver.flush();
    onVolume(volume.comic);
  }
  const beyond = edge === null ? null : edge > 0 ? volumes.next : volumes.previous;

  /** Recorre la página por tramos y, al llegar al borde, pasa a la siguiente. */
  function readOn(step: number) {
    const view = stage.current;
    if (view && canScroll(view, step)) view.scrollBy({ top: step * view.clientHeight * 0.85, behavior: "smooth" });
    else turn(step, step < 0);
  }

  function changeMode(next: ChosenMode) {
    setMode(next);
    engine
      .saveMode(comic.id, next)
      .catch((reason) => setError(`No se pudo recordar el modo de lectura. ${reason}`));
  }

  const changeView = (next: PageView) => {
    stopLoupe();
    resetZoom();
    changeMode({ ...mode, view: next });
  };

  function changeFit(next: Fit) {
    resetZoom();
    setFit(next);
    say(`Ajuste: ${FIT_NAMES[next]}`);
  }

  function changeDirection(rightToLeft: boolean) {
    changeMode({ ...mode, rightToLeft });
    say(rightToLeft ? "Manga: se avanza hacia la izquierda" : "Occidental: se avanza hacia la derecha");
  }

  const magnifying = lens !== null || bookLoupe.active;
  function startLoupe() {
    if (magnifying) return stopLoupe();
    loupeSince.current = performance.now();
    if (view === "book") bookLoupe.start(pointer.current);
    else setLens(pointer.current);
  }
  function stopLoupe() {
    setLens(null);
    bookLoupe.stop();
  }

  /** Muestra u oculta los controles, estén donde estén. */
  function toggleControls() {
    if (!docked) return activity.toggle();
    setBare(!bare);
    if (!bare) say("Un clic en el centro devuelve los controles");
  }

  function press(zone: Zone) {
    if (magnifying) stopLoupe();
    else if (zone === 0) toggleControls();
    else turn(zone * forwardSide);
  }

  const markedHere = bookmarks.filter((marked) => spread.includes(marked));
  async function toggleBookmark() {
    const adding = markedHere.length === 0;
    const pages = adding ? spread.slice(0, 1) : markedHere;
    try {
      for (const target of pages) await engine.saveBookmark(comic.id, target, adding);
      setBookmarks((current) =>
        [...current.filter((marked) => !pages.includes(marked)), ...(adding ? pages : [])].sort((a, b) => a - b),
      );
      say(adding ? `Página ${pages.map((marked) => marked + 1).join()} marcada` : "Marcador quitado");
    } catch (reason) {
      setError(`No se pudo guardar el marcador. ${reason}`);
    }
  }

  function toggleFullscreen() {
    changeScreen((mode) => toggled(mode, true), settings.reader.screen).catch((reason) => setError(String(reason)));
  }

  function toggleFocus() {
    const next = controls === "edges" ? "docked" : "edges";
    saveSettings({ ...settings, reader: { ...settings.reader, controls: next } });
    say(next === "edges" ? "Sin distracciones: los controles salen junto a los bordes" : "Controles a la vista");
  }

  async function close() {
    await saver.flush();
    onClose();
    engine.closeComic(comic.id).catch(console.error);
  }

  const forwardSide = mode.rightToLeft ? -1 : 1;
  const actions: Record<Action, () => void> = {
    right: () => turn(forwardSide),
    left: () => turn(-forwardSide),
    next: () => turn(1),
    previous: () => turn(-1),
    forward: () => readOn(1),
    backward: () => readOn(-1),
    down: () => stage.current?.scrollBy({ top: SCROLL_STEP_PX, behavior: "smooth" }),
    up: () => stage.current?.scrollBy({ top: -SCROLL_STEP_PX, behavior: "smooth" }),
    first: () => goTo(0),
    last: () => goTo(lastPage),
    zoomIn: () => zoomBy(ZOOM_STEP),
    zoomOut: () => zoomBy(1 / ZOOM_STEP),
    zoomReset: resetZoom,
    loupe: startLoupe,
    fit: () => {
      if (view === "book") say("En el libro la página siempre se ve entera");
      else changeFit(FITS[(FITS.indexOf(fit) + 1) % FITS.length] ?? "screen");
    },
    doublePage: () => changeView(view === "double" ? "single" : "double"),
    book: () => changeView(view === "book" ? "double" : "book"),
    direction: () => changeDirection(!mode.rightToLeft),
    bookmark: () => void toggleBookmark(),
    pages: () => setPanel(panel === "pages" ? null : "pages"),
    focus: toggleFocus,
    nextVolume: () => void openVolume(volumes.next),
    previousVolume: () => void openVolume(volumes.previous),
    fullscreen: toggleFullscreen,
  };
  /** Con la tarjeta de fin de tomo a la vista, repetir el gesto cambia de tomo. */
  const advances: Partial<Record<Action, -1 | 1>> = {
    right: forwardSide,
    left: forwardSide > 0 ? -1 : 1,
    next: 1,
    forward: 1,
    previous: -1,
    backward: -1,
  };

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.key === "Escape") {
      event.preventDefault();
      if (edge !== null) setEdge(null);
      else if (magnifying) stopLoupe();
      else if (panel) setPanel(null);
      // Quien siempre lee a pantalla completa espera volver a la biblioteca.
      else if (screenMode === "reader" && !settings.reader.fullscreen) toggleFullscreen();
      else void close();
      return;
    }
    const key = keyOf(event);
    // Espacio sobre un control con foco debe pulsar ese control.
    const onControl = event.target instanceof HTMLButtonElement || event.target instanceof HTMLInputElement;
    if (!key || (onControl && key.endsWith(" "))) return;
    const action = actionFor(shortcuts, key);
    if (!action) return;
    event.preventDefault();
    if (action === "loupe" && event.repeat) return;
    const step = advances[action];
    if (edge !== null && step) {
      if (step !== edge) setEdge(null);
      // Mantener la tecla pulsada no debe saltar de un tomo a otro.
      else if (!event.repeat) void openVolume(beyond);
      return;
    }
    actions[action]();
  });
  const onKeyUp = useEffectEvent((event: KeyboardEvent) => {
    const key = keyOf(event);
    if (!key || actionFor(shortcuts, key) !== "loupe") return;
    if (performance.now() - loupeSince.current > TAP_MS) stopLoupe();
  });
  // Aquí Atrás sale del cómic; nunca pasa páginas.
  useSteps({
    onStep: (step) => step < 0 && void close(),
    isTaken: (key) => actionFor(shortcuts, key) !== undefined,
  });
  const left = useEffectEvent(stopLoupe);
  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKey(event);
    const released = (event: KeyboardEvent) => onKeyUp(event);
    // Si la ventana pierde el foco, no llegará el aviso de soltar la tecla.
    const onBlur = () => left();
    window.addEventListener("keydown", listener);
    window.addEventListener("keyup", released);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", listener);
      window.removeEventListener("keyup", released);
      window.removeEventListener("blur", onBlur);
    };
  }, []);

  const shown = spread.map((index) => index + 1).join("-");
  const floating = !docked;
  const showBars = floating || !bare;
  const classes = [
    "reader",
    docked && !bare && "with-bars",
    floating && !activity.controls && !panel && "controls-hidden",
    !activity.pointer && !panel && "pointer-hidden",
    panel && "with-panel",
    magnifying && "with-loupe",
    settings.reader.dim > 0 && "dimmed",
  ];

  return (
    <main
      className={classes.filter(Boolean).join(" ")}
      data-theme="glass-dark"
      style={{ "--page-light": 1 - settings.reader.dim / 100 } as CSSProperties}
      onMouseMove={(event) => {
        pointer.current = { x: event.clientX, y: event.clientY };
        bookLoupe.onPointer(pointer.current);
        activity.onMouseMove(event);
      }}
      onFocus={activity.show}
      onMouseDown={(event) => {
        // Un botón pulsado con el ratón no se queda con el teclado.
        if (event.target instanceof Element && event.target.closest("button")) event.preventDefault();
      }}
    >
      {view === "book" ? (
        <BookView
          ref={stage}
          load={load}
          spreads={spreads}
          position={position}
          sizes={sizes}
          rightToLeft={mode.rightToLeft}
          look={settings.book}
          animated={leavesTurn(settings.book)}
          lively={motionAllowed()}
          zoom={zoom}
          onTurn={turn}
          onPress={press}
          onZoom={zoomBy}
          onUnavailable={() => {
            setBookFails(true);
            setBookNotice(true);
          }}
        />
      ) : (
        <Stage
          ref={stage}
          openedId={comic.id}
          spread={spread}
          neighbors={neighbors}
          rightToLeft={mode.rightToLeft}
          fit={fit}
          zoom={zoom}
          effect={effect}
          enterAtEnd={enterAtEnd}
          onTurn={turn}
          onPress={press}
          onZoom={zoomBy}
        />
      )}

      {lens && <Loupe load={load} start={lens} />}

      {showBars && (
        <Bars
          docked={docked}
          title={comic.title}
          onClose={() => void close()}
          volumes={volumes}
          onVolume={(volume) => void openVolume(volume)}
          shown={shown}
          page={reached}
          pageCount={comic.pageCount}
          onPage={goTo}
          rightToLeft={mode.rightToLeft}
          onDirection={changeDirection}
          view={view}
          onView={changeView}
          fit={fit}
          onFit={changeFit}
          zoom={zoom}
          onZoom={zoomBy}
          onZoomReset={resetZoom}
          onLoupe={startLoupe}
          marked={markedHere.length > 0}
          onMark={() => void toggleBookmark()}
          panel={panel}
          onPanel={(tab) => setPanel(panel === tab ? null : tab)}
          fullscreen={fullscreen}
          onFullscreen={toggleFullscreen}
        />
      )}
      {panel && (
        <Panel
          tab={panel}
          onTab={setPanel}
          onClose={() => setPanel(null)}
          openedId={comic.id}
          pageCount={comic.pageCount}
          visiblePages={spread}
          bookmarks={bookmarks}
          onPage={goTo}
          mode={mode}
          onMode={changeMode}
          seriesSize={series.length}
          onSeriesMode={() => engine.saveModeFor(series, mode)}
          view={view}
          onView={changeView}
          look={settings.book}
          onLook={(book) => saveSettings({ ...settings, book })}
          dim={settings.reader.dim}
          onDim={(dim) => saveSettings({ ...settings, reader: { ...settings.reader, dim } })}
          timer={timer}
          fit={fit}
          onFit={changeFit}
          transition={transition}
          onTransition={setTransition}
          shortcuts={shortcuts}
          onAssign={assign}
          onRestore={restore}
        />
      )}
      {hint && (
        <p key={hint} className="reader-hint surface" role="status">
          {hint}
        </p>
      )}
      {edge !== null && (
        <VolumeCard
          side={edge}
          title={comic.title}
          volume={beyond}
          inSeries={series.length > 1}
          onOpen={() => void openVolume(beyond)}
          onLibrary={() => void close()}
          onRestart={() => goTo(0)}
          onClose={() => setEdge(null)}
        />
      )}
      {view === "book" && !explained && !leavesTurn(settings.book) && settings.book.turning === "system" && (
        <div className="notice reader-message" role="status">
          <p>Windows tiene las animaciones reducidas, así que las hojas no giran solas. Puedes arrastrarlas.</p>
          <button
            className="button primary"
            onClick={() => saveSettings({ ...settings, book: { ...settings.book, turning: "on" } })}
          >
            Girar las hojas
          </button>
          <button
            className="button"
            onClick={() => {
              localStorage.setItem(STILL_LEAVES_KEY, "1");
              setExplained(true);
            }}
          >
            Así está bien
          </button>
        </div>
      )}
      {guest && guestNotice && (
        <div className="notice reader-message" role="status">
          <p>{guest.stays ? "Se ha añadido a tu biblioteca." : "Al cerrarlo no quedará en tu biblioteca."}</p>
          <button className="button" onClick={() => onGuest(!guest.stays)}>
            {guest.stays ? "No guardarlo" : "Guardarlo"}
          </button>
          <button className="button primary" onClick={() => setGuestNotice(false)}>
            Entendido
          </button>
        </div>
      )}
      {bookNotice && (
        <div className="notice reader-message" role="alert">
          <p>Este equipo no puede mostrar el modo libro. Se ven dos páginas a la vez.</p>
          <button className="button" onClick={() => setBookNotice(false)}>
            Entendido
          </button>
        </div>
      )}
      {timer.finished && (
        <div className="notice reader-message" role="alert">
          <p>Han pasado los {timer.minutes} minutos.</p>
          <button className="button" onClick={() => setTimer(0)}>
            Seguir leyendo
          </button>
          <button
            className="button primary"
            onClick={() => {
              setTimer(0);
              void close();
            }}
          >
            Terminar
          </button>
        </div>
      )}
      {(error ?? openError) && (
        <p className="notice error reader-message" role="alert">
          {error ?? openError}
        </p>
      )}
    </main>
  );
}

/** Tamaños de las páginas; solo se piden si hacen falta para formar parejas. */
function usePageSizes(openedId: number, needed: boolean): (PageSize | null)[] {
  const [sizes, setSizes] = useState<(PageSize | null)[]>([]);
  useEffect(() => {
    if (!needed) return;
    // Sin tamaños también se puede leer: solo se emparejan todas las páginas.
    engine.pageSizes(openedId).then(setSizes, console.error);
  }, [openedId, needed]);
  return sizes;
}
