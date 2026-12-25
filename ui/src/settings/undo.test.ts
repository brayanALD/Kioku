import { expect, test } from "vitest";
import { difference, nothingToUndo, remember, takeBack, type Undo } from "./undo";

test("deshacer vuelve paso a paso, y mover un deslizador es un solo paso", () => {
  let undo: Undo<string> = nothingToUndo;
  undo = remember(undo, "a", "tema", 0);
  undo = remember(undo, "b", "brillo", 100);
  undo = remember(undo, "c", "brillo", 200);
  undo = remember(undo, "d", "brillo", 5000);
  const first = takeBack(undo);
  expect(first?.value).toBe("d");
  const second = takeBack(first!.undo);
  expect(second?.value).toBe("b");
  expect(takeBack(second!.undo)?.value).toBe("a");
  expect(takeBack(takeBack(second!.undo)!.undo)).toBeNull();
});

test("tras deshacer, el siguiente cambio vuelve a contar", () => {
  const undo = takeBack(remember(remember(nothingToUndo as Undo<number>, 1, "x", 0), 2, "y", 10))!.undo;
  expect(remember(undo, 3, "x", 20).steps).toEqual([1, 3]);
});

test("reconoce qué ajuste cambia, también dentro de un grupo", () => {
  const before = { theme: "dark", book: { light: "lamp", shadow: 3 }, list: [1] };
  expect(difference(before, { ...before, book: { ...before.book, shadow: 4 } })).toBe("book.shadow");
  expect(difference(before, { ...before, theme: "light", list: [2] })).toBe("theme,list");
});
