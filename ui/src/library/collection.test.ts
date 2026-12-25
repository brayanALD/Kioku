import { expect, test } from "vitest";
import { comic } from "../testing";
import { isUnderway, readingStatus, toContinue } from "./collection";

test("un cómic terminado sigue leído al releerlo", () => {
  const done = comic(1, "", { readOrder: 5, page: 19, finished: true });
  expect(readingStatus(done)).toBe("Leído");
  const again = { ...done, page: 3 };
  expect(readingStatus(again)).toBe("Leído · releyendo, pág. 4");
  expect(isUnderway(again)).toBe(true);
  expect(readingStatus(comic(2, "", { readOrder: 6, page: 3 }))).toBe("Página 4 de 20");
  expect(readingStatus(comic(3))).toBe("Sin leer · 20 págs.");
});

test("se propone continuar lo último a medias, no lo terminado ni lo marcado a mano", () => {
  const half = comic(1, "", { readOrder: 1, page: 3 });
  const reopened = comic(2, "", { readOrder: 9, page: 0, finished: true });
  const marked = comic(3, "", { readOrder: 0, page: 19, finished: true });
  expect(toContinue([half, reopened, marked])).toBe(half);
  expect(toContinue([reopened, marked])).toBeUndefined();
});
