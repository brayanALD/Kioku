import { afterEach, describe, expect, test, vi } from "vitest";
import { glowAt, LIGHTS } from "./book/look";
import { startMode } from "./mode";
import { createEnding, STAY_MS } from "./progress";
import { extended, minutesLeft, type Timer } from "./timer";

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

describe("terminar un cómic", () => {
  afterEach(() => void vi.useRealTimers());

  test("quien llega leyendo a la última página lo ha terminado", () => {
    const ending = createEnding(() => undefined);
    expect(ending.arrive(false, true)).toBe(false);
    expect(ending.arrive(true, true)).toBe(true);
  });

  test("quien salta al final solo lo termina si se queda", () => {
    vi.useFakeTimers();
    const stayed = vi.fn();
    const ending = createEnding(stayed);
    expect(ending.arrive(true, false)).toBe(false);
    vi.advanceTimersByTime(STAY_MS - 1);
    // Era un vistazo: vuelve al principio.
    ending.arrive(false, false);
    vi.advanceTimersByTime(STAY_MS * 2);
    expect(stayed).not.toHaveBeenCalled();

    ending.arrive(true, false);
    vi.advanceTimersByTime(STAY_MS);
    expect(stayed).toHaveBeenCalledOnce();

    // Al cerrar el lector no queda nada a la espera.
    ending.arrive(true, false);
    ending.stop();
    vi.advanceTimersByTime(STAY_MS);
    expect(stayed).toHaveBeenCalledOnce();
  });
});

test("el temporizador nunca dice cero antes de tiempo", () => {
  const end = 15 * 60_000;
  expect(minutesLeft(end, 0)).toBe(15);
  expect(minutesLeft(end, end - 1)).toBe(1);
  expect(minutesLeft(end, end)).toBe(0);
  expect(minutesLeft(end, end + 99_999)).toBe(0);
});

test("pedir cinco minutos más cuenta desde lo que falte o, si ya terminó, desde ahora", () => {
  const minute = 60_000;
  const timer: Timer = { chosen: 15, minutes: 15, end: 15 * minute };
  expect(extended(timer, 10 * minute)).toEqual({ chosen: 15, minutes: 20, end: 20 * minute });
  expect(extended(timer, 40 * minute)).toEqual({ chosen: 15, minutes: 20, end: 45 * minute });
});

test.each(LIGHTS)("la luz %s se mueve poco y no cambia el brillo medio", (light) => {
  const values = Array.from({ length: 5000 }, (_, index) => glowAt(light, index * 33));
  const strengths = values.map(({ strength }) => strength);
  expect(Math.min(...strengths)).toBeGreaterThan(0.8);
  expect(Math.max(...strengths)).toBeLessThan(1.2);
  expect(strengths.reduce((sum, value) => sum + value, 0) / values.length).toBeCloseTo(1, 2);
  expect(Math.max(...values.flatMap(({ shift }) => shift.map(Math.abs)))).toBeLessThan(0.2);
});
