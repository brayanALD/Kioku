import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState, type CSSProperties } from "react";
import { engine, pageUrl, type Comic, type OpenedComic, type PageSize, type PageView, type Progress } from "../engine";
import type { Rect } from "../flight";
import type { Neighbours, Volume } from "../library/series";
import { useCloth } from "../library/shelf/cloth";
import { isTyping, useSteps } from "../navigation/inputs";
import { loadPage, type LoadPage } from "../pageImages";
import { FITS, turnEffect, useFit, usePageTransition, usePreference, type Fit } from "../preferences";
import { bookOpens, leavesTurn, motionAllowed, saveSettings, useSettings } from "../settings/store";
import { changeScreen, toggled, useScreenMode } from "../window/fullscreen";
import { useActivity } from "./activity";
import { Bars } from "./Bars";
import { BookView, type BookHandle } from "./book/BookView";
import type { Light } from "./book/look";
import { canScroll, type Zone } from "./gestures";
import { useHint } from "./hint";
import { Loupe } from "./Loupe";
import { startMode, type ChosenMode } from "./mode";
import { FIT_NAMES, STRIP_FIT_NAMES } from "./names";
import { Notices } from "./Notices";
import { PageJump } from "./PageJump";
import { Panel, type PanelTab } from "./Panel";
import { createEnding, createProgressSaver } from "./progress";
import { actionFor, keyOf, useShortcuts, type Action } from "./shortcuts";
import { buildSpreads } from "./spreads";
import { Stage } from "./Stage";
import type { Spot } from "./strip/layout";
import { STRIP_FITS, StripView, type Jump, type StripFit } from "./strip/StripView";
import type { Mark } from "./text";
import { useTimer } from "./timer";
import { useCeremony, type Entrance } from "./useCeremony";
import { useLoupe } from "./useLoupe";
import { usePanels } from "./usePanels";
import { useTextSearch } from "./useTextSearch";
import { VolumeCard } from "./VolumeCard";
import { useZoom, ZOOM_STEP, type Point } from "./zoom";

const SCROLL_STEP_PX = 120;
/** En vertical, pausa tras la que se guarda por dónde se va. */
const SAVE_DELAY_MS = 250;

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
  /** `null` si aparece ya abierto. */
  entrance: Entrance | null;
  /** El lector ya tapa la biblioteca. */
  onLanded: () => void;
  /** La portada está volviendo: el lector se desvanece. */
  leaving: boolean;
  /** `exit` es dónde queda la tapa si el libro se ha cerrado. */
  onClose: (exit: Rect | null) => void;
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
  const [mode, setMode] = useState(() => startMode(comic.mode, settings.reader, comic.strip));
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
  const timer = useTimer();
  const enterAtEnd = useRef(false);
  /** Extremo por el que se ha querido salir del tomo. */
  const [edge, setEdge] = useState<-1 | 1 | null>(null);

  const [bookFails, setBookFails] = useState(false);
  const view: PageView = mode.view === "book" && bookFails ? "double" : mode.view;
  const inStrip = view === "strip";
  const paired = view === "double" || view === "book";
  const { sizes, known: sizesKnown } = usePageSizes(comic.id, paired || inStrip);
  const [stripFit, setStripFit] = usePreference<StripFit>("stripFit", STRIP_FITS);
  /** Último sitio de la tira al que se ha pedido ir. */
  const [jump, setJump] = useState<Jump>({ page: comic.startPage, offset: comic.startOffset });
  const [jumping, setJumping] = useState(false);
  const text = useTextSearch(comic.id, comic.pageCount);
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
    (target, urgent, signal) => loadPage(pageUrl(comic.id, target), urgent, signal, mode.trim),
    [comic.id, mode.trim],
  );
  const loupe = useLoupe({ stage, zoom, zoomTo, book: view === "book" });
  const book = useRef<BookHandle>(null);
  const ceremony = useCeremony(book, { entrance: props.entrance, settled: sizesKnown, onLanded: props.onLanded });
  const cloth = useCloth(comic.comicId === null ? null : { id: comic.comicId, pageCount: comic.pageCount });

  const saver = useMemo(
    () =>
      createProgressSaver<Progress>(
        (value) => engine.saveProgress(comic.id, value).then(() => setError(null)),
        (reason) => setError(`No se está guardando tu progreso. ${reason}`),
      ),
    [comic.id],
  );
  // Ver la última página, aunque sea en pareja, cuenta como terminar.
  const reached = spread.includes(lastPage) ? lastPage : page;
  /** Por dónde se va. Quien no llegó leyendo a esta página puede estar solo mirando. */
  const place = useRef<Spot>({ page: comic.startPage, offset: comic.startOffset });
  const leaped = useRef(true);
  const finish = useEffectEvent(() => saver.push({ ...place.current, ended: true }));
  const [ending] = useState(() => createEnding(() => finish()));
  useEffect(() => ending.stop, [ending]);
  useEffect(() => {
    if (inStrip) return;
    place.current = { page: reached, offset: 0 };
    saver.push({ ...place.current, ended: ending.arrive(reached === lastPage, !leaped.current) });
  }, [saver, ending, reached, lastPage, inStrip]);

  // En vertical se avanza sin parar: se guarda al hacer una pausa y al cerrar.
  const unsaved = useRef<{ progress: Progress; timer: number } | null>(null);
  function saveStrip() {
    if (!unsaved.current) return;
    window.clearTimeout(unsaved.current.timer);
    saver.push(unsaved.current.progress);
    unsaved.current = null;
  }
  function onSpot(spot: Spot, atEnd: boolean, scrolled: boolean) {
    place.current = spot;
    const ended = ending.arrive(atEnd, scrolled);
    setPage(spot.page);
    window.clearTimeout(unsaved.current?.timer);
    unsaved.current = { progress: { ...spot, ended }, timer: window.setTimeout(saveStrip, SAVE_DELAY_MS) };
  }
  const save = () => {
    saveStrip();
    return saver.flush();
  };

  function goTo(target: number) {
    enterAtEnd.current = false;
    leaped.current = true;
    setEdge(null);
    panels.stop();
    setPage(target);
    setJump({ page: target, offset: 0 });
  }

  function turn(step: number, atEnd = false) {
    // En la tira solo se llega aquí desde sus extremos.
    const next = inStrip ? undefined : spreads[position + step]?.[0];
    if (next === undefined) {
      // Al principio solo hay algo que ofrecer si existe un tomo anterior.
      if (step > 0 || volumes.previous) setEdge(step > 0 ? 1 : -1);
      // Quien quiere seguir más allá del final lo ha terminado, llegara como llegara.
      if (step > 0) saver.push({ ...place.current, ended: true });
      return;
    }
    enterAtEnd.current = atEnd;
    leaped.current = false;
    setPage(next);
  }

  async function openVolume(volume: Volume | null) {
    if (!volume) return;
    await save();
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

  const panels = usePanels({
    stage,
    load,
    pageCount: comic.pageCount,
    rightToLeft: mode.rightToLeft,
    zoom,
    zoomTo,
    onPage: (target) => {
      enterAtEnd.current = false;
      leaped.current = false;
      setPage(target);
    },
    onLeave: (step) => turn(step),
    say,
  });
  /** Acercar o alejar a mano deja de seguir las viñetas. */
  function freeZoom(factor: number, point?: Point) {
    panels.drop();
    zoomBy(factor, point);
  }
  function endZoom() {
    panels.stop();
    resetZoom();
  }
  function togglePanels(at: Point) {
    if (panels.active) panels.stop();
    else if (view === "book" || inStrip) say("Las viñetas se siguen con una o dos páginas a la vista");
    else void panels.start(at);
  }

  const changeView = (next: PageView) => {
    loupe.stop();
    endZoom();
    setJump({ page, offset: 0 });
    changeMode({ ...mode, view: next });
  };

  function changeFit(next: Fit) {
    endZoom();
    setFit(next);
    say(`Ajuste: ${FIT_NAMES[next]}`);
  }
  function changeStripFit(next: StripFit) {
    resetZoom();
    setStripFit(next);
    say(`Ancho: ${STRIP_FIT_NAMES[next]}`);
  }
  const nextOf = <T,>(options: readonly T[], current: T) => options[(options.indexOf(current) + 1) % options.length] ?? current;

  function changeTrim(trim: boolean) {
    changeMode({ ...mode, trim });
    say(trim ? "Sin los márgenes vacíos" : "Con sus márgenes");
  }

  function changeDirection(rightToLeft: boolean) {
    changeMode({ ...mode, rightToLeft });
    say(rightToLeft ? "Manga: se avanza hacia la izquierda" : "Occidental: se avanza hacia la derecha");
  }

  /** Muestra u oculta los controles, estén donde estén. */
  function toggleControls() {
    if (!docked) return activity.toggle();
    setBare(!bare);
    if (!bare) say("Un clic en el centro devuelve los controles");
  }

  function press(zone: Zone) {
    if (loupe.active) loupe.stop();
    else if (panels.active) {
      if (zone === 0) panels.stop();
      else void panels.step((zone * forwardSide) as -1 | 1);
    } else if (zone === 0) toggleControls();
    else if (inStrip) readOn(zone);
    else turn(zone * forwardSide);
  }

  function showHit(index: number) {
    const hit = text.hits[index];
    if (!hit) return;
    text.choose(index);
    panels.stop();
    leaped.current = true;
    setPage(hit.page);
    // Con algo de sitio por encima, para que se lea lo de alrededor.
    setJump({ page: hit.page, offset: Math.max(hit.areas[0]?.y ?? 0, 0.001) });
  }
  // La primera coincidencia se enseña sola; las demás, al pedirlas.
  const firstHit = text.hits.length > 0 ? text.query : null;
  const showFirst = useEffectEvent(() => showHit(0));
  useEffect(() => {
    if (firstHit !== null) showFirst();
  }, [firstHit]);
  const marks = useMemo<Mark[]>(
    () =>
      panel === "text"
        ? text.hits.flatMap(({ page: at, areas }, index) =>
            areas.map((area) => ({ page: at, area, current: index === text.current })),
          )
        : [],
    [panel, text.hits, text.current],
  );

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

  const isClosing = useRef(false);
  async function close() {
    if (isClosing.current) return;
    isClosing.current = true;
    await save();
    // Un libro ampliado no se ve entero: cerrarlo no se entendería.
    const closes = view === "book" && zoom === 1 && bookOpens(settings.book);
    if (closes) setPanel(null);
    onClose(closes ? await ceremony.leave() : null);
    engine.closeComic(comic.id).catch(console.error);
  }

  function changeLight(light: Light) {
    if (view !== "book") return say("Las luces son de la vista Libro");
    saveSettings({ ...settings, book: { ...settings.book, light } });
  }

  const forwardSide = mode.rightToLeft && !inStrip ? -1 : 1;
  function stripPage(step: -1 | 1) {
    if (page + step < 0 || page + step > lastPage) turn(step);
    else goTo(page + step);
  }
  const actions: Record<Action, () => void> = {
    // En vertical, las flechas van al principio de cada página y las demás bajan por ella.
    right: () => (inStrip ? stripPage(1) : turn(forwardSide)),
    left: () => (inStrip ? stripPage(-1) : turn(-forwardSide)),
    next: () => (inStrip ? readOn(1) : turn(1)),
    previous: () => (inStrip ? readOn(-1) : turn(-1)),
    forward: () => readOn(1),
    backward: () => readOn(-1),
    down: () => stage.current?.scrollBy({ top: SCROLL_STEP_PX, behavior: "smooth" }),
    up: () => stage.current?.scrollBy({ top: -SCROLL_STEP_PX, behavior: "smooth" }),
    first: () => goTo(0),
    last: () => goTo(lastPage),
    zoomIn: () => freeZoom(ZOOM_STEP),
    zoomOut: () => freeZoom(1 / ZOOM_STEP),
    zoomReset: endZoom,
    loupe: loupe.toggle,
    panels: () => togglePanels(loupe.pointer.current),
    fit: () => {
      if (view === "book") say("En el libro la página siempre se ve entera");
      else if (inStrip) changeStripFit(nextOf(STRIP_FITS, stripFit));
      else changeFit(nextOf(FITS, fit));
    },
    doublePage: () => changeView(view === "double" ? "single" : "double"),
    book: () => changeView(view === "book" ? "double" : "book"),
    strip: () => changeView(inStrip ? "single" : "strip"),
    lightNeutral: () => changeLight("neutral"),
    lightDay: () => changeLight("day"),
    lightNight: () => changeLight("night"),
    lightLamp: () => changeLight("lamp"),
    lightOil: () => changeLight("oil"),
    lightCandle: () => changeLight("candle"),
    lightFire: () => changeLight("fire"),
    trim: () => changeTrim(!mode.trim),
    goTo: () => setJumping(true),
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
    if (event.ctrlKey && event.key.toLowerCase() === "f") {
      event.preventDefault();
      if (comic.searchable) setPanel("text");
      else say("Solo se puede buscar texto en los PDF");
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      if (edge !== null) setEdge(null);
      else if (loupe.active) loupe.stop();
      else if (panels.active) panels.stop();
      else if (panel) setPanel(null);
      // Quien siempre lee a pantalla completa espera volver a la biblioteca.
      else if (screenMode === "reader" && !settings.reader.fullscreen) toggleFullscreen();
      else void close();
      return;
    }
    const key = keyOf(event);
    // Espacio sobre un control con foco debe pulsar ese control.
    const onControl = event.target instanceof Element && event.target.matches("button, input, summary");
    if (!key || (onControl && key.endsWith(" ")) || isTyping(event.target)) return;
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
    if (panels.active && step) return void panels.step(step);
    actions[action]();
  });
  const onKeyUp = useEffectEvent((event: KeyboardEvent) => {
    const key = keyOf(event);
    if (key && actionFor(shortcuts, key) === "loupe") loupe.released();
  });
  // Aquí Atrás sale del cómic; nunca pasa páginas.
  useSteps({
    onStep: (step) => step < 0 && void close(),
    isTaken: (key) => actionFor(shortcuts, key) !== undefined,
  });
  const left = useEffectEvent(loupe.stop);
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
    docked && "with-place",
    docked && !bare && "with-bars",
    floating && !activity.controls && !panel && "controls-hidden",
    !activity.pointer && !panel && "pointer-hidden",
    panel && "with-panel",
    loupe.active && "with-loupe",
    panels.active && "with-panels",
    settings.reader.dim > 0 && "dimmed",
  ];

  return (
    <main
      className={classes.filter(Boolean).join(" ")}
      data-theme="glass-dark"
      data-light={view === "book" ? settings.book.light : undefined}
      data-phase={props.leaving ? "leaving" : ceremony.phase}
      style={{ "--page-light": 1 - settings.reader.dim / 100 } as CSSProperties}
      onMouseMove={(event) => {
        loupe.onPointer({ x: event.clientX, y: event.clientY });
        activity.onMouseMove(event);
      }}
      onFocus={activity.show}
      onContextMenu={(event) => {
        if (!(event.target instanceof Element) || !event.target.closest(".stage")) return;
        event.preventDefault();
        togglePanels({ x: event.clientX, y: event.clientY });
      }}
      onMouseDown={(event) => {
        // Un botón pulsado con el ratón no se queda con el teclado.
        if (event.target instanceof Element && event.target.closest("button, summary")) event.preventDefault();
      }}
    >
      {view === "book" ? (
        <BookView
          ref={stage}
          handle={book}
          startsClosed={["flying", "waiting"].includes(ceremony.phase)}
          load={load}
          spreads={spreads}
          position={position}
          sizes={sizes}
          rightToLeft={mode.rightToLeft}
          look={settings.book}
          cover={cloth}
          animated={leavesTurn(settings.book)}
          lively={motionAllowed()}
          zoom={zoom}
          onTurn={turn}
          onPress={press}
          onZoom={freeZoom}
          onUnavailable={() => setBookFails(true)}
        />
      ) : inStrip ? (
        <StripView
          ref={stage}
          load={load}
          pageCount={comic.pageCount}
          sizes={sizes}
          fit={stripFit}
          gap={settings.reader.stripGap}
          zoom={zoom}
          jump={jump}
          marks={marks}
          onSpot={onSpot}
          onTurn={turn}
          onPress={press}
          onZoom={freeZoom}
        />
      ) : (
        <Stage
          ref={stage}
          load={load}
          spread={spread}
          neighbors={neighbors}
          rightToLeft={mode.rightToLeft}
          fit={fit}
          zoom={zoom}
          effect={effect}
          enterAtEnd={enterAtEnd}
          marks={marks}
          onTurn={turn}
          onPress={press}
          onZoom={freeZoom}
        />
      )}

      {loupe.lens && <Loupe load={load} start={loupe.lens} />}

      {showBars && (
        <Bars
          shortcuts={shortcuts}
          docked={docked}
          openedId={comic.id}
          title={comic.title}
          onClose={() => void close()}
          volumes={volumes}
          onVolume={(volume) => void openVolume(volume)}
          shown={shown}
          page={reached}
          pageCount={comic.pageCount}
          onPage={goTo}
          onStep={(step) => (inStrip ? stripPage(step) : turn(step))}
          onJump={() => setJumping(true)}
          rightToLeft={mode.rightToLeft && !inStrip}
          onDirection={changeDirection}
          view={view}
          onView={changeView}
          fit={fit}
          onFit={changeFit}
          stripFit={stripFit}
          onStripFit={changeStripFit}
          light={settings.book.light}
          onLight={changeLight}
          zoom={zoom}
          onZoom={freeZoom}
          onZoomReset={endZoom}
          onLoupe={loupe.toggle}
          onPanels={() => togglePanels({ x: window.innerWidth / 2, y: window.innerHeight / 3 })}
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
          stripFit={stripFit}
          onStripFit={changeStripFit}
          stripGap={settings.reader.stripGap}
          onStripGap={(stripGap) => saveSettings({ ...settings, reader: { ...settings.reader, stripGap } })}
          onTrim={changeTrim}
          text={comic.searchable ? text : null}
          onHit={showHit}
          transition={transition}
          onTransition={setTransition}
          shortcuts={shortcuts}
          onAssign={assign}
          onRestore={restore}
        />
      )}
      {jumping && (
        <PageJump page={page} pageCount={comic.pageCount} onPage={goTo} onClose={() => setJumping(false)} />
      )}
      {panels.place && !hint && (
        <p className="reader-hint surface" role="status">
          Viñeta {panels.place}
        </p>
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
      <Notices
        stillLeaves={view === "book" && !leavesTurn(settings.book) && settings.book.turning === "system"}
        noBook={bookFails}
        // Quien ya ha pasado una página no necesita que se lo expliquen.
        gestures={inStrip ? "strip" : "pages"}
        moved={page !== comic.startPage}
        onShortcuts={() => setPanel("shortcuts")}
        guest={guest}
        onGuest={onGuest}
        timer={timer}
        onFinish={() => void close()}
        error={error ?? openError}
      />
    </main>
  );
}

interface PageSizes {
  sizes: (PageSize | null)[];
  /** Ya no van a cambiar. */
  known: boolean;
}

/** Tamaños de las páginas; solo se piden si hacen falta para colocarlas. */
function usePageSizes(openedId: number, needed: boolean): PageSizes {
  const [found, setFound] = useState<PageSizes>({ sizes: [], known: false });
  useEffect(() => {
    if (!needed) return;
    engine.pageSizes(openedId).then(
      (sizes) => setFound({ sizes, known: true }),
      (reason) => {
        // Sin tamaños también se puede leer: solo se emparejan todas las páginas.
        console.error(reason);
        setFound({ sizes: [], known: true });
      },
    );
  }, [openedId, needed]);
  return found;
}
