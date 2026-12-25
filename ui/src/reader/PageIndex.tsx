import { useVirtualizer } from "@tanstack/react-virtual";
import { useEffect, useRef, useState } from "react";
import { thumbnailUrl } from "../engine";
import { moveInGrid, useRoving } from "../library/roving";
import { SmallImage } from "../SmallImage";
import { Choice } from "../controls/Choice";

const COLUMNS = 2;
const ROW_HEIGHT = 252;

interface Props {
  openedId: number;
  pageCount: number;
  visiblePages: number[];
  bookmarks: number[];
  onPage: (page: number) => void;
}

/** Miniaturas de las páginas o solo de las marcadas. */
export function PageIndex({ openedId, pageCount, visiblePages, bookmarks, onPage }: Props) {
  const [onlyMarked, setOnlyMarked] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const count = onlyMarked ? bookmarks.length : pageCount;
  const pageAt = (position: number) => (onlyMarked ? bookmarks[position] : position);

  const rows = useVirtualizer({
    count: Math.ceil(count / COLUMNS),
    getScrollElement: () => scroller.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 1,
  });

  const list = useRef<HTMLUListElement>(null);
  const visible = rows.getVirtualItems();
  const roving = useRoving(list, {
    rendered: visible.flatMap((row) =>
      Array.from({ length: COLUMNS }, (_, column) => row.index * COLUMNS + column).filter((index) => index < count),
    ),
    move: (key, index) => moveInGrid(key, index, { count, columns: COLUMNS, rows: 2 }),
    reveal: (index) => rows.scrollToIndex(Math.floor(index / COLUMNS)),
  });

  // Al abrir y al pasar página, la actual queda a la vista.
  const current = visiblePages[0] ?? 0;
  useEffect(() => {
    if (!onlyMarked) rows.scrollToIndex(Math.floor(current / COLUMNS), { align: "center" });
  }, [rows, current, onlyMarked]);

  return (
    <>
      <Choice
        label="Páginas mostradas"
        value={onlyMarked ? "marked" : "all"}
        options={[
          ["all", `Todas (${pageCount})`],
          ["marked", `Marcadas (${bookmarks.length})`],
        ]}
        onChange={(value) => setOnlyMarked(value === "marked")}
      />
      {count === 0 && <p className="panel-empty">Marca una página con el botón «Marcar» para encontrarla aquí.</p>}
      <div ref={scroller} className="panel-body">
        <ul ref={list} className="thumbnails" style={{ height: rows.getTotalSize() }} {...roving.handlers}>
          {visible.flatMap((row) =>
            Array.from({ length: COLUMNS }, (_, column) => {
              const position = row.index * COLUMNS + column;
              const page = position < count ? pageAt(position) : undefined;
              if (page === undefined) return null;
              const marked = bookmarks.includes(page);
              return (
                <li
                  key={page}
                  data-index={position}
                  style={{
                    width: `${100 / COLUMNS}%`,
                    height: row.size,
                    transform: `translate(${column * 100}%, ${row.start}px)`,
                  }}
                >
                  <button
                    className="thumbnail"
                    tabIndex={roving.tabIndex(position)}
                    aria-label={`Ir a la página ${page + 1}${marked ? ", marcada" : ""}`}
                    aria-current={visiblePages.includes(page) || undefined}
                    onClick={() => onPage(page)}
                  >
                    <SmallImage src={thumbnailUrl(openedId, page)} />
                    <span className={marked ? "marked" : undefined}>{page + 1}</span>
                  </button>
                </li>
              );
            }),
          )}
        </ul>
      </div>
    </>
  );
}
