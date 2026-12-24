import { useCallback, useEffect, useRef, useState } from "react";
import { engine, type OpenedComic } from "./engine";
import { Reader } from "./Reader";
import { Welcome } from "./Welcome";

export function App() {
  const [comic, setComic] = useState<OpenedComic | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const busy = useRef(false);

  const open = useCallback(async (request: () => Promise<OpenedComic | null>) => {
    if (busy.current) return;
    busy.current = true;
    setOpening(true);
    setError(null);
    try {
      const opened = await request();
      if (opened) setComic(opened);
    } catch (reason) {
      setError(String(reason));
    } finally {
      busy.current = false;
      setOpening(false);
    }
  }, []);

  useEffect(() => {
    void open(engine.startupComic);
  }, [open]);

  if (comic) {
    return <Reader key={comic.id} comic={comic} onClose={() => setComic(null)} />;
  }
  return (
    <Welcome
      error={error}
      opening={opening}
      onPick={() => open(engine.pickComic)}
      onContinue={() => open(engine.continueReading)}
    />
  );
}
