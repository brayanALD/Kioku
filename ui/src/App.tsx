import { useCallback, useEffect, useRef, useState } from "react";
import { engine, type OpenedComic } from "./engine";
import { Library } from "./library/Library";
import { useTheme } from "./preferences";
import { Reader } from "./reader/Reader";

export function App() {
  const [theme, setTheme] = useTheme();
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
  return (
    <>
      <Library
        theme={theme}
        onTheme={setTheme}
        openError={error}
        onDismissError={() => setError(null)}
        onOpen={(id) => void open(() => engine.openComic(id))}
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
