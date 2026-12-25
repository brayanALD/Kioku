// Búsqueda en todos los datos de un cómic. No conoce React.
import type { Collection, Comic } from "../engine";
import { t } from "../i18n";
import { facetsOf, formatOf, NO_FILTERS, type Criterion, type Facet, type Membership } from "./filters";
import { plain } from "./places";

/** Un cómic preparado para buscar en él. */
interface Entry {
  /** De qué se preparó: mientras sean los mismos objetos, no hay nada que comprobar. */
  comic: Comic;
  collections: readonly Collection[];
  source: string;
  text: string;
  words: string[];
}

/** Normalizar es lo que más tarda: solo se repite si los datos cambian. */
const entries = new Map<number, Entry>();

const NONE: readonly Collection[] = [];

function entryOf(comic: Comic, collections: readonly Collection[] = NONE): Entry {
  const known = entries.get(comic.id);
  if (known?.comic === comic && known.collections === collections) return known;
  const fileName = comic.path.split(/[\\/]/).pop() ?? "";
  const names = collections.map(({ name }) => name);
  const kind = comic.manga ? "manga" : "";
  const source = [comic.title, ...Object.values(comic.details), fileName, formatOf(comic), kind, ...names].join(" ");
  const text = known?.source === source ? known.text : plain(source);
  const words = known?.source === source ? known.words : text.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const entry = { comic, collections, source, text, words };
  entries.set(comic.id, entry);
  return entry;
}

const NUMBER = /^#?\d+$/;

/** Palabras de una búsqueda, sin comillas ni signos sueltos. */
const termsOf = (query: string) =>
  plain(query)
    .split(/\s+/)
    .map((term) => (NUMBER.test(term) ? term.replace("#", "") : term))
    .filter((term) => /[\p{L}\p{N}]/u.test(term));

/**
 * Un texto vale si aparece en cualquier parte. Un número, solo si es un número entero: el 5
 * no es el 15. Mientras se escribe el último, vale también como principio de otro.
 */
function contains(entry: Entry, term: string, unfinished: boolean): boolean {
  if (!NUMBER.test(term)) return entry.text.includes(term);
  const same = (word: string) => word.replace(/^0+(?=\d)/, "") === term.replace(/^0+(?=\d)/, "");
  return entry.words.some((word) => same(word) || (unfinished && /^\d/.test(word) && word.startsWith(term)));
}

function find(comics: readonly Comic[], terms: string[], unfinished: boolean, membership: Membership): Comic[] {
  const matches = (exact: boolean) =>
    comics.filter((comic) => {
      const entry = entryOf(comic, membership.get(comic.id));
      return terms.every((term, index) => contains(entry, term, !exact && index === terms.length - 1));
    });
  const exact = matches(true);
  // Con "faro 1" se espera el número 1; si no existe, los que empiezan por 1.
  return exact.length > 0 || !unfinished ? exact : matches(false);
}

export interface Found {
  comics: Comic[];
  /** Lo que se buscó en realidad, si lo escrito no aparecía. */
  corrected: string | null;
}

/** Cómics que contienen todas las palabras. Si no hay ninguno, prueba a corregir erratas. */
export function search(comics: readonly Comic[], query: string, membership: Membership): Found {
  const terms = termsOf(query);
  if (terms.length === 0) return { comics: [...comics], corrected: null };
  const unfinished = !/\s$/.test(query);
  const found = find(comics, terms, unfinished, membership);
  if (found.length > 0) return { comics: found, corrected: null };

  const known = new Set(comics.flatMap((comic) => entryOf(comic, membership.get(comic.id)).words));
  const corrected = terms.map((term) => closest(term, known));
  if (corrected.join() === terms.join()) return { comics: [], corrected: null };
  const others = find(comics, corrected, false, membership);
  return { comics: others, corrected: others.length > 0 ? corrected.join(" ") : null };
}

/** Erratas que se perdonan: en una palabra corta, una sola ya la convierte en otra. */
const forgiven = (length: number) => (length < 4 ? 0 : length < 7 ? 1 : 2);

/** La palabra conocida más parecida, o la misma si ya se conoce o ninguna se parece. */
function closest(term: string, known: ReadonlySet<string>): string {
  if (NUMBER.test(term)) return term;
  let best = term;
  let least = forgiven(term.length) + 1;
  for (const word of known) {
    if (word.includes(term)) return term;
    if (Math.abs(word.length - term.length) >= least) continue;
    const distance = mistakes(term, word, least);
    if (distance < least) [best, least] = [word, distance];
  }
  return best;
}

/** Letras cambiadas, de más, de menos o intercambiadas entre dos palabras, hasta `limit`. */
export function mistakes(a: string, b: string, limit = Infinity): number {
  let [older, before]: [number[], number[]] = [[], Array.from({ length: b.length + 1 }, (_, index) => index)];
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      const change = a[i - 1] === b[j - 1] ? 0 : 1;
      let cost = Math.min((before[j] ?? 0) + 1, (row[j - 1] ?? 0) + 1, (before[j - 1] ?? 0) + change);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) cost = Math.min(cost, (older[j - 2] ?? 0) + 1);
      row.push(cost);
    }
    if (Math.min(...row) >= limit) return limit;
    [older, before] = [before, row];
  }
  return before[b.length] ?? 0;
}

export interface Suggestion extends Facet {
  criterion: Criterion;
  label: string;
}

const SUGGESTED: readonly Criterion[] = ["series", "author", "collection", "publisher", "genre", "format"];
const MAX_SUGGESTIONS = 4;

interface Named {
  comics: readonly Comic[];
  membership: Membership;
  facets: { criterion: Criterion; facet: Facet; text: string }[];
}
let named: Named | null = null;

/** Todo lo que se puede sugerir. No depende de lo escrito: se cuenta una vez por biblioteca. */
function suggestible(comics: readonly Comic[], membership: Membership): Named["facets"] {
  if (named?.comics !== comics || named.membership !== membership) {
    const facets = SUGGESTED.flatMap((criterion) =>
      facetsOf(comics, NO_FILTERS, criterion, membership).map((facet) => ({ criterion, facet, text: plain(facet.name) })),
    );
    named = { comics, membership, facets };
  }
  return named.facets;
}

/** Filtros cuyo nombre se parece a lo escrito, como el autor "Lucía Ferrer" para "ferrer". */
export function suggest(comics: readonly Comic[], query: string, membership: Membership): Suggestion[] {
  const terms = termsOf(query).filter((term) => !NUMBER.test(term));
  if (terms.join("").length < 2) return [];
  return suggestible(comics, membership)
    .filter(({ text }) => terms.every((term) => text.includes(term)))
    .map(({ criterion, facet }) => ({ ...facet, criterion, label: `${t.library.filters.criteria[criterion]}: ${facet.name}` }))
    .sort((a, b) => b.count - a.count)
    .slice(0, MAX_SUGGESTIONS);
}
