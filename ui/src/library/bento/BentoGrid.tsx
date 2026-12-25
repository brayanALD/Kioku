import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
  type RefObject,
} from "react";
import { t } from "../../i18n";
import { motionAllowed } from "../../settings/store";
import type { Card } from "../culture/choose";
import type { Place } from "../places";
import { PickBox } from "../PickBox";
import { moveInBoard, useRoving } from "../roving";
import { press, spacePicks, type Picker } from "../selection";
import { useContentSize } from "../VirtualGrid";
import { BentoTile, shapeOf } from "./BentoTile";
import { contentName, type Item } from "./content";
import { columnsFor, pack, ROW_RATIO } from "./layout";

/** Se dibuja lo visible y un margen; el desplazamiento se mira a saltos. */
const BAND = 300;
const MARGIN = 300;
/** Ancho que cubre bien la portada normal, en píxeles de pantalla. */
const COVER_WIDTH = 440;
/** Movimiento a partir del cual es arrastrar y no elegir. */
const DRAG_START = 6;
/** Distancia mínima entre dos cambios de orden: evita vaivenes. */
const DRAG_STEP = 14;
/** Cerca del borde, el tablero se desplaza solo. */
const EDGE = 70;

export interface Organizing {
  selected: string | null;
  onSelect: (item: Item) => void;
  onMove: (item: Item, over: string) => void;
  onStep: (item: Item, step: -1 | 1) => void;
}

interface Props {
  /** Tarjetas para ese número de columnas. */
  build: (columns: number) => Item[];
  cell: number;
  gap: number;
  dense: boolean;
  /** Columnas dibujadas, para quien necesite repetir el cálculo. */
  columnsInUse: RefObject<number>;
  scrollOffset: RefObject<number>;
  restartKey?: string;
  selectedId: number | null;
  onOpen: (id: number) => void;
  onDetails: (id: number) => void;
  onPlace: (place: Place) => void;
  onCulture: (card: Card) => void;
  organizing: Organizing | null;
  picker: Picker;
}

function comicsOf({ content }: Item): number[] {
  if (content.kind === "culture") return [];
  return content.kind === "comic" ? [content.comic.id] : content.comics.map(({ id }) => id);
}

/** Arrastre en curso. Las posiciones son del puntero en la ventana. */
interface Drag {
  item: Item;
  /** Del puntero a la esquina de la tarjeta. */
  offset: { x: number; y: number };
  start: { x: number; y: number };
  pointer: { x: number; y: number };
  lastMove: { x: number; y: number };
  over: string | null;
  moving: boolean;
}

export function BentoGrid(props: Props) {
  const { build, cell, gap, dense, columnsInUse, scrollOffset, restartKey, selectedId, organizing, picker } = props;
  const scroller = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const { width, height } = useContentSize(scroller);
  const columns = columnsFor(width, cell, gap);
  columnsInUse.current = columns;

  const items = useMemo(() => (width > 0 ? build(columns) : []), [build, columns, width > 0]);
  const grid = useMemo(() => pack(items.map(({ size }) => size), columns, dense), [items, columns, dense]);
  const unit = (width + gap) / columns;
  const rowHeight = Math.round((unit - gap) * ROW_RATIO) + gap;
  const boxes = useMemo(
    () =>
      grid.slots.map((slot) => {
        const x = Math.round(slot.column * unit);
        const right = Math.round((slot.column + slot.width) * unit) - gap;
        return { x, y: slot.row * rowHeight, width: right - x, height: slot.height * rowHeight - gap };
      }),
    [grid, unit, rowHeight, gap],
  );

  // El alto solo se conoce tras medir el ancho: entonces se recupera la posición.
  const [band, setBand] = useState(() => Math.floor(scrollOffset.current / BAND));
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

  // Una tarjeta elegida que cambia de sitio sigue a la vista.
  const selectedBox = boxes[items.findIndex(({ key }) => key === organizing?.selected)];
  useEffect(() => {
    const view = scroller.current;
    if (!selectedBox || !view || drag.current) return;
    const { y, height: tall } = selectedBox;
    if (y >= view.scrollTop - 1 && y + tall <= view.scrollTop + view.clientHeight) return;
    view.scrollTo({ top: Math.max(0, y - gap * 2), behavior: motionAllowed() ? "smooth" : "auto" });
  }, [selectedBox?.y, selectedBox?.height, organizing?.selected]);

  const drag = useRef<Drag | null>(null);
  const frame = useRef(0);
  const [held, setHeld] = useState<{ key: string; x: number; y: number } | null>(null);
  // El arrastre dura más que un dibujado: aquí ve siempre los datos actuales.
  const latest = useRef({ items, boxes, organizing });
  latest.current = { items, boxes, organizing };
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  function startDrag(event: PointerEvent, item: Item, box: { x: number; y: number }) {
    if (event.button !== 0 || !item.target) return;
    const origin = list.current?.getBoundingClientRect();
    if (!origin) return;
    const pointer = { x: event.clientX, y: event.clientY };
    const offset = { x: pointer.x - origin.left - box.x, y: pointer.y - origin.top - box.y };
    drag.current = { item, offset, start: pointer, pointer, lastMove: pointer, over: null, moving: false };
  }

  function followPointer(event: PointerEvent) {
    const current = drag.current;
    if (!current) return;
    current.pointer = { x: event.clientX, y: event.clientY };
    if (current.moving || distance(current.pointer, current.start) < DRAG_START) return;
    current.moving = true;
    // Desde ahora el puntero es nuestro, aunque salga de la ventana.
    list.current?.setPointerCapture(event.pointerId);
    organizing?.onSelect(current.item);
    const step = () => {
      if (!drag.current) return;
      updateDrag(drag.current);
      frame.current = requestAnimationFrame(step);
    };
    step();
  }

  function updateDrag(current: Drag) {
    const view = scroller.current?.getBoundingClientRect();
    const { pointer, offset, item } = current;
    if (!view || !scroller.current) return;
    if (pointer.y < view.top + EDGE) scroller.current.scrollTop -= (view.top + EDGE - pointer.y) / 4;
    if (pointer.y > view.bottom - EDGE) scroller.current.scrollTop += (pointer.y - view.bottom + EDGE) / 4;

    const origin = list.current?.getBoundingClientRect();
    if (!origin) return;
    const x = pointer.x - origin.left;
    const y = pointer.y - origin.top;
    setHeld((before) => {
      const next = { key: item.key, x: x - offset.x, y: y - offset.y };
      return before?.x === next.x && before.y === next.y ? before : next;
    });

    const at = latest.current.boxes.findIndex(
      (box) => x >= box.x && x <= box.x + box.width && y >= box.y && y <= box.y + box.height,
    );
    const over = latest.current.items[at]?.key ?? null;
    if (over === current.over || over === item.key) {
      if (over === item.key) current.over = null;
      return;
    }
    if (over !== null && distance(pointer, current.lastMove) < DRAG_STEP) return;
    current.over = over;
    if (over === null) return;
    current.lastMove = pointer;
    latest.current.organizing?.onMove(item, over);
  }

  function endDrag() {
    drag.current = null;
    cancelAnimationFrame(frame.current);
    setHeld(null);
  }

  const top = band * BAND - MARGIN;
  const bottom = (band + 1) * BAND + height + MARGIN;
  const comics = useMemo(() => items.map(comicsOf), [items]);
  const roving = useRoving(list, {
    onExtend: (index) => !organizing && picker.extend(comics, index),
    rendered: boxes.flatMap((box, index) => (box.y + box.height < top || box.y > bottom ? [] : [index])),
    move: (key, index) => moveInBoard(key, index, boxes, height),
    reveal(index) {
      const [box, view] = [boxes[index], scroller.current];
      if (!box || !view) return;
      if (box.y < view.scrollTop) view.scrollTop = box.y - gap;
      else if (box.y + box.height > view.scrollTop + height) view.scrollTop = box.y + box.height - height + gap;
    },
  });
  return (
    <div
      className={picker.active ? "comics-scroll bento picking" : "comics-scroll bento"}
      ref={scroller}
      onScroll={(event) => {
        const { scrollTop } = event.currentTarget;
        setBand(Math.floor(scrollTop / BAND));
        if (restored.current) scrollOffset.current = scrollTop;
      }}
    >
      <ul
        ref={list}
        className={organizing ? "tiles organizing" : "tiles"}
        style={{ height: Math.max(0, grid.rows * rowHeight - gap) }}
        onPointerMove={followPointer}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        {...roving.handlers}
      >
        {items.map((item, index) => {
          const box = boxes[index];
          const slot = grid.slots[index];
          const lifted = held?.key === item.key ? held : null;
          if (!box || !slot || (!lifted && (box.y + box.height < top || box.y > bottom))) return null;
          const shape = shapeOf(slot);
          const { content } = item;
          const selected = organizing
            ? organizing.selected === item.key
            : content.kind === "comic" && content.comic.id === selectedId;
          return (
            <li
              key={item.key}
              data-index={index}
              className={content.kind === "culture" ? `tile tile-${shape} tile-culture` : `tile tile-${shape}`}
              data-size={item.size}
              data-featured={item.featured || undefined}
              data-selected={selected || undefined}
              data-picked={!organizing && picker.coverage(comics[index] ?? []) !== "none" ? true : undefined}
              data-lifted={lifted ? true : undefined}
              style={{
                width: box.width,
                height: box.height,
                transform: `translate(${lifted?.x ?? box.x}px, ${lifted?.y ?? box.y}px)`,
              }}
              onPointerDown={organizing ? (event) => startDrag(event, item, box) : undefined}
            >
              <button
                className="tile-open"
                title={contentName(content)}
                tabIndex={roving.tabIndex(index)}
                onContextMenu={(event) => {
                  if (organizing || content.kind !== "comic") return;
                  event.preventDefault();
                  props.onDetails(content.comic.id);
                }}
                aria-pressed={organizing ? selected : undefined}
                onClick={(event) => {
                  if (organizing) return organizing.onSelect(item);
                  // No es un cómic: tampoco se puede elegir.
                  if (content.kind === "culture") return props.onCulture(content.card);
                  press(event, picker, comics, index, () =>
                    content.kind === "comic" ? props.onOpen(content.comic.id) : props.onPlace(content.place),
                  );
                }}
                onKeyDown={(event) => {
                  if (content.kind === "culture") return;
                  if (!organizing) return spacePicks(event, picker, comics[index] ?? []);
                  const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key] as -1 | 1 | undefined;
                  if (!step) return;
                  event.preventDefault();
                  organizing.onStep(item, step);
                }}
              >
                <BentoTile
                  content={content}
                  shape={shape}
                  featured={item.featured}
                  large={shape !== "small" && shape !== "medium" && box.width * devicePixelRatio > COVER_WIDTH}
                />
              </button>
              {!organizing && content.kind !== "culture" && <PickBox name={contentName(content)} picker={picker} items={comics} index={index} />}
              {!organizing && content.kind === "comic" && (
                <button
                  className="comic-details button on-picture"
                  aria-label={t.library.detailsOf(content.comic.title)}
                  title={t.library.detailsHint}
                  tabIndex={-1}
                  onClick={() => props.onDetails(content.comic.id)}
                >
                  {t.common.details}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

const distance = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
