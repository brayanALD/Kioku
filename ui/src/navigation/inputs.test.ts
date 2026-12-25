import { expect, test } from "vitest";
import { stepOfKey } from "./inputs";

test("solo las teclas de navegar dan un paso", () => {
  const none = { altKey: false, ctrlKey: false, metaKey: false, shiftKey: false };
  expect(stepOfKey({ ...none, key: "ArrowLeft", altKey: true })).toBe(-1);
  expect(stepOfKey({ ...none, key: "ArrowRight", altKey: true })).toBe(1);
  expect(stepOfKey({ ...none, key: "Backspace" })).toBe(-1);
  expect(stepOfKey({ ...none, key: "BrowserForward" })).toBe(1);
  // Las flechas solas pasan páginas; con otras teclas son atajos del sistema.
  expect(stepOfKey({ ...none, key: "ArrowLeft" })).toBeNull();
  expect(stepOfKey({ ...none, key: "Backspace", ctrlKey: true })).toBeNull();
  expect(stepOfKey({ ...none, key: "ArrowLeft", altKey: true, shiftKey: true })).toBeNull();
});
