import { expect, test, vi } from "vitest";
import { coverage, extend, NOTHING, press, toggle, type Picker } from "./selection";

const items = [[1], [2, 3], [4], [5]];
const ids = (selection: { ids: ReadonlySet<number> }) => [...selection.ids].sort();

test("elegir un grupo elige sus cómics, y repetirlo los suelta", () => {
  const one = toggle(NOTHING, [2, 3]);
  expect(ids(one)).toEqual([2, 3]);
  expect(coverage(one, [2, 3, 4])).toBe("some");
  expect(ids(toggle(one, [2, 3, 4]))).toEqual([2, 3, 4]);
  expect(toggle(one, [2, 3])).toBe(NOTHING);
});

test("con Mayús se elige el tramo desde el último, en los dos sentidos", () => {
  const start = toggle(NOTHING, [4]);
  const up = extend(start, items, 1);
  expect(ids(up)).toEqual([2, 3, 4]);
  expect(ids(extend(up, items, 3))).toEqual([2, 3, 4, 5]);
  // Sin nada elegido antes, o si ya no está en la lista, solo ese.
  expect(ids(extend(NOTHING, items, 2))).toEqual([4]);
  expect(ids(extend(toggle(NOTHING, [99]), items, 0))).toEqual([1, 99]);
});

test("un clic abre, salvo con Ctrl, con Mayús o si ya hay algo elegido", () => {
  const plain = { ctrlKey: false, metaKey: false, shiftKey: false };
  const picker = (active: boolean): Picker => ({ active, coverage: () => "none", toggle: vi.fn(), extend: vi.fn() });
  const open = vi.fn();
  press(plain, picker(false), items, 0, open);
  expect(open).toHaveBeenCalledOnce();
  const idle = picker(false);
  press({ ...plain, ctrlKey: true }, idle, items, 1, open);
  press({ ...plain, shiftKey: true }, idle, items, 2, open);
  expect(idle.toggle).toHaveBeenCalledWith([2, 3]);
  expect(idle.extend).toHaveBeenCalledWith(items, 2);
  const busy = picker(true);
  press(plain, busy, items, 0, open);
  expect(busy.toggle).toHaveBeenCalledWith([1]);
  expect(open).toHaveBeenCalledOnce();
});
