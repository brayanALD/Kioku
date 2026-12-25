// Reconoce los manga que no lo dicen en sus datos. No cambia nada: solo sirve para proponerlo.
// Una carpeta mezclada o un nombre engañoso no deben decidir cómo se lee un cómic.
import type { Comic } from "../engine";
import { plain } from "./places";

const MANGA = /^mangas?$/;
/** Se leen de izquierda a derecha, aunque estén guardados junto a un manga. */
const OTHERS = /^(comics?|tebeos?|bd|manhwas?|manhuas?|webtoons?)$/;
/** El hiragana y el katakana son solo del japonés; los ideogramas, también del chino. */
const JAPANESE = /[\p{Script=Hiragana}\p{Script=Katakana}]/u;

/** Lo que dice un nombre: que es manga, que no, o nada. `Cómics y mangas` no dice nada. */
function says(name: string): boolean | null {
  if (JAPANESE.test(name)) return true;
  const words = plain(name).split(/[^a-z]+/);
  const [manga, other] = [MANGA, OTHERS].map((kind) => words.some((word) => kind.test(word)));
  return manga === other ? null : !!manga;
}

/** Los cómics comparten carpeta: cada una se mira una vez. */
const folders = new Map<string, boolean>();

/** Manda la carpeta más cercana que diga algo: en `Mangas\Cómics` hay cómics. */
function inMangaFolder(path: string): boolean {
  const at = Math.max(path.lastIndexOf("\\"), path.lastIndexOf("/"));
  if (at < 0) return false;
  const folder = path.slice(0, at);
  let known = folders.get(folder);
  if (known === undefined) {
    known = says(folder.split(/[\\/]/).pop() ?? "") ?? inMangaFolder(folder);
    folders.set(folder, known);
  }
  return known;
}

/** Parece un manga y se abre de izquierda a derecha porque nadie ha dicho otra cosa. */
export function maybeManga({ directionKnown, path, details }: Comic): boolean {
  if (directionKnown) return false;
  const names = [path.split(/[\\/]/).pop() ?? "", details.series, details.title, details.genre];
  return names.some((name) => says(name) === true) || inMangaFolder(path);
}
