import { expect, test, vi } from "vitest";
import type { ImportSummary, Review } from "../engine";

vi.mock("../engine", () => ({ engine: {} }));
const { describe: describeSummary, notesOf } = await import("./ImportStatus");

const nothing: ImportSummary = { added: 0, known: 0, moved: 0, cancelled: false, failed: [], review: null };
const calm: Review = { lost: 0, newlyLost: 0, offline: [], goneFolders: [] };

test("cuenta lo que ha pasado al importar y al revisar", () => {
  expect(describeSummary({ ...nothing, added: 1, moved: 2, known: 3 })).toBe(
    "1 cómic añadido · 2 cómics encontrados en otro sitio · 3 ya estaban",
  );
  expect(describeSummary(nothing)).toBe("No se encontraron cómics en esa carpeta.");
  expect(describeSummary({ ...nothing, review: calm })).toBe("No hay cómics nuevos.");
  expect(describeSummary({ ...nothing, cancelled: true, added: 2, review: calm })).toBe(
    "Revisión detenida · 2 cómics añadidos",
  );
});

test("una unidad desconectada no es lo mismo que un archivo que falta", () => {
  expect(notesOf(calm)).toEqual([]);
  expect(notesOf({ ...calm, lost: 1 })).toEqual(["1 cómic no está en su sitio. No se ha quitado nada."]);
  expect(
    notesOf({ ...calm, offline: [{ place: "E:", comics: 1 }, { place: "\\\\nas\\manga", comics: 9 }], goneFolders: ["C:\\Cómics"] }),
  ).toEqual([
    "E: no está conectada: 1 cómic se queda como estaba.",
    "\\\\nas\\manga no está conectada: 9 cómics se quedan como estaban.",
    "Ya no existe la carpeta C:\\Cómics.",
  ]);
});
