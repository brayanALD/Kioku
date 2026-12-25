import { expect, test } from "vitest";
import { comic } from "../testing";
import { isUnderway, readingStatus } from "./collection";

test("un cómic terminado sigue leído al releerlo", () => {
  const done = comic(1, "", { readOrder: 5, page: 19, finished: true });
  expect(readingStatus(done)).toBe("Leído");
  const again = { ...done, page: 3 };
  expect(readingStatus(again)).toBe("Leído · releyendo, pág. 4");
  expect(isUnderway(again)).toBe(true);
  expect(readingStatus(comic(2, "", { readOrder: 6, page: 3 }))).toBe("Página 4 de 20");
  expect(readingStatus(comic(3))).toBe("Sin leer · 20 págs.");
});
