import { expect, test } from "vitest";
import type { Word } from "../engine";
import { findIn, within } from "./text";

const line = (text: string, top: number): Word[] =>
  text.split(" ").map((word, index) => [word, 0.1 + index * 0.1, top, 0.18 + index * 0.1, top + 0.05] as const);
const words = [...line("La luz del Fáro parpadea", 0.1), ...line("tres veces y el faro calla", 0.2)];

test("encuentra una frase sin mirar acentos ni mayúsculas, con lo que la rodea", () => {
  const hits = findIn(words, "faro", 7);
  expect(hits.map(({ page, snippet }) => [page, ...snippet])).toEqual([
    [7, "La luz del", "Fáro", "parpadea tres veces y el faro calla"],
    [7, "parpadea tres veces y el", "faro", "calla"],
  ]);
  expect(findIn(words, "  ", 0)).toEqual([]);
  expect(findIn(words, "barco", 0)).toEqual([]);
});

test("una frase partida en dos renglones se marca en los dos", () => {
  const [hit] = findIn(words, "faro  parpadea tres", 0);
  expect(hit?.snippet[1]).toBe("Fáro parpadea tres");
  expect(hit?.areas.map(({ x, y }) => [x, y].map((value) => Math.round(value * 100) / 100))).toEqual([
    [0.4, 0.1],
    [0.1, 0.2],
  ]);
  expect(hit?.areas[0]?.width).toBeCloseTo(0.18);
});

test("las zonas siguen en su sitio sin los márgenes", () => {
  const drawn = { x: 0.1, y: 0.2, width: 0.8, height: 0.5 };
  const { x, y, width, height } = within({ x: 0.5, y: 0.45, width: 0.4, height: 0.05 }, drawn);
  expect([x, y, width, height].map((value) => Math.round(value * 100) / 100)).toEqual([0.5, 0.5, 0.5, 0.1]);
});
