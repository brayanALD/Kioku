import { describe, expect, test } from "vitest";
import { flame } from "./book/look";
import { startMode } from "./mode";
import { minutesLeft } from "./timer";

describe("modo inicial", () => {
  const preferred = { view: "book", rightToLeft: true } as const;

  test("lo elegido para un cómic manda sobre lo preferido", () => {
    const own = { rightToLeft: false, view: "double", firstAlone: false, trim: true } as const;
    expect(startMode(own, preferred)).toEqual(own);
    expect(startMode(own, preferred, true)).toEqual(own);
  });

  test("un cómic nuevo usa lo preferido, y un manga sigue siendo manga", () => {
    const fresh = { rightToLeft: null, view: null, firstAlone: true, trim: false };
    expect(startMode(fresh, preferred)).toEqual({ ...fresh, rightToLeft: true, view: "book" });
    expect(startMode(fresh, preferred, true).view).toBe("strip");
    const manga = { ...fresh, rightToLeft: true };
    expect(startMode(manga, { view: "single", rightToLeft: false })).toEqual({ ...manga, view: "single" });
    // Decidir solo el sentido, como al cambiar varios a la vez, también manda.
    expect(startMode({ ...fresh, rightToLeft: false }, preferred)).toMatchObject({ rightToLeft: false, view: "book" });
  });
});

test("el temporizador nunca dice cero antes de tiempo", () => {
  const end = 15 * 60_000;
  expect(minutesLeft(end, 0)).toBe(15);
  expect(minutesLeft(end, end - 1)).toBe(1);
  expect(minutesLeft(end, end)).toBe(0);
  expect(minutesLeft(end, end + 99_999)).toBe(0);
});

test("la llama tiembla poco y no cambia el brillo medio", () => {
  const values = Array.from({ length: 5000 }, (_, index) => flame(index * 33));
  expect(Math.min(...values)).toBeGreaterThan(0.88);
  expect(Math.max(...values)).toBeLessThan(1.12);
  expect(values.reduce((sum, value) => sum + value, 0) / values.length).toBeCloseTo(1, 2);
});
