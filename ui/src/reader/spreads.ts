import type { PageSize } from "../engine";

/**
 * Agrupa las páginas tal como se ven juntas: de una en una o por parejas.
 * Las páginas apaisadas ya son dobles, así que siempre van solas.
 */
export function buildSpreads(
  pageCount: number,
  { paired, firstAlone }: { paired: boolean; firstAlone: boolean },
  sizes: readonly (PageSize | null)[],
): number[][] {
  const isWide = (page: number) => {
    const size = sizes[page];
    return !!size && size[0] > size[1];
  };
  const spreads: number[][] = [];
  for (let page = 0; page < pageCount; ) {
    const next = page + 1;
    const alone =
      !paired ||
      (page === 0 && firstAlone) ||
      next === pageCount ||
      isWide(page) ||
      isWide(next);
    const spread = alone ? [page] : [page, next];
    spreads.push(spread);
    page += spread.length;
  }
  return spreads;
}
