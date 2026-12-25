// Selección de varios cómics. Un elemento de la lista puede ser un cómic o todo un grupo.
import type { KeyboardEvent, MouseEvent } from "react";
import { useCallback, useMemo, useState } from "react";

export interface Selection {
  ids: ReadonlySet<number>;
  /** Primer cómic del último elemento elegido: de ahí parten los tramos con Mayús. */
  anchor: number | null;
}

export const NOTHING: Selection = { ids: new Set(), anchor: null };

export type Coverage = "all" | "some" | "none";

export function coverage({ ids }: Selection, item: readonly number[]): Coverage {
  const count = item.reduce((sum, id) => sum + Number(ids.has(id)), 0);
  return count === 0 ? "none" : count === item.length ? "all" : "some";
}

/** Elige un elemento o, si ya estaba entero, lo suelta. */
export function toggle(selection: Selection, item: readonly number[]): Selection {
  const ids = new Set(selection.ids);
  const drop = coverage(selection, item) === "all";
  for (const id of item) {
    if (drop) ids.delete(id);
    else ids.add(id);
  }
  return ids.size === 0 ? NOTHING : { ids, anchor: item[0] ?? null };
}

/** Añade lo que hay entre el último elegido y `to`, ambos incluidos. */
export function extend(selection: Selection, items: readonly (readonly number[])[], to: number): Selection {
  const target = items[to];
  if (!target) return selection;
  const from = items.findIndex(([first]) => first !== undefined && first === selection.anchor);
  if (from < 0) return { ids: new Set([...selection.ids, ...target]), anchor: target[0] ?? null };
  const span = items.slice(Math.min(from, to), Math.max(from, to) + 1).flat();
  // El origen no se mueve: el tramo se puede alargar más.
  return { ids: new Set([...selection.ids, ...span]), anchor: selection.anchor };
}

/** Lo que una lista necesita para que sus elementos se puedan elegir. */
export interface Picker {
  /** Hay algo elegido: un clic normal también elige. */
  active: boolean;
  coverage: (item: readonly number[]) => Coverage;
  toggle: (item: readonly number[]) => void;
  extend: (items: readonly (readonly number[])[], to: number) => void;
}

/** Clic en un elemento: con Ctrl o Mayús elige; si no, lo abre. */
export function press(
  event: Pick<MouseEvent, "ctrlKey" | "metaKey" | "shiftKey">,
  picker: Picker,
  items: readonly (readonly number[])[],
  index: number,
  open: () => void,
) {
  const item = items[index];
  if (event.shiftKey) picker.extend(items, index);
  else if (item && (event.ctrlKey || event.metaKey || picker.active)) picker.toggle(item);
  else open();
}

/** Espacio elige sin abrir. Devuelve si la tecla era esa. */
export function spacePicks(event: KeyboardEvent, picker: Picker, item: readonly number[]) {
  if (event.key !== " ") return;
  event.preventDefault();
  if (!event.repeat) picker.toggle(item);
}

export function useSelection() {
  const [selection, setSelection] = useState<Selection>(NOTHING);
  /** Se pidió con su botón: sigue aunque no haya nada elegido. */
  const [choosing, setChoosing] = useState(false);
  const clear = useCallback(() => {
    setSelection(NOTHING);
    setChoosing(false);
  }, []);
  const add = useCallback(
    (ids: readonly number[]) =>
      setSelection((current) => ({ ids: new Set([...current.ids, ...ids]), anchor: current.anchor ?? ids[0] ?? null })),
    [],
  );
  const picker = useMemo<Picker>(
    () => ({
      active: choosing || selection.ids.size > 0,
      coverage: (item) => coverage(selection, item),
      toggle: (item) => setSelection((current) => toggle(current, item)),
      extend: (items, to) => setSelection((current) => extend(current, items, to)),
    }),
    [selection, choosing],
  );
  return { ids: selection.ids, picker, clear, add, start: () => setChoosing(true) };
}
