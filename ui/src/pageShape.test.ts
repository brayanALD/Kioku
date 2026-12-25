import { describe, expect, test } from "vitest";
import { panelAt, panelsOf, WHOLE, withoutMargins, type Sample } from "./pageShape";

type Box = [x: number, y: number, width: number, height: number];

/** Página de prueba: papel de un color con rectángulos pintados. */
function page(width: number, height: number, boxes: Box[], paper = 250, ink = 40): Sample {
  const data = new Uint8ClampedArray(width * height * 4).fill(paper);
  for (const [left, top, w, h] of boxes) {
    for (let y = top; y < top + h; y++) for (let x = left; x < left + w; x++) data.fill(ink, (y * width + x) * 4, (y * width + x) * 4 + 3);
  }
  return { data, width, height };
}
/** Viñeta vacía por dentro: solo su marco. */
const frame = ([x, y, w, h]: Box): Box[] => [[x, y, w, 2], [x, y + h - 2, w, 2], [x, y, 2, h], [x + w - 2, y, 2, h]];
const round = (value: number) => Math.round(value * 100) / 100;

describe("márgenes", () => {
  test("quita el papel vacío y deja algo de aire", () => {
    const { x, y, width, height } = withoutMargins(page(200, 300, [[20, 30, 160, 240]]));
    expect([x, y, width, height].map(round)).toEqual([0.09, 0.09, 0.82, 0.82]);
    // También con papel oscuro.
    expect(withoutMargins(page(200, 300, [[20, 30, 160, 240]], 5, 200)).width).toBeLessThan(0.85);
  });

  test("no toca una página en blanco, una que llega al borde ni un margen mínimo", () => {
    expect(withoutMargins(page(200, 300, []))).toBe(WHOLE);
    expect(withoutMargins(page(200, 300, [[0, 0, 200, 300]]))).toBe(WHOLE);
    expect(withoutMargins(page(200, 300, [[2, 2, 196, 296]]))).toBe(WHOLE);
  });

  test("el fondo de color de una portada no es un margen", () => {
    const cover = page(200, 300, [[60, 60, 80, 180]]);
    for (let at = 0; at < cover.data.length; at += 4) if (cover.data[at] === 250) cover.data.set([195, 80, 80], at);
    expect(withoutMargins(cover)).toBe(WHOLE);
  });

  test("nunca quita más de un cuarto por lado", () => {
    const { x, width } = withoutMargins(page(200, 300, [[90, 30, 20, 240]]));
    expect([x, width]).toEqual([0.25, 0.5]);
  });

  test("una mota no cuenta como dibujo", () => {
    const { y } = withoutMargins(page(400, 600, [[40, 100, 320, 440], [200, 10, 1, 1]]));
    expect(y).toBeGreaterThan(0.1);
  });
});

describe("viñetas", () => {
  // Una ancha arriba, dos en medio y una abajo, con número de página.
  const boxes: Box[] = [[20, 20, 360, 160], [20, 200, 170, 160], [210, 200, 170, 160], [20, 380, 360, 160], [190, 570, 20, 10]];
  const comic = page(400, 600, boxes);

  test("salen en orden de lectura y sin el número de página", () => {
    const corners = (rightToLeft: boolean) => panelsOf(comic, rightToLeft).map(({ x, y }) => [x * 400, y * 600].map(Math.round));
    expect(corners(false)).toEqual([[20, 20], [20, 200], [210, 200], [20, 380]]);
    expect(corners(true)).toEqual([[20, 20], [210, 200], [20, 200], [20, 380]]);
  });

  test("una viñeta clara por dentro no se parte", () => {
    const light = page(400, 600, boxes.slice(0, 4).flatMap(frame));
    expect(panelsOf(light, false)).toHaveLength(4);
  });

  test("columnas de distinta altura", () => {
    const uneven = page(400, 600, [[20, 20, 170, 560], [210, 20, 170, 270], [210, 310, 170, 270]]);
    expect(panelsOf(uneven, false).map(({ x, y }) => [Math.round(x * 400), Math.round(y * 600)])).toEqual([[20, 20], [210, 20], [210, 310]]);
  });

  test("si no se distinguen, no inventa ninguna", () => {
    expect(panelsOf(page(400, 600, [[20, 20, 360, 560]]), false)).toEqual([]);
    expect(panelsOf(page(400, 600, [[0, 0, 400, 600]]), false)).toEqual([]);
  });

  test("encuentra la de un punto, y en la calle la más cercana", () => {
    const panels = panelsOf(comic, false);
    expect([panelAt(panels, 0.1, 0.4), panelAt(panels, 0.9, 0.4), panelAt(panels, 0.49, 0.45), panelAt(panels, 0.5, 0.99)]).toEqual([1, 2, 1, 3]);
  });
});
