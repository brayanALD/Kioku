import { useEffect, useRef, useState, type PointerEvent } from "react";
import { thumbnailUrl } from "../engine";
import { t } from "../i18n";
import { SmallImage } from "../SmallImage";

/** Pausa antes de pedir una miniatura: al pasar deprisa no hacen falta todas. */
const PREVIEW_DELAY_MS = 70;
/** Ancho del tirador, que nunca se sale de la barra. */
const THUMB_PX = 20;

interface Props {
  openedId: number;
  /** Páginas a la vista, como "12-13". */
  shown: string;
  page: number;
  pageCount: number;
  rightToLeft: boolean;
  onPage: (page: number) => void;
}

/** Barra de páginas. Enseña la miniatura de donde se señala y no cambia hasta soltar. */
export function Scrubber({ openedId, shown, page, pageCount, rightToLeft, onPage }: Props) {
  const [dragged, setDragged] = useState<number | null>(null);
  const [pointed, setPointed] = useState<{ page: number; x: number } | null>(null);
  const dragging = useRef(false);
  const last = pageCount - 1;

  function point(event: PointerEvent<HTMLInputElement>) {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - left;
    const part = Math.min(Math.max((x - THUMB_PX / 2) / (width - THUMB_PX), 0), 1);
    setPointed({ page: Math.round((rightToLeft ? 1 - part : part) * last), x: Math.min(Math.max(x, 0), width) });
  }
  function commit() {
    dragging.current = false;
    if (dragged !== null) onPage(dragged);
    setDragged(null);
  }

  return (
    <div className="scrubber">
      <input
        type="range"
        dir={rightToLeft ? "rtl" : "ltr"}
        aria-label={t.reader.bars.page}
        aria-valuetext={t.reader.pageOf(shown, pageCount)}
        min={0}
        max={last}
        disabled={last === 0}
        value={dragged ?? page}
        onChange={(event) => {
          const next = Number(event.target.value);
          // Con el teclado se cambia al momento; arrastrando, al soltar.
          if (dragging.current) setDragged(next);
          else onPage(next);
        }}
        onPointerDown={() => {
          dragging.current = true;
        }}
        onPointerMove={point}
        onPointerUp={commit}
        onPointerCancel={commit}
        onPointerLeave={() => !dragging.current && setPointed(null)}
      />
      {pointed && last > 0 && <Preview openedId={openedId} page={dragged ?? pointed.page} x={pointed.x} />}
    </div>
  );
}

function Preview({ openedId, page, x }: { openedId: number; page: number; x: number }) {
  const [settled, setSettled] = useState<number | null>(null);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(page), PREVIEW_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [page]);
  return (
    <div className="scrub-preview surface" aria-hidden="true" style={{ left: x }}>
      <span className="scrub-image">{settled !== null && <SmallImage key={settled} src={thumbnailUrl(openedId, settled)} />}</span>
      <strong>{page + 1}</strong>
    </div>
  );
}
