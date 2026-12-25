import { describe, expect, test } from "vitest";
import { panelAt, panelsOf } from "./pagePanels";
import type { Sample } from "./pageShape";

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

  test("una calle inclinada", () => {
    const slanted = page(400, 600, []);
    // La calle baja 40 puntos de izquierda a derecha.
    for (let y = 20; y < 580; y++) for (let x = 20; x < 380; x++) {
      if (Math.abs(y - 280 - x / 10) > 4) slanted.data.fill(40, (y * 400 + x) * 4, (y * 400 + x) * 4 + 3);
    }
    const [above, below, ...others] = panelsOf(slanted, false);
    expect(others).toEqual([]);
    expect((above?.y ?? 0) + (above?.height ?? 0)).toBeGreaterThan(0.5);
    expect(below?.y).toBeLessThan(0.5);
  });

  test("un globo puede cruzar la calle", () => {
    const crossed = page(400, 600, [[20, 20, 360, 270], [20, 300, 360, 280], [200, 280, 40, 30]]);
    expect(panelsOf(crossed, false)).toHaveLength(2);
    // Si lo que cruza es media página, ya no es una calle.
    expect(panelsOf(page(400, 600, [[20, 20, 360, 270], [20, 300, 360, 280], [100, 280, 200, 30]]), false)).toEqual([]);
  });

  test("calles blancas en una página sin márgenes", () => {
    expect(panelsOf(page(400, 600, [[0, 0, 400, 295], [0, 303, 400, 297]]), false)).toHaveLength(2);
  });

  test("las letras de un título no son viñetas", () => {
    const title = page(400, 600, [[40, 100, 60, 60], [120, 100, 60, 60], [200, 100, 60, 60], [280, 100, 60, 60], [150, 500, 100, 50]]);
    expect(panelsOf(title, false)).toEqual([]);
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
