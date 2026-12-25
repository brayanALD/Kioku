import { useVirtualizer } from "@tanstack/react-virtual";
import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { moveInGrid, useRoving } from "./roving";

export type View = "grid" | "list";

const GAP = 24;
const MIN_CARD_WIDTH = 168;
const CARD_TEXT_HEIGHT = 74;
const LIST_ROW_HEIGHT = 88;

interface Props<T> {
  items: T[];
  itemKey: (item: T) => string | number;
  isSelected?: (item: T) => boolean;
  /** El primer botón lleva `tabIndex`; los demás no reciben el Tab. */
  render: (item: T, tabIndex: number) => ReactNode;
  view: View;
  scrollOffset: RefObject<number>;
  /** Al cambiar, la lista vuelve al principio sin crearse de nuevo. */
  restartKey?: string;
}

/** Solo crea en pantalla las filas visibles: así miles de cómics no pesan. */
export function VirtualGrid<T>(props: Props<T>) {
  const { items, itemKey, isSelected, render, view, scrollOffset, restartKey } = props;
  const scroller = useRef<HTMLDivElement>(null);
  const { width } = useContentSize(scroller);

  const columns = view === "list" ? 1 : Math.max(1, Math.floor((width + GAP) / (MIN_CARD_WIDTH + GAP)));
  const cardWidth = (width - GAP * (columns - 1)) / columns;
  const rowHeight = view === "list" ? LIST_ROW_HEIGHT : Math.round(cardWidth * 1.5) + CARD_TEXT_HEIGHT + GAP;

  const rows = useVirtualizer({
    count: width > 0 ? Math.ceil(items.length / columns) : 0,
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

  const lastRestart = useRef(restartKey);
  useLayoutEffect(() => {
    if (lastRestart.current === restartKey || !scroller.current) return;
    lastRestart.current = restartKey;
    scroller.current.scrollTop = 0;
  }, [restartKey]);

  const list = useRef<HTMLUListElement>(null);
  const visible = rows.getVirtualItems();
  const rendered = visible.flatMap((row) =>
    Array.from({ length: columns }, (_, column) => row.index * columns + column).filter((index) => index < items.length),
  );
  const roving = useRoving(list, {
    rendered,
    move: (key, index) =>
      moveInGrid(key, index, {
        count: items.length,
        columns,
        rows: Math.max(1, Math.floor((scroller.current?.clientHeight ?? 0) / rowHeight)),
      }),
    reveal: (index) => rows.scrollToIndex(Math.floor(index / columns)),
  });

  return (
    <div
      className="comics-scroll"
      ref={scroller}
      onScroll={(event) => {
        if (restored.current) scrollOffset.current = event.currentTarget.scrollTop;
      }}
    >
      <ul ref={list} className={`comics comics-${view}`} style={{ height: rows.getTotalSize() }} {...roving.handlers}>
        {visible.flatMap((row) =>
          items.slice(row.index * columns, (row.index + 1) * columns).map((item, column) => (
            <li
              key={itemKey(item)}
              data-index={row.index * columns + column}
              className={isSelected?.(item) ? "comic selected" : "comic"}
              style={{
                width: cardWidth,
                height: view === "list" ? LIST_ROW_HEIGHT : rowHeight - GAP,
                transform: `translate(${column * (cardWidth + GAP)}px, ${row.start}px)`,
              }}
            >
              {render(item, roving.tabIndex(row.index * columns + column))}
            </li>
          )),
        )}
      </ul>
    </div>
  );
}

/** Medidas útiles del elemento, sin sus márgenes interiores. */
export function useContentSize(element: RefObject<HTMLElement | null>) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    if (!element.current) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setSize({ width: Math.floor(width), height: Math.floor(height) });
    });
    observer.observe(element.current);
    return () => observer.disconnect();
  }, [element]);
  return size;
}
