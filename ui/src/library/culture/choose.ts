// Qué tarjetas de cultura salen hoy y dónde se ponen. No conoce React.
import type { Item } from "../bento/content";
import { FIGURES, type Figure, type FigureId, type FigureText, type FigureTexts } from "./figures";

/** Una figura con lo que se cuenta de ella en el idioma en uso. */
export interface Card extends Figure, FigureText {
  id: FigureId;
  name: string;
  /** Color propio, en grados respecto al de acento. */
  hue: number;
}

/** Tarjetas de la persona antes de la primera de cultura, y entre una y la siguiente. */
export const BEFORE = 6;
export const BETWEEN = 13;
/** Aunque la biblioteca sea enorme, no hay más en un día. */
export const MOST = 24;
/** Con menos tarjetas que estas, el tablero parecería más una enciclopedia que una biblioteca. */
const ENOUGH = 3;
/** Cuántas avanza la lista cada día. */
const DAILY = 7;
const DAY_MS = 86_400_000;

/**
 * Orden en el que se enseñan: dos seguidas nunca son del mismo país, y sus oficios varían. Siempre
 * es el mismo; lo que cambia cada día es por dónde se empieza.
 */
export function spread(ids: readonly FigureId[]): FigureId[] {
  const left = [...ids];
  const order: FigureId[] = [];
  while (left.length > 0) {
    const recent = order.slice(-3).map((id) => FIGURES[id]);
    const previous = recent.at(-1)?.region;
    const score = (id: FigureId) => {
      const { kind, region } = FIGURES[id];
      if (region === previous) return 100;
      // Si de un país queda la mitad, hay que gastarlo ya: si no, al final irían todos juntos.
      const same = left.filter((other) => FIGURES[other].region === region).length;
      if (same * 2 >= left.length) return -100;
      return recent.reduce((sum, other, at) => sum + (at + 1) * (Number(other.region === region) + Number(other.kind === kind)), 0);
    };
    const best = left.reduce((chosen, id) => (score(id) < score(chosen) ? id : chosen));
    order.push(best);
    left.splice(left.indexOf(best), 1);
  }
  return order;
}

let order: FigureId[] | null = null;
/** Se calcula la primera vez que hace falta: al abrir Kioku retrasaría la primera imagen. */
const ordered = () => (order ??= spread(Object.keys(FIGURES) as FigureId[]));

/** Número del día, en la hora de este equipo. */
export const dayNumber = (now = new Date()) => Math.floor((now.getTime() - now.getTimezoneOffset() * 60_000) / DAY_MS);

/** Todas las fichas, empezando por las de ese día. Ninguna vuelve a ser de las primeras hasta que lo han sido todas. */
export function cardsFor(day: number, texts: FigureTexts): Card[] {
  const ids = ordered();
  const start = (((day * DAILY) % ids.length) + ids.length) % ids.length;
  return [...ids.slice(start), ...ids.slice(0, start)].map((id) => ({
    ...(FIGURES[id] as Figure),
    ...texts[id],
    name: texts[id].name ?? FIGURES[id].name,
    id,
    hue: (ids.indexOf(id) * 47) % 360,
  }));
}

/**
 * Reparte las fichas entre las tarjetas de la persona. Las que ella colocó se quedan juntas: la
 * cultura va siempre detrás.
 */
export function withCulture(items: Item[], cards: readonly Card[]): Item[] {
  if (cards.length === 0 || items.length < ENOUGH) return items;
  const chosen = items.findLastIndex(({ placed }) => placed) + 1;
  const mixed: Item[] = [];
  let used = 0;
  const add = () => {
    const card = cards[used];
    if (!card || used >= MOST) return;
    // Alternan dos tamaños: con más alto cabe más texto.
    const size = used % 2 === 0 ? "medium" : "portrait";
    mixed.push({ key: `culture-${card.id}`, content: { kind: "culture", card }, size, featured: false, placed: false, target: null });
    used += 1;
  };
  items.forEach((item, index) => {
    const rest = index - chosen;
    if (rest >= BEFORE && (rest - BEFORE) % BETWEEN === 0) add();
    mixed.push(item);
  });
  // Sin nada más detrás de lo que colocó, o con muy poco, una sola al final.
  if (used === 0) add();
  return mixed;
}
