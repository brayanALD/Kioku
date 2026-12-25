import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { engine, type Comic, type OpenedComic } from "./engine";
import { Library } from "./library/Library";
import { neighbours, seriesOf } from "./library/series";
import { useLibrary } from "./library/useLibrary";
import { isTyping } from "./navigation/inputs";
import { useNavigation } from "./navigation/useNavigation";
import { Reader } from "./reader/Reader";
import { actionFor, keyOf, loadShortcuts } from "./reader/shortcuts";
import { SettingsScreen } from "./settings/SettingsScreen";
import { useSettings } from "./settings/store";
import { changeScreen, toggled, whenClosed, whenOpened } from "./window/fullscreen";

const toggleApp = () => changeScreen((mode) => toggled(mode, false)).catch(console.error);

export function App() {
  const [configuring, setConfiguring] = useState(false);
  const [opened, setOpened] = useState<OpenedComic | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const busy = useRef(false);
  const library = useLibrary();
  const navigation = useNavigation();

  const report = (reason: unknown) => setError(String(reason));

  /** Abre un cómic y lo muestra. Devuelve `null` si no se pudo o no había nada que abrir. */
  const open = useCallback(async (request: () => Promise<OpenedComic | null>) => {
    if (busy.current) return null;
    busy.current = true;
    setOpening(true);
    setError(null);
    try {
      const comic = await request();
      if (comic) setOpened(comic);
      return comic;
    } catch (reason) {
      setError(String(reason));
      // El aviso se muestra en la biblioteca.
      setConfiguring(false);
      return null;
    } finally {
      busy.current = false;
      setOpening(false);
    }
  }, []);

  const read = async (id: number) => {
    if (await open(() => engine.openComic(id))) navigation.opened(id);
  };

  const openRequested = useEffectEvent(async () => {
    const comic = await open(engine.startupComic);
    if (comic?.comicId != null) navigation.opened(comic.comicId);
  });
  useEffect(() => {
    void openRequested();
    return engine.onOpenRequested(() => void openRequested());
  }, []);

  // Al abrir y al cerrar un cómic cambian su ficha y su avance.
  const { refresh } = library;
  useEffect(() => void refresh(), [refresh, opened]);

  /** Atrás o Adelante. Volver a un cómic lo abre otra vez. */
  async function step(by: -1 | 1) {
    const stop = navigation.beside(by);
    if (stop?.kind === "comic" && !(await open(() => engine.openComic(stop.id)))) return;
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
    if (await open(request)) navigation.changedComic(volume.id);
  }

  function closeReader() {
    setOpened(null);
    if (navigation.reading) navigation.move(-1);
  }

  const reading = opened !== null;
  const { reader } = useSettings();
  const enter = useEffectEvent(() =>
    changeScreen((mode) => whenOpened(mode, reader.fullscreen), reader.screen).catch(report),
  );
  useEffect(() => {
    if (!reading) return;
    enter();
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

  if (opened) {
    return (
      <Reader
        key={opened.id}
        comic={opened}
        volumes={volumes}
        series={series}
        error={error}
        onClose={closeReader}
        onVolume={(volume) => void changeVolume(volume)}
      />
    );
  }
  if (configuring) {
    return (
      <>
        <div className="backdrop" aria-hidden="true" />
        <SettingsScreen onClose={() => setConfiguring(false)} />
      </>
    );
  }
  return (
    <>
      <div className="backdrop" aria-hidden="true" />
      <Library
        data={library}
        navigation={navigation}
        openError={error}
        onDismissError={() => setError(null)}
        onOpen={(id) => void read(id)}
        onStep={(by) => void step(by)}
        onSettings={() => setConfiguring(true)}
        onFullscreen={toggleApp}
      />
      {opening && (
        <p className="opening" role="status">
          Abriendo…
        </p>
      )}
    </>
  );
}
