import { expect, test, vi } from "vitest";
import { beforeClosing, finishTasks } from "./closing";

test("al cerrar se guarda todo, aunque algo falle", async () => {
  const saved = vi.fn();
  const stop = beforeClosing(async () => {
    await Promise.resolve();
    saved("lectura");
  });
  const others = [
    beforeClosing(() => {
      throw new Error("no se pudo");
    }),
    beforeClosing(() => saved("colores")),
  ];
  await finishTasks();
  expect(saved.mock.calls.flat().sort()).toEqual(["colores", "lectura"]);
  stop();
  for (const other of others) other();
  saved.mockClear();
  await finishTasks();
  expect(saved).not.toHaveBeenCalled();
});

test("algo atascado no impide cerrar", async () => {
  const stop = beforeClosing(() => new Promise(() => undefined));
  const begun = performance.now();
  await finishTasks(40);
  expect(performance.now() - begun).toBeLessThan(1000);
  stop();
});
