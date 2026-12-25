import { expect, test } from "vitest";
import { shiftInside } from "./popup";

test("un menú solo se aparta si se sale de la ventana", () => {
  expect(shiftInside(100, 300, 900)).toBe(0);
  // Por la derecha, hasta dejar su margen.
  expect(shiftInside(700, 950, 900)).toBe(-62);
  // Por la izquierda.
  expect(shiftInside(-30, 200, 900)).toBe(42);
  // Si no cabe por ningún lado, se ve desde el principio.
  expect(shiftInside(50, 1200, 900)).toBe(-38);
});
