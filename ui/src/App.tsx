import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { engine, type OpenedComic } from "./engine";
import { Library } from "./library/Library";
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
  const [query, setQuery] = useState("");
  // Al volver del lector, la biblioteca sigue donde estaba.
  const scrollOffset = useRef(0);

  const report = (reason: unknown) => setError(String(reason));

  const open = useCallback(async (request: () => Promise<OpenedComic | null>) => {
    if (busy.current) return;
    busy.current = true;
    setOpening(true);
    setError(null);
    try {
      const comic = await request();
      if (comic) setOpened(comic);
    } catch (reason) {
      setError(String(reason));
      // El aviso se muestra en la biblioteca.
      setConfiguring(false);
    } finally {
      busy.current = false;
      setOpening(false);
    }
  }, []);

  useEffect(() => {
    const openRequested = () => void open(engine.startupComic);
    openRequested();
    return engine.onOpenRequested(openRequested);
  }, [open]);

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
      const typing = event.target instanceof Element && event.target.matches("input, select, textarea");
      if (!key || (typing && !/^F\d+$/.test(key)) || actionFor(loadShortcuts(), key) !== "fullscreen") return;
      event.preventDefault();
      toggleApp();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [reading]);

  if (opened) {
    return <Reader key={opened.id} comic={opened} onClose={() => setOpened(null)} />;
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
        openError={error}
        onDismissError={() => setError(null)}
        onOpen={(id) => void open(() => engine.openComic(id))}
        onSettings={() => setConfiguring(true)}
        onFullscreen={toggleApp}
        query={query}
        onQuery={setQuery}
        scrollOffset={scrollOffset}
      />
      {opening && (
        <p className="opening" role="status">
          Abriendo…
        </p>
      )}
    </>
  );
}
