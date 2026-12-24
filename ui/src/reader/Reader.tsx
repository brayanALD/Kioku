import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { engine, pageUrl, type OpenedComic } from "../engine";
import { createProgressSaver } from "./progress";

const CONTROLS_HIDE_MS = 2500;
const WHEEL_PAUSE_MS = 250;

interface Props {
  comic: OpenedComic;
  onClose: () => void;
}

export function Reader({ comic, onClose }: Props) {
  const lastPage = comic.pageCount - 1;
  const [page, setPage] = useState(comic.startPage);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [controlsVisible, showControls] = useAutoHide();

  const saver = useMemo(
    () =>
      createProgressSaver(
        (value) => engine.saveProgress(comic.id, value).then(() => setSaveError(null)),
        (reason) => setSaveError(String(reason)),
      ),
    [comic.id],
  );
  useEffect(() => saver.push(page), [saver, page]);

  const move = useCallback(
    (step: number) => setPage((current) => clamp(current + step, lastPage)),
    [lastPage],
  );

  const close = useCallback(async () => {
    await saver.flush();
    onClose();
    engine.closeComic(comic.id).catch(console.error);
  }, [saver, onClose, comic.id]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.ctrlKey || event.altKey || event.metaKey) return;
      const actions: Record<string, () => void> = {
        ArrowRight: () => move(1),
        ArrowLeft: () => move(-1),
        PageDown: () => move(1),
        PageUp: () => move(-1),
        Home: () => setPage(0),
        End: () => setPage(lastPage),
        Escape: () => void close(),
      };
      // Espacio sobre un botón con foco debe pulsar ese botón.
      const onButton = event.target instanceof HTMLButtonElement;
      if (event.key === " " && !onButton) actions[" "] = () => move(event.shiftKey ? -1 : 1);

      const action = actions[event.key];
      if (!action) return;
      event.preventDefault();
      action();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [move, close, lastPage]);

  const lastWheel = useRef(0);
  function onWheel(event: React.WheelEvent) {
    if (event.ctrlKey || event.deltaY === 0) return;
    // Un gesto del panel táctil genera muchos eventos: cuenta como un solo paso.
    if (event.timeStamp - lastWheel.current < WHEEL_PAUSE_MS) return;
    lastWheel.current = event.timeStamp;
    move(Math.sign(event.deltaY));
  }

  // Solo existen la página actual y sus vecinas; el resto no ocupa memoria.
  const loaded = [page, page + 1, page - 1].filter((index) => index >= 0 && index <= lastPage);

  return (
    <main
      className={controlsVisible ? "reader" : "reader controls-hidden"}
      onMouseMove={showControls}
      onFocus={showControls}
      onWheel={onWheel}
    >
      {loaded.map((index) => (
        <Page key={index} src={pageUrl(comic.id, index)} number={index + 1} visible={index === page} />
      ))}
      <button className="turn turn-back" tabIndex={-1} aria-label="Página anterior" onClick={() => move(-1)} />
      <button className="turn turn-next" tabIndex={-1} aria-label="Página siguiente" onClick={() => move(1)} />

      <header className="bar bar-top">
        <button className="button" onClick={close}>
          Volver
        </button>
        <h1 title={comic.title}>{comic.title}</h1>
      </header>
      <footer className="bar bar-bottom">
        <input
          type="range"
          aria-label="Página"
          aria-valuetext={`Página ${page + 1} de ${comic.pageCount}`}
          min={0}
          max={lastPage}
          disabled={lastPage === 0}
          value={page}
          onChange={(event) => setPage(Number(event.target.value))}
        />
        <output>
          {page + 1} / {comic.pageCount}
        </output>
      </footer>
      {saveError && (
        <p className="message reader-message" role="alert">
          No se está guardando tu progreso. {saveError}
        </p>
      )}
    </main>
  );
}

function Page({ src, number, visible }: { src: string; number: number; visible: boolean }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return visible ? (
      <p className="page-error" role="alert">
        No se pudo mostrar la página {number}. Puede estar dañada; las demás siguen disponibles.
      </p>
    ) : null;
  }
  return (
    <img
      className="page"
      src={src}
      alt={`Página ${number}`}
      hidden={!visible}
      draggable={false}
      onError={() => setFailed(true)}
    />
  );
}

/** Muestra los controles al haber actividad y los oculta tras un momento. */
function useAutoHide(): [boolean, () => void] {
  const [visible, setVisible] = useState(true);
  const timer = useRef<number>(undefined);
  const show = useCallback(() => {
    setVisible(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setVisible(false), CONTROLS_HIDE_MS);
  }, []);
  useEffect(() => {
    show();
    return () => window.clearTimeout(timer.current);
  }, [show]);
  return [visible, show];
}

function clamp(page: number, last: number): number {
  return Math.min(Math.max(page, 0), last);
}
