import { expect, test } from "vitest";
import { comic } from "../testing";
import { isUnderway, partRead, readingStatus, stateOf } from "./collection";

test("un cómic terminado sigue leído al releerlo", () => {
  const done = comic(1, "", { readOrder: 5, page: 19, finished: true });
  expect(readingStatus(done)).toBe("Leído");
  const again = { ...done, page: 3 };
  expect(readingStatus(again)).toBe("Leído · releyendo, pág. 4");
  expect(isUnderway(again)).toBe(true);
  expect(readingStatus(comic(2, "", { readOrder: 6, page: 3 }))).toBe("Página 4 de 20");
  expect(readingStatus(comic(3))).toBe("Sin leer · 20 págs.");
});

test("en la lista, el estado va sin las páginas, que tienen su columna", () => {
  const states = [
    comic(1),
    comic(2, "", { readOrder: 1, page: 4 }),
    comic(3, "", { readOrder: 2, page: 19, finished: true }),
    comic(4, "", { readOrder: 3, page: 5, finished: true }),
    comic(5, "", { readOrder: 0, finished: true }),
    comic(6, "", { readOrder: 4, page: 2, lost: true }),
  ];
  expect(states.map(stateOf)).toEqual(["Sin leer", "Página 5", "Leído", "Releyendo, pág. 6", "Leído", "Falta su archivo"]);
  // Solo hay barra de avance si hay algo a medias.
  expect(states.map(partRead)).toEqual([null, 0.2, null, 0.25, null, 0.1]);
});
