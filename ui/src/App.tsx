import { useCallback, useEffect, useRef, useState } from "react";
import { engine, type OpenedComic } from "./engine";
import { Library } from "./library/Library";
import { Reader } from "./reader/Reader";
import { SettingsScreen } from "./settings/SettingsScreen";

export function App() {
  const [configuring, setConfiguring] = useState(false);
  const [opened, setOpened] = useState<OpenedComic | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const busy = useRef(false);
  const [query, setQuery] = useState("");
  // Al volver del lector, la biblioteca sigue donde estaba.
  const scrollOffset = useRef(0);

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
