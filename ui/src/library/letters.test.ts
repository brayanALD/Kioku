import { expect, test } from "vitest";
import { indexTyped, initialOf, lettersOf } from "./letters";

test("las iniciales ignoran acentos y signos", () => {
  expect(["Ámbar", "¡Hola!", "ñandú", "20th Century", "ワンピース", ""].map(initialOf)).toEqual(["A", "H", "N", "#", "#", "#"]);
});

test("cada letra lleva a su primer elemento, y en listas cortas no sale", () => {
  const names = ["1984", ...Array.from({ length: 80 }, (_, index) => `${"abcd"[Math.floor(index / 20)]} ${index}`)];
  expect(lettersOf(names)).toEqual([
    { letter: "#", index: 0 },
    { letter: "A", index: 1 },
    { letter: "B", index: 21 },
    { letter: "C", index: 41 },
    { letter: "D", index: 61 },
  ]);
  expect(lettersOf(names.slice(0, 50))).toEqual([]);
  expect(lettersOf(names.map(() => "a"))).toEqual([]);
});

test("escribir salta al que empieza así; repetir la letra pasa al siguiente", () => {
  const names = ["Akira", "Ámbar", "Berserk", "Batman"];
  expect([indexTyped(names, "b", 0), indexTyped(names, "ba", 0), indexTyped(names, "a", 0), indexTyped(names, "aa", 1)]).toEqual([2, 3, 1, 0]);
  expect(indexTyped(names, "z", 0)).toBe(-1);
});
