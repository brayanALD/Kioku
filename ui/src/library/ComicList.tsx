import { useVirtualizer } from "@tanstack/react-virtual";
import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import type { Comic } from "../engine";
import { readingStatus } from "./collection";
import { Cover } from "./Cover";

export type View = "grid" | "list";

const GAP = 24;
const MIN_CARD_WIDTH = 168;
const CARD_TEXT_HEIGHT = 74;
const LIST_ROW_HEIGHT = 88;

interface Props {
  comics: Comic[];
  view: View;
  selectedId: number | null;
  onOpen: (id: number) => void;
  onDetails: (id: number) => void;
  scrollOffset: RefObject<number>;
}

/** Solo crea en pantalla las filas visibles: así miles de cómics no pesan. */
export function ComicList({ comics, view, selectedId, onOpen, onDetails, scrollOffset }: Props) {
  const scroller = useRef<HTMLDivElement>(null);
  const width = useContentWidth(scroller);

  const columns = view === "list" ? 1 : Math.max(1, Math.floor((width + GAP) / (MIN_CARD_WIDTH + GAP)));
  const cardWidth = (width - GAP * (columns - 1)) / columns;
  const rowHeight = view === "list" ? LIST_ROW_HEIGHT : Math.round(cardWidth * 1.5) + CARD_TEXT_HEIGHT + GAP;

  const rows = useVirtualizer({
    count: width > 0 ? Math.ceil(comics.length / columns) : 0,
    getScrollElement: () => scroller.current,
    estimateSize: () => rowHeight,
    overscan: 2,
    initialOffset: () => scrollOffset.current,
  });
  useLayoutEffect(() => rows.measure(), [rows, rowHeight]);

  // La altura solo se conoce tras medir el ancho: entonces se recupera la posición.
  const restored = useRef(false);
  useLayoutEffect(() => {
    if (width === 0 || restored.current || !scroller.current) return;
    restored.current = true;
    scroller.current.scrollTop = scrollOffset.current;
  }, [width, scrollOffset]);

  return (
    <div
      className="comics-scroll"
      ref={scroller}
      onScroll={(event) => {
        if (restored.current) scrollOffset.current = event.currentTarget.scrollTop;
      }}
    >
      <ul className={`comics comics-${view}`} style={{ height: rows.getTotalSize() }}>
        {rows.getVirtualItems().flatMap((row) =>
          comics.slice(row.index * columns, (row.index + 1) * columns).map((comic, column) => (
            <li
              key={comic.id}
              className={comic.id === selectedId ? "comic selected" : "comic"}
              style={{
                width: cardWidth,
                height: view === "list" ? LIST_ROW_HEIGHT : rowHeight - GAP,
                transform: `translate(${column * (cardWidth + GAP)}px, ${row.start}px)`,
              }}
            >
              <button className="comic-open" title={comic.title} onClick={() => onOpen(comic.id)}>
                <Cover comic={comic} />
                <span className="comic-text">
                  <span className="comic-title">{comic.title}</span>
                  <span className="comic-status">{readingStatus(comic)}</span>
                </span>
              </button>
              <button
                className="comic-details button"
                aria-label={`Detalles de ${comic.title}`}
                onClick={() => onDetails(comic.id)}
              >
                Detalles
              </button>
            </li>
          )),
        )}
      </ul>
    </div>
  );
}

/** Ancho útil del elemento, sin sus márgenes interiores. */
function useContentWidth(element: RefObject<HTMLElement | null>): number {
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    if (!element.current) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    observer.observe(element.current);
    return () => observer.disconnect();
  }, [element]);
  return width;
}
