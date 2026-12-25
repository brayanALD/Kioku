import { Pin, Play } from "lucide-react";
import { memo } from "react";
import { coverUrl, type Comic } from "../../engine";
import { t } from "../../i18n";
import { useLanguage } from "../../i18n/language";
import { SmallImage } from "../../SmallImage";
import { isUnderway, readingStatus } from "../collection";
import { Cover } from "../Cover";
import { CultureTile } from "../culture/CultureTile";
import { groupStatus, nextIn } from "../ComicList";
import { contentName, type Content } from "./content";
import type { Slot } from "./layout";

/** Aspecto de una tarjeta según las celdas que ocupa de verdad. */
export type Shape = "small" | "medium" | "portrait" | "wide";

export function shapeOf({ width, height }: Slot): Shape {
  if (width === 1) return "small";
  if (height <= 2) return "medium";
  return width === 2 ? "portrait" : "wide";
}

interface Props {
  content: Content;
  shape: Shape;
  featured: boolean;
  /** Pide la portada de mayor tamaño: la normal se vería borrosa. */
  large: boolean;
}

/** Interior de una tarjeta. El título nunca se escribe encima de la portada. */
export const BentoTile = memo(function BentoTile({ content, shape, featured, large }: Props) {
  // Se recuerda lo dibujado: hay que decirle que el idioma ha cambiado.
  useLanguage();
  if (content.kind === "culture") return <CultureTile card={content.card} />;
  const name = contentName(content);
  const text = t.library.bento;
  /** Qué es un grupo: una serie, un autor, una colección… */
  const type = content.kind !== "group" ? "" : content.type === "collection" ? t.common.collection : t.common.fields[content.type];
  const title = (
    <strong className="tile-title">
      {featured && <Pin aria-label={text.featured} />}
      {name}
    </strong>
  );

  if (content.kind === "comic" && shape === "wide") {
    const { comic, current } = content;
    return (
      <span className="tile-hero on-picture">
        <span className="tile-blur" aria-hidden="true">
          <SmallImage src={coverUrl(comic)} />
        </span>
        <span className="tile-text">
          <span className="tile-note">{current ? t.library.sidebar.continueReading : comic.details.author || comic.details.series}</span>
          {title}
          <span className="tile-note">{readingStatus(comic)}</span>
          <span className="button primary">
            <Play />
            {isUnderway(comic) ? text.keepReading : text.read}
          </span>
        </span>
        <Cover key={comic.id} comic={comic} large={large} fitted />
      </span>
    );
  }
  if (content.kind === "group" && shape === "wide") {
    return (
      <>
        <span className="tile-text">
          {title}
          <span className="tile-note">
            {type} · {groupStatus(content.comics)}
          </span>
        </span>
        <Fan comics={content.comics} />
      </>
    );
  }

  const comic = content.kind === "comic" ? content.comic : nextIn(content.comics);
  const status = content.kind === "comic" ? readingStatus(content.comic) : groupStatus(content.comics);
  return (
    <>
      {comic && <Cover key={comic.id} comic={comic} plain={content.kind === "group"} large={large} fitted={shape !== "portrait"} />}
      {content.kind === "group" && shape === "small" && <span className="tile-count">{content.comics.length}</span>}
      <span className="tile-text">
        {title}
        {shape === "medium" && content.kind === "group" && <span className="tile-note">{type}</span>}
        <span className="tile-note">{status}</span>
      </span>
    </>
  );
});

/** Tres portadas en abanico; delante, la próxima por leer. */
function Fan({ comics }: { comics: Comic[] }) {
  const next = nextIn(comics);
  const others = comics.filter((comic) => comic !== next).slice(0, 2);
  return (
    <span className="tile-fan">
      {[...others, next].map((comic) => comic && <Cover key={comic.id} comic={comic} plain fitted />)}
    </span>
  );
}
