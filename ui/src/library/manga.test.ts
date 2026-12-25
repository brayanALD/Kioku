import { expect, test } from "vitest";
import { comic } from "../testing";
import { maybeManga } from "./manga";

const at = (path: string) => maybeManga(comic(1, "", { path }));

test("propone como manga lo que dice serlo", () => {
  for (const path of [
    "C:\\Comics_and_Mangas\\Mangas\\Gantz\\Gantz 01.cbz",
    "D:\\Cómics\\Manga\\Naruto 01.cbz",
    "/media/usb/Mis mangas/01.cbz",
    "C:\\Descargas\\Naruto (Manga) 01.cbz",
    "C:\\Descargas\\進撃の巨人\\01.cbz",
  ]) {
    expect(at(path), path).toBe(true);
  }
  expect(maybeManga(comic(1, "", { details: { genre: "Manga, Acción" } }))).toBe(true);
  expect(maybeManga(comic(1, "ドラゴンボール"))).toBe(true);
});

test("ante la duda, no propone nada", () => {
  for (const path of [
    // La carpeta general habla de las dos cosas.
    "C:\\Comics_and_Mangas\\Hellboy 01.cbz",
    "C:\\Comics_and_Mangas\\Cómics\\DC\\Batman 01.cbz",
    // Manda la carpeta más cercana.
    "D:\\Mangas\\Cómics\\Hellboy 01.cbz",
    "D:\\Mangas\\Manhwa\\Solo Leveling 01.cbz",
    // Otra palabra que la contiene, y ideogramas que pueden ser chinos.
    "D:\\Mangasverdes\\01.cbz",
    "D:\\三國\\01.cbz",
  ]) {
    expect(at(path), path).toBe(false);
  }
  // Alguien ya lo decidió, o lo dice su archivo.
  expect(maybeManga(comic(1, "", { path: "D:\\Mangas\\01.cbz", directionKnown: true }))).toBe(false);
});
