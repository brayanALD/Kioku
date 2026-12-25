import { BookMarked, Brush, Building2, Drama, Feather, Glasses, Landmark, Palette, PenTool, Waves, type LucideIcon } from "lucide-react";
import type { CSSProperties } from "react";
import { t } from "../../i18n";
import type { Card } from "./choose";
import type { Kind } from "./figures";

export const KIND_ICONS: Record<Kind, LucideIcon> = {
  writer: Feather,
  artist: Brush,
  author: PenTool,
  colorist: Palette,
  inker: PenTool,
  editor: Glasses,
  character: Drama,
  work: BookMarked,
  publisher: Building2,
  movement: Waves,
};

/** «1917–1994», «n. 1957» o «1939», según de qué se trate. */
export function yearsOf({ kind, years }: Card): string {
  if (!years) return "";
  const [from, to] = years;
  if (to !== undefined) return `${from}–${to}`;
  const thing = kind === "character" || kind === "work" || kind === "publisher" || kind === "movement";
  // Un grupo de autores no nace: empieza a publicar.
  return thing || from > 1980 ? String(from) : t.library.culture.born(from);
}

/** Iniciales en grande, como el sello de una colección. Hacen de imagen, que no hay ninguna que incluir. */
export const initialsOf = (name: string) =>
  name
    .split(/[\s-]+/)
    .filter((word) => /^\p{Lu}/u.test(word))
    .slice(0, 2)
    .map((word) => word[0])
    .join("");

export const hueOf = ({ hue }: Card) => ({ "--hue": hue }) as CSSProperties;

/** Interior de una tarjeta de cultura del Bento. */
export function CultureTile({ card }: { card: Card }) {
  const text = t.library.culture;
  const Icon = KIND_ICONS[card.kind];
  return (
    <span className="culture-tile" style={hueOf(card)}>
      <span className="culture-mark" aria-hidden="true">
        {initialsOf(card.name)}
      </span>
      <span className="culture-label">
        <Landmark />
        {text.title}
      </span>
      <strong className="tile-title">{card.name}</strong>
      <span className="tile-note">
        <Icon />
        {[text.kinds[card.kind], yearsOf(card)].filter(Boolean).join(" · ")}
      </span>
      <span className="culture-text">{card.text}</span>
    </span>
  );
}
