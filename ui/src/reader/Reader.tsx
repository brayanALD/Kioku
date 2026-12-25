import {
  ArrowLeft,
  Bookmark,
  Images,
  Maximize,
  Minimize,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  ZoomIn,
  ZoomOut,
  type LucideIcon,
} from "lucide-react";
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState, type ComponentProps, type CSSProperties, type MouseEvent } from "react";
import { Choice } from "../controls/Choice";
import { Switch } from "../controls/Switch";
import { engine, pageUrl, type Comic, type OpenedComic, type PageSize, type PageView } from "../engine";
import type { Neighbours, Volume } from "../library/series";
import { loadPage } from "../pageImages";
import { useSteps } from "../navigation/inputs";
import { FITS, turnEffect, useFit, usePageTransition, type Fit } from "../preferences";
import type { ReaderSettings } from "../settings/settings";
import { motionAllowed, saveSettings, useSettings } from "../settings/store";
import { changeScreen, toggled, useScreenMode } from "../window/fullscreen";
import { Panel, VIEW_NAMES, type PanelTab } from "./Panel";
import { createProgressSaver } from "./progress";
import { actionFor, keyOf, useShortcuts, type Action } from "./shortcuts";
import { buildSpreads } from "./spreads";
import { BookView } from "./book/BookView";
import type { LoadPage } from "./book/textures";
import { canScroll } from "./gestures";
import { Stage } from "./Stage";
import { startMode, type ChosenMode } from "./mode";
import { setTimer, useTimer } from "./timer";
import { VolumeCard } from "./VolumeCard";
import { useLoupe, useZoom, ZOOM_STEP } from "./zoom";

/** Franja de arriba y de abajo que muestra los controles al leer sin distracciones. */
const EDGE_PX = 90;
const SCROLL_STEP_PX = 120;

interface Props {
  comic: OpenedComic;
  volumes: Neighbours;
  /** Fichas de su serie, incluida la suya. */
  series: number[];
  /** Motivo por el que no se pudo abrir otro tomo. */
  error: string | null;
  onClose: () => void;
  /** Cambia a otro tomo sin salir del lector. */
  onVolume: (volume: Comic) => void;
}

export function Reader({ comic, volumes, series, error: openError, onClose, onVolume }: Props) {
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
  const activity = useActivity(settings.reader);
  const { shortcuts, assign, restore } = useShortcuts();
  const stage = useRef<HTMLDivElement>(null);
  const { zoom, zoomBy, zoomTo, resetZoom } = useZoom(stage);
  const loupe = useLoupe(stage, zoom, zoomTo);
  const timer = useTimer();
  const enterAtEnd = useRef(false);
  /** Extremo por el que se ha querido salir del tomo. */
  const [edge, setEdge] = useState<-1 | 1 | null>(null);

  const [bookFails, setBookFails] = useState(false);
  const [bookNotice, setBookNotice] = useState(false);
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
    resetZoom();
    changeMode({ ...mode, view: next });
  };

  function changeFit(next: Fit) {
    resetZoom();
    setFit(next);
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
    } catch (reason) {
      setError(`No se pudo guardar el marcador. ${reason}`);
    }
  }

  function toggleFullscreen() {
    changeScreen((mode) => toggled(mode, true), settings.reader.screen).catch((reason) => setError(String(reason)));
  }

  function toggleFocus() {
    const controls = settings.reader.controls === "edges" ? "move" : "edges";
    saveSettings({ ...settings, reader: { ...settings.reader, controls } });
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
    loupe: loupe.start,
    fit: () => {
      changeFit(FITS[(FITS.indexOf(fit) + 1) % FITS.length] ?? "screen");
      activity.show();
    },
    doublePage: () => changeView(view === "double" ? "single" : "double"),
    book: () => changeView(view === "book" ? "double" : "book"),
    direction: () => {
      changeMode({ ...mode, rightToLeft: !mode.rightToLeft });
      activity.show();
    },
    bookmark: () => {
      void toggleBookmark();
      activity.show();
    },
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
    if (key && actionFor(shortcuts, key) === "loupe") loupe.stop();
  });
  // Aquí Atrás sale del cómic; nunca pasa páginas.
  useSteps({
    onStep: (step) => step < 0 && void close(),
    isTaken: (key) => actionFor(shortcuts, key) !== undefined,
  });
  const stopLoupe = useEffectEvent(loupe.stop);
  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKey(event);
    const released = (event: KeyboardEvent) => onKeyUp(event);
    // Si la ventana pierde el foco, no llegará el aviso de soltar la tecla.
    const left = () => stopLoupe();
    window.addEventListener("keydown", listener);
    window.addEventListener("keyup", released);
    window.addEventListener("blur", left);
    return () => {
      window.removeEventListener("keydown", listener);
      window.removeEventListener("keyup", released);
      window.removeEventListener("blur", left);
    };
  }, []);

  const shown = spread.map((index) => index + 1).join("-");
  const classes = [
    "reader",
    !activity.controls && !panel && "controls-hidden",
    !activity.pointer && !panel && "pointer-hidden",
    panel && "with-panel",
    loupe.active && "with-loupe",
    settings.reader.dim > 0 && "dimmed",
  ];

  return (
    <main
      className={classes.filter(Boolean).join(" ")}
      data-theme="glass-dark"
      style={{ "--page-light": 1 - settings.reader.dim / 100 } as CSSProperties}
      onMouseMove={(event) => {
        loupe.onPointer({ x: event.clientX, y: event.clientY });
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
          animated={effect !== null}
          lively={motionAllowed()}
          zoom={zoom}
          onTurn={turn}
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
          onZoom={zoomBy}
        />
      )}

      <header className="bar bar-top">
        <div className="bar-group surface">
          <BarButton icon={ArrowLeft} label="Volver" onClick={() => void close()} />
          <h1 title={comic.title}>{comic.title}</h1>
          {(volumes.previous || volumes.next) && (
            <div className="volumes" role="group" aria-label="Tomos de la serie">
              <VolumeButton icon={SkipBack} name="Anterior" volume={volumes.previous} onOpen={openVolume} />
              <VolumeButton icon={SkipForward} name="Siguiente" volume={volumes.next} onOpen={openVolume} />
            </div>
          )}
        </div>
        <div className="bar-group surface">
          <BarButton
            icon={Bookmark}
            filled={markedHere.length > 0}
            label={markedHere.length > 0 ? "Marcada" : "Marcar"}
            aria-pressed={markedHere.length > 0}
            onClick={() => void toggleBookmark()}
          />
          <BarButton
            icon={Images}
            label="Páginas"
            aria-expanded={panel === "pages"}
            onClick={() => setPanel(panel === "pages" ? null : "pages")}
          />
          <BarButton
            icon={SlidersHorizontal}
            label="Ajustes"
            aria-expanded={panel === "settings"}
            onClick={() => setPanel(panel === "settings" ? null : "settings")}
          />
          <BarButton
            icon={fullscreen ? Minimize : Maximize}
            label={fullscreen ? "Salir de pantalla completa" : "Pantalla completa"}
            onClick={toggleFullscreen}
          />
        </div>
      </header>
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
      <footer className="bar bar-bottom">
        <div className="bar-group surface">
          <input
            type="range"
            dir={mode.rightToLeft ? "rtl" : "ltr"}
            aria-label="Página"
            aria-valuetext={`Página ${shown} de ${comic.pageCount}`}
            min={0}
            max={lastPage}
            disabled={lastPage === 0}
            value={reached}
            onChange={(event) => goTo(Number(event.target.value))}
          />
          <output>
            {shown} / {comic.pageCount}
          </output>
          <Choice
            label="Vista"
            value={view}
            options={VIEW_NAMES}
            onChange={changeView}
          />
          <Switch
            className="bar-switch"
            label="Manga"
            checked={mode.rightToLeft}
            onChange={(rightToLeft) => changeMode({ ...mode, rightToLeft })}
          />
          <div className="zoom" role="group" aria-label="Zoom">
            <button className="button icon-only round" aria-label="Alejar" onClick={() => zoomBy(1 / ZOOM_STEP)}>
              <ZoomOut />
            </button>
            <button className="button" title="Quitar el zoom" onClick={resetZoom}>
              {Math.round(zoom * 100)} %
            </button>
            <button className="button icon-only round" aria-label="Acercar" onClick={() => zoomBy(ZOOM_STEP)}>
              <ZoomIn />
            </button>
          </div>
        </div>
      </footer>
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

interface BarButtonProps extends ComponentProps<"button"> {
  icon: LucideIcon;
  label: string;
  filled?: boolean;
}

/** Botón de la barra. Con poco ancho solo se ve el icono. */
function BarButton({ icon: Icon, label, filled = false, ...button }: BarButtonProps) {
  return (
    <button className="button" aria-label={label} title={label} {...button}>
      <Icon fill={filled ? "currentColor" : "none"} />
      <span className="button-label">{label}</span>
    </button>
  );
}

interface VolumeButtonProps {
  icon: LucideIcon;
  name: string;
  volume: Volume | null;
  onOpen: (volume: Volume | null) => void;
}

function VolumeButton({ icon: Icon, name, volume, onOpen }: VolumeButtonProps) {
  const label = volume ? `${name}: ${volume.comic.title}` : `${name}: no hay`;
  return (
    <button className="button icon-only" aria-label={label} title={label} disabled={!volume} onClick={() => onOpen(volume)}>
      <Icon />
    </button>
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

/** Muestra los controles y el puntero al haber actividad, y los oculta tras un momento. */
function useActivity({ controls: when, hideAfter }: ReaderSettings) {
  const [controls, setControls] = useState(true);
  const [pointer, setPointer] = useState(true);
  const timer = useRef<number>(undefined);

  const wake = useCallback(
    (withControls: boolean, stay = false) => {
      setPointer(true);
      if (withControls) setControls(true);
      window.clearTimeout(timer.current);
      if (stay) return;
      timer.current = window.setTimeout(() => {
        setControls(false);
        setPointer(false);
      }, hideAfter * 1000);
    },
    [hideAfter],
  );
  const show = useCallback(() => wake(true), [wake]);
  // Al cambiar de ajuste se ven un momento: así se nota qué cambió.
  useEffect(() => {
    show();
    return () => window.clearTimeout(timer.current);
  }, [show, when]);

  function onMouseMove({ clientY, target, currentTarget }: MouseEvent<HTMLElement>) {
    const overControls = target instanceof Element && target.closest(".bar") !== null;
    const nearEdge = clientY < EDGE_PX || clientY > currentTarget.clientHeight - EDGE_PX;
    wake(when === "move" || nearEdge || overControls, overControls);
  }
  return { controls, pointer, show, onMouseMove };
}
