import { describe, expect, it } from "vitest";
import { comic } from "../../testing";
import { board, comicContents, flow, readShelf } from "../bento/content";
import { BEFORE, BETWEEN, cardsFor, MOST, spread, withCulture } from "./choose";
import { texts as en } from "./en";
import { texts as es } from "./es";
import { FIGURES, type FigureId } from "./figures";

const cards = cardsFor(0, es);
const rest = (count: number) => flow(comicContents(Array.from({ length: count }, (_, index) => comic(index + 1))));
const cultureAt = (items: ReturnType<typeof rest>) => items.flatMap(({ content }, index) => (content.kind === "culture" ? [index] : []));

describe("tarjetas de cultura", () => {
  it("van detrás de lo que colocó la persona, separadas y con un tope", () => {
    const comics = Array.from({ length: 60 }, (_, index) => comic(index + 1));
    const layout = {
      name: "Mía",
      cell: 130,
      gap: 16,
      dense: true,
      showRest: true,
      tiles: comics.slice(0, 20).map(({ id }) => ({ target: { kind: "comic" as const, value: id }, size: "medium" as const, featured: false })),
    };
    const mine = board(layout, readShelf(comics, []), comics, 8);
    const mixed = withCulture(mine, cards);
    expect(cultureAt(mixed)).toEqual([20 + BEFORE, 20 + BEFORE + BETWEEN + 1, 20 + BEFORE + (BETWEEN + 1) * 2]);
    // Los cómics siguen todos, y en el mismo orden.
    expect(mixed.filter(({ content }) => content.kind !== "culture")).toEqual(mine);
    expect(cultureAt(withCulture(rest(5000), cards))).toHaveLength(MOST);
    // Sin el resto de la biblioteca, una sola y al final.
    const only = board({ ...layout, showRest: false }, readShelf(comics, []), comics, 8);
    expect(cultureAt(withCulture(only, cards))).toEqual([20]);
  });

  it("no salen sin fichas ni en un tablero casi vacío", () => {
    const items = rest(40);
    expect(withCulture(items, [])).toBe(items);
    const few = rest(2);
    expect(withCulture(few, cards)).toBe(few);
  });

  it("cambian cada día y no se repiten hasta que han salido todas", () => {
    const ids = Object.keys(FIGURES) as FigureId[];
    const first = (day: number) => cardsFor(day, es).slice(0, 7).map(({ id }) => id);
    const seen = Array.from({ length: Math.floor(ids.length / 7) }, (_, day) => first(20_000 + day)).flat();
    expect(new Set(seen).size).toBe(seen.length);
    expect(new Set(cards.map(({ id }) => id)).size).toBe(ids.length);
  });

  it("mezclan oficios y países", () => {
    const order = spread(Object.keys(FIGURES) as FigureId[]).map((id) => FIGURES[id]);
    const sameCountry = order.slice(1).filter(({ region }, index) => region === order[index]?.region);
    expect(sameCountry).toEqual([]);
    expect(new Set(order.map(({ region }) => region)).size).toBeGreaterThan(10);
    expect(new Set(order.map(({ kind }) => kind)).size).toBe(10);
  });

  it("cuentan lo mismo en los dos idiomas, y con pocas palabras", () => {
    for (const id of Object.keys(FIGURES) as FigureId[]) {
      expect(es[id].works?.length, id).toBe(en[id].works?.length);
      for (const { text, fact } of [es[id], en[id]]) {
        expect(text.length, id).toBeLessThan(270);
        expect(fact.length, id).toBeLessThan(200);
      }
      expect(es[id].text, id).not.toBe(en[id].text);
    }
  });
});
