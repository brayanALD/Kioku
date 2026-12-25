import { expect, test } from "vitest";
import { ACTION_GROUPS, ACTION_IDS, actionFor, readShortcuts, withKey } from "./shortcuts";

test("cada acción sale en la lista de atajos, y una sola vez", () => {
  expect(ACTION_GROUPS.flatMap(([, actions]) => actions).sort()).toEqual([...ACTION_IDS].sort());
});

test("ninguna tecla inicial hace dos cosas", () => {
  const keys = Object.values(readShortcuts(null)).flat();
  expect(new Set(keys).size).toBe(keys.length);
});

test("lo guardado manda, y un dato dañado no arrastra a los demás", () => {
  const own = readShortcuts(JSON.stringify({ book: ["x"], pages: 3 }));
  expect([own.book, own.pages]).toEqual([["x"], ["p"]]);
  // Una tecla ya elegida no se la queda la acción que la usaba al principio.
  expect(actionFor(readShortcuts(JSON.stringify({ book: ["b"] })), "b")).toBe("book");
  expect(readShortcuts("{")).toEqual(readShortcuts(null));
});

test("los botones enseñan la tecla que hace lo mismo, si la hay", () => {
  const shortcuts = readShortcuts(JSON.stringify({ pages: [] }));
  expect(withKey("Siguiente", shortcuts, "nextVolume")).toBe("Siguiente (Mayús + Av Pág)");
  expect(withKey("Páginas", shortcuts, "pages")).toBe("Páginas");
});
