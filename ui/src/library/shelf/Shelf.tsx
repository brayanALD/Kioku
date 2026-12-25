import { useVirtualizer } from "@tanstack/react-virtual";
import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, type CSSProperties, type RefObject } from "react";
import { t } from "../../i18n";
import { COVER_SIZE } from "../../preferences";
import { isUnderway } from "../collection";
import { lettersOf, useTyping } from "../letters";
import type { Place } from "../places";
import { moveInBoard, useRoving, type Box } from "../roving";
import type { Picker } from "../selection";
import { useReorder, type Reorder } from "../useReorder";
import type { Standing } from "../views";
import { GapMark, useContentSize } from "../VirtualGrid";
import { boardsFor } from "./boards";
import type { ShelfGroup } from "./groups";
import { Volume } from "./Volume";

/** Aire sobre los libros y grosor de la balda. */
const HEADROOM = 32;
const PLANK = 30;
/** De la pared del mueble al primer libro. */
const INSET = 20;
/** Alto de un libro corriente respecto al ancho de portada elegido. */
const TALL = 1.2;
/** Un manga suele ser más bajo que un cómic. */
const MANGA_SCALE = 0.88;

const NO_BOX: Box = { x: 0, y: 0, width: 0, height: 0 };

interface Props {
  groups: ShelfGroup[];
  standing: Standing;
  /** Ancho de portada elegido, el mismo de la cuadrícula. */
  size: number;
  onSize: (size: number) => void;
  picker: Picker;
  /** Los grupos van por nombre: se puede saltar por letra. */
  alphabetical: boolean;
  onMove: Reorder | null;
  scrollOffset: RefObject<number>;
  restartKey: string;
  selectedId: number | null;
  onOpen: (id: number) => void;
  onDetails: (id: number) => void;
  onPlace: (place: Place) => void;
}

/** La biblioteca como una estantería: lomos y portadas apoyados en baldas. */
export function Shelf(props: Props) {
  const { groups, standing, size, picker, scrollOffset, restartKey, onPlace } = props;
  const scroller = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const { width, height } = useContentSize(scroller);
  const tall = Math.round(size * TALL);
  const rowHeight = HEADROOM + tall + PLANK;
  const inner = width - 2 * INSET;

  const boards = useMemo(
    () =>
      inner <= 0
        ? []
        : boardsFor(groups, {
            width: inner,
            size: tall,
            spines: standing === "spines",
            scale: ({ manga }) => (manga ? MANGA_SCALE : 1),
            pages: ({ pageCount }) => pageCount,
            front: isUnderway,
          }),
    [groups, inner, tall, standing],
  );
  const pieces = useMemo(() => boards.flatMap((board, row) => board.pieces.map((piece) => ({ ...piece, row }))), [boards]);
  const boxes = useMemo<Box[]>(
    () => pieces.map((piece) => ({ x: piece.x + INSET, y: (piece.row + 1) * rowHeight - PLANK - piece.height, width: piece.width, height: piece.height })),
    [pieces, rowHeight],
  );
  const comics = useMemo(() => pieces.map(({ item }) => [item.id]), [pieces]);
  const names = useMemo(() => pieces.map(({ item }) => item.title), [pieces]);
  const letters = useMemo(
    () => (props.alphabetical ? lettersOf(boards.flatMap(({ labels }) => labels.map(({ name }) => name))) : []),
    [boards, props.alphabetical],
  );

  const rows = useVirtualizer({
    count: boards.length,
    getScrollElement: () => scroller.current,
    estimateSize: () => rowHeight,
    overscan: 1,
    initialOffset: () => scrollOffset.current,
  });
  useLayoutEffect(() => rows.measure(), [rows, rowHeight]);
  // El alto solo se conoce tras medir el ancho: entonces se recupera la posición.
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

  // Ctrl + rueda cambia el tamaño de los libros.
  const onWheel = useEffectEvent((event: WheelEvent) => {
    if (!event.ctrlKey) return;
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

  const visible = rows.getVirtualItems();
  const typed = useTyping(names);
  const move = (key: string, index: number) => moveInBoard(key, index, boxes, height);
  const roving = useRoving(list, {
    rendered: visible.flatMap(({ index }) => boards[index]?.pieces.map((piece) => piece.index) ?? []),
    move: (key, index) => move(key, index) ?? typed(key, index),
    reveal: (index) => rows.scrollToIndex(pieces[index]?.row ?? 0),
    onExtend: (index) => picker.extend(comics, index),
  });
  const reorder = useReorder({
    onMove: props.onMove,
    scroller,
    list,
    move,
    focus: roving.focus,
    gapAt(x, y) {
      const row = Math.min(Math.max(Math.floor(y / rowHeight), 0), boards.length - 1);
      const here = boards[row]?.pieces ?? [];
      const next = here.find((piece) => piece.x + INSET + piece.width / 2 > x);
      const last = here.at(-1);
      if (!last) return null;
      const at = next ? next.x - 3 : last.x + last.width + 3;
      return { before: next ? next.index : last.index + 1, mark: { x: at + INSET, y: row * rowHeight + HEADROOM, width: 0, height: tall } };
    },
  });

  return (
    <div className="comics-frame">
      <div
        className={picker.active ? "comics-scroll picking" : "comics-scroll"}
        ref={scroller}
        onScroll={(event) => {
          if (restored.current) scrollOffset.current = event.currentTarget.scrollTop;
        }}
      >
        <ul
          ref={list}
          className="comics shelves"
          data-movable={props.onMove ? true : undefined}
          style={{ height: rows.getTotalSize(), "--plank": `${PLANK}px`, "--headroom": `${HEADROOM}px` } as CSSProperties}
          {...roving.handlers}
          {...reorder.handlers}
          onKeyDown={(event) => reorder.onKeyDown(event) || roving.handlers.onKeyDown(event)}
        >
          {visible.map(({ index: row, start }) => {
            const board = boards[row];
            if (!board) return null;
            return [
              <li key={`balda-${row}`} className="shelf-row" style={{ height: rowHeight, transform: `translateY(${start}px)` }}>
                {board.labels.map(({ name, count, group, x, width: room }) => {
                  const place = groups[group]?.place;
                  const text = (
                    <>
                      {name} <small>{count}</small>
                    </>
                  );
                  const style = { left: x + INSET, maxWidth: room };
                  // Con el teclado se llega igual desde la barra lateral.
                  return place ? (
                    <button key={name} className="shelf-label" tabIndex={-1} title={t.library.shelf.only(name)} style={style} onClick={() => onPlace(place)}>
                      {text}
                    </button>
                  ) : (
                    <span key={name} className="shelf-label" style={style}>
                      {text}
                    </span>
                  );
                })}
              </li>,
              ...board.pieces.map((piece) => (
                <Volume
                  key={`${piece.index}-${piece.item.id}`}
                  piece={piece}
                  box={boxes[piece.index] ?? NO_BOX}
                  shelfWidth={width}
                  tabIndex={roving.tabIndex(piece.index)}
                  selected={piece.item.id === props.selectedId}
                  held={reorder.held?.index === piece.index}
                  picker={picker}
                  items={comics}
                  onOpen={props.onOpen}
                  onDetails={props.onDetails}
                />
              )),
            ];
          })}
          {reorder.held?.gap && <GapMark {...reorder.held.gap.mark} />}
        </ul>
      </div>
      {letters.length > 0 && (
        <nav className="letters" aria-label={t.common.toLetter}>
          {letters.map(({ letter, index }) => (
            <button
              key={letter}
              tabIndex={-1}
              onClick={() => {
                const label = boards.flatMap(({ labels }, row) => labels.map(() => row))[index];
                rows.scrollToOffset((label ?? 0) * rowHeight);
              }}
            >
              {letter}
            </button>
          ))}
        </nav>
      )}
    </div>
  );
}

