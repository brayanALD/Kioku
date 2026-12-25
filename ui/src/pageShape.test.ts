import { describe, expect, test } from "vitest";
import { WHOLE, withoutMargins, type Sample } from "./pageShape";

type Box = [x: number, y: number, width: number, height: number];

/** Página de prueba: papel de un color con rectángulos pintados. */
function page(width: number, height: number, boxes: Box[], paper = 250, ink = 40): Sample {
  const data = new Uint8ClampedArray(width * height * 4).fill(paper);
  for (const [left, top, w, h] of boxes) {
    for (let y = top; y < top + h; y++) for (let x = left; x < left + w; x++) data.fill(ink, (y * width + x) * 4, (y * width + x) * 4 + 3);
  }
  return { data, width, height };
}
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
