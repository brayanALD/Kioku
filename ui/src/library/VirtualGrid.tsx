import { useVirtualizer } from "@tanstack/react-virtual";
import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { t } from "../i18n";
import { COVER_SIZE } from "../preferences";
import { useTextScale } from "../settings/store";
import { lettersOf, useTyping } from "./letters";
import { PickBox } from "./PickBox";
import { moveInGrid, useRoving, type Box } from "./roving";
import { press, spacePicks, type Picker } from "./selection";
import { useReorder, type Reorder } from "./useReorder";

export type View = "grid" | "list";

const GAP = 24;
const CARD_TEXT_HEIGHT = 74;
const LIST_ROW_HEIGHT = 88;
/** Lo que ocupan sobre la primera fila los nombres de las columnas y el margen de la lista. */
const ABOVE_LIST = 56;
/** Ancho que cubre bien la portada normal, en píxeles de pantalla. */
const COVER_PIXELS = 440;

/** Lo que cada elemento necesita para dibujarse dentro de la lista. */
export interface Slot {
  tabIndex: number;
  /** La portada normal se vería borrosa. */
  large: boolean;
  onPress: (event: { ctrlKey: boolean; metaKey: boolean; shiftKey: boolean }) => void;
  onKeyDown: (event: React.KeyboardEvent) => void;
  /** Casilla para elegirlo. */
  pick: ReactNode;
}

interface Props<T> {
  items: T[];
  itemKey: (item: T) => string | number;
  itemName: (item: T) => string;
  /** Cómics que representa: uno, o todos los de un grupo. */
  itemComics: (item: T) => number[];
  onOpen: (item: T) => void;
  isSelected?: (item: T) => boolean;
  /** El primer botón lleva `tabIndex`; los demás no reciben el Tab. */
  render: (item: T, slot: Slot) => ReactNode;
  /** Nombres de las columnas de la lista. */
  headings: readonly string[];
  view: View;
  /** Ancho mínimo de una portada. */
  size: number;
  onSize: (size: number) => void;
  /** Está en orden alfabético: se puede saltar por letra. */
  alphabetical: boolean;
  picker: Picker;
  /** Se ordena a mano: arrastrando, o con Ctrl y las flechas. */
  onMove?: Reorder | null;
  scrollOffset: RefObject<number>;
  /** Al cambiar, la lista vuelve al principio sin crearse de nuevo. */
  restartKey?: string;
}

/** Solo crea en pantalla las filas visibles: así miles de cómics no pesan. */
export function VirtualGrid<T>(props: Props<T>) {
  const { items, itemKey, itemName, itemComics, onOpen, isSelected, render, view, size, picker } = props;
  const { headings, alphabetical, onMove = null, scrollOffset, restartKey } = props;
  const scroller = useRef<HTMLDivElement>(null);
  const { width } = useContentSize(scroller);
  const textHeight = CARD_TEXT_HEIGHT * useTextScale();

  const columns = view === "list" ? 1 : Math.max(1, Math.floor((width + GAP) / (size + GAP)));
  const cardWidth = (width - GAP * (columns - 1)) / columns;
  const rowHeight = view === "list" ? LIST_ROW_HEIGHT : Math.round(cardWidth * 1.5 + textHeight) + GAP;

  const rows = useVirtualizer({
    count: width > 0 ? Math.ceil(items.length / columns) : 0,
    getScrollElement: () => scroller.current,
    estimateSize: () => rowHeight,
    overscan: 2,
    // Empuja las filas hacia abajo: sin contarlo, la última quedaría cortada al llegar con el teclado.
    scrollPaddingEnd: view === "list" ? ABOVE_LIST : 0,
    initialOffset: () => scrollOffset.current,
  });
  useLayoutEffect(() => rows.measure(), [rows, rowHeight]);

  // La altura solo se conoce tras medir el ancho: entonces se recupera la posición.
  const restored = useRef(false);
  /** Forma con la que se colocó la lista, para no perder el sitio al cambiarla. */
  const shape = useRef({ columns, rowHeight });
  useLayoutEffect(() => {
    if (width === 0 || !scroller.current) return;
    const before = shape.current;
    shape.current = { columns, rowHeight };
    if (!restored.current) {
      restored.current = true;
      scroller.current.scrollTop = scrollOffset.current;
    } else if (before.columns !== columns || before.rowHeight !== rowHeight) {
      const row = scrollOffset.current / before.rowHeight;
      const first = Math.floor(row) * before.columns;
      scroller.current.scrollTop = (Math.floor(first / columns) + (row % 1)) * rowHeight;
    }
  }, [width, columns, rowHeight, scrollOffset]);

  const lastRestart = useRef(restartKey);
  useLayoutEffect(() => {
    if (lastRestart.current === restartKey || !scroller.current) return;
    lastRestart.current = restartKey;
    scroller.current.scrollTop = 0;
  }, [restartKey]);

  // Ctrl + rueda cambia el tamaño de las portadas.
  const onWheel = useEffectEvent((event: WheelEvent) => {
    if (!event.ctrlKey || view === "list") return;
    event.preventDefault();
    const next = size - Math.sign(event.deltaY) * COVER_SIZE.step;
    props.onSize(Math.min(Math.max(next, COVER_SIZE.min), COVER_SIZE.max));
  });
  useEffect(() => {
    const element = scroller.current;
    const listener = (event: WheelEvent) => onWheel(event);
    element?.addEventListener("wheel", listener, { passive: false });
    return () => element?.removeEventListener("wheel", listener);
  }, []);

  const list = useRef<HTMLUListElement>(null);
  const visible = rows.getVirtualItems();
  const rendered = visible.flatMap((row) =>
    Array.from({ length: columns }, (_, column) => row.index * columns + column).filter((index) => index < items.length),
  );
  const comics = useMemo(() => items.map(itemComics), [items]);
  const names = useMemo(() => items.map(itemName), [items]);
  const letters = useMemo(() => (alphabetical ? lettersOf(names) : []), [alphabetical, names]);

  const typed = useTyping(names);
  const move = (key: string, index: number) =>
    moveInGrid(key, index, {
      count: items.length,
      columns,
      rows: Math.max(1, Math.floor((scroller.current?.clientHeight ?? 0) / rowHeight)),
    });
  const roving = useRoving(list, {
    rendered,
    move: (key, index) => move(key, index) ?? typed(key, index),
    reveal: (index) => rows.scrollToIndex(Math.floor(index / columns)),
    onExtend: (index) => picker.extend(comics, index),
  });

  const step = cardWidth + GAP;
  const reorder = useReorder({
    onMove,
    scroller,
    list,
    move,
    focus: roving.focus,
    gapAt(x, y) {
      if (view === "list") {
        const before = Math.min(Math.max(Math.round(y / rowHeight), 0), items.length);
        return { before, mark: { x: 0, y: before * rowHeight, width, height: 0 } };
      }
      const row = Math.min(Math.max(Math.floor(y / rowHeight), 0), Math.floor((items.length - 1) / columns));
      const column = Math.min(Math.max(Math.round(x / step), 0), columns);
      const before = Math.min(row * columns + column, items.length);
      return { before, mark: { x: (before - row * columns) * step - GAP / 2, y: row * rowHeight, width: 0, height: rowHeight - GAP } };
    },
  });

  /** Lleva una letra al principio de la zona visible. */
  function jump(index: number) {
    rows.scrollToOffset(Math.floor(index / columns) * rowHeight);
  }

  return (
    <div className="comics-frame">
      <div
        className={picker.active ? "comics-scroll picking" : "comics-scroll"}
        ref={scroller}
        onScroll={(event) => {
          if (restored.current) scrollOffset.current = event.currentTarget.scrollTop;
        }}
      >
        {view === "list" && (
          // Cada fila ya dice sus datos con palabras: esto es solo para la vista.
          <div className="list-headings" aria-hidden="true">
            {headings.map((name) => (
              <span key={name}>{name}</span>
            ))}
          </div>
        )}
        <ul
          ref={list}
          className={`comics comics-${view}`}
          data-movable={onMove ? true : undefined}
          style={{ height: rows.getTotalSize() }}
          {...roving.handlers}
          {...reorder.handlers}
          onKeyDown={(event) => reorder.onKeyDown(event) || roving.handlers.onKeyDown(event)}
        >
          {reorder.held?.gap && <GapMark {...reorder.held.gap.mark} />}
          {visible.flatMap((row) =>
            items.slice(row.index * columns, (row.index + 1) * columns).map((item, column) => {
              const index = row.index * columns + column;
              const picked = picker.coverage(comics[index] ?? []);
              return (
                <li
                  key={itemKey(item)}
                  data-index={index}
                  data-picked={picked === "none" ? undefined : picked}
                  data-held={reorder.held?.index === index || undefined}
                  className={isSelected?.(item) ? "comic selected" : "comic"}
                  style={{
                    width: cardWidth,
                    height: view === "list" ? LIST_ROW_HEIGHT : rowHeight - GAP,
                    transform: `translate(${column * (cardWidth + GAP)}px, ${row.start}px)`,
                  }}
                >
                  {render(item, {
                    tabIndex: roving.tabIndex(index),
                    large: view === "grid" && cardWidth * window.devicePixelRatio > COVER_PIXELS,
                    onPress: (event) => press(event, picker, comics, index, () => onOpen(item)),
                    onKeyDown: (event) => spacePicks(event, picker, comics[index] ?? []),
                    pick: <PickBox name={itemName(item)} picker={picker} items={comics} index={index} />,
                  })}
                </li>
              );
            }),
          )}
        </ul>
      </div>
      {letters.length > 0 && (
        <nav className="letters" aria-label={t.common.toLetter}>
          {letters.map(({ letter, index }) => (
            <button key={letter} tabIndex={-1} onClick={() => jump(index)}>
              {letter}
            </button>
          ))}
        </nav>
      )}
    </div>
  );
}

/** Sitio en el que quedará lo que se arrastra. */
export const GapMark = ({ x, y, width, height }: Box) => (
  <li className="gap-mark" aria-hidden="true" style={{ transform: `translate(${x}px, ${y}px)`, width, height }} />
);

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
