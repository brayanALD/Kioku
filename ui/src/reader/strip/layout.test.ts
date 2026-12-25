import { describe, expect, test } from "vitest";
import type { PageSize } from "../../engine";
import { heightOf, pageAt, pagesBetween, slicesOf, spotAt, stripLayout } from "./layout";

const sizes: (PageSize | null)[] = [[800, 1200], [800, 9000], null, [1600, 2400]];
const layout = stripLayout(4, (page) => sizes[page], 400, 10, 1);

describe("tira vertical", () => {
  test("apila las páginas al mismo ancho y supone las que faltan", () => {
    expect(layout.heights).toEqual([600, 4500, 600, 600]);
    expect(layout.tops).toEqual([0, 610, 5120, 5730]);
    expect(layout.total).toBe(6330);
    expect(stripLayout(2, () => undefined, 400, 0, 1).heights).toEqual([600, 600]);
  });

  test("sabe qué página hay a cada altura", () => {
    expect([-50, 0, 599, 605, 610, 5000, 99_999].map((y) => pageAt(layout, y))).toEqual([0, 0, 0, 0, 1, 1, 3]);
    expect(pagesBetween(layout, 500, 5200)).toEqual([0, 1, 2]);
  });

  test("el punto de lectura sobrevive a cualquier cambio de ancho o de separación", () => {
    const spot = spotAt(layout, 610 + 2250);
    expect(spot).toEqual({ page: 1, offset: 0.5 });
    const wider = stripLayout(4, (page) => sizes[page], 900, 40, 1);
    expect(heightOf(wider, spot)).toBe((wider.tops[1] ?? 0) + (wider.heights[1] ?? 0) / 2);
    expect(spotAt(wider, heightOf(wider, spot))).toEqual(spot);
  });

  test("los trozos cubren la página entera, sin huecos ni solapes", () => {
    for (const [size, scale] of [[[800, 9000], 1.25], [[1650, 2550], 1], [[800, 1290], 1.5], [[300, 40], 2]] as [PageSize, number][]) {
      const [height = 0] = stripLayout(1, () => size, 410, 0, scale).heights;
      const slices = slicesOf(size, { width: 410, height }, scale);
      expect(slices[0]?.rows[0]).toBe(0);
      expect(slices.at(-1)?.rows[1]).toBe(size[1]);
      expect(slices.reduce((sum, slice) => sum + slice.height, 0)).toBeCloseTo(height);
      slices.slice(1).forEach((slice, index) => {
        const before = slices[index]!;
        expect(slice.rows[0]).toBe(before.rows[1]);
        expect(slice.top).toBeCloseTo(before.top + before.height);
        // En puntos de la pantalla, cada borde es un número entero.
        expect(slice.top * scale).toBeCloseTo(Math.round(slice.top * scale));
      });
    }
    expect(slicesOf([800, 9000], { width: 400, height: 4500 }, 1)).toHaveLength(15);
  });
});
