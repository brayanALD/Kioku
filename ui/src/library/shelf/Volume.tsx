import { Check, FileX } from "lucide-react";
import { memo, useState, type CSSProperties } from "react";
import { coverUrl, type Comic } from "../../engine";
import { t } from "../../i18n";
import { SmallImage } from "../../SmallImage";
import { isUnderway, readingStatus } from "../collection";
import { useCoverRatio } from "../Cover";
import { PickBox } from "../PickBox";
import type { Box } from "../roving";
import { press, spacePicks, type Picker } from "../selection";
import type { Piece } from "./boards";
import { css, useCloth } from "./cloth";

/** Más oscura que la tapa: con el brillo del lomo encima, el título aún contrasta 4,5. */
const CLOTH_SHADE = 0.76;
/** Sitio que necesita la portada que asoma al señalar un lomo. */
const PEEK_WIDTH = 160;

interface Props {
  piece: Piece<Comic>;
  box: Box;
  shelfWidth: number;
  tabIndex: number;
  selected: boolean;
  /** Se está arrastrando a otro sitio. */
  held: boolean;
  picker: Picker;
  items: readonly (readonly number[])[];
  onOpen: (id: number) => void;
  onDetails: (id: number) => void;
}

/**
 * Un cómic en su balda: de frente, con su portada, o de canto, con su lomo. Hay cientos a la
 * vez: solo se dibuja otra vez el que cambia, y la casilla no existe hasta que hace falta.
 */
export const Volume = memo(function Volume(props: Props) {
  const { piece, box, shelfWidth, tabIndex, selected, held, picker, items, onOpen, onDetails } = props;
  const { item: comic, as, index } = piece;
  const [pointed, setPointed] = useState(false);
  const color = useCloth(comic);
  const status = readingStatus(comic);
  const picked = picker.coverage([comic.id]) !== "none";
  const { series, volume, number } = comic.details;
  const cloth = { "--cloth": css(color, CLOTH_SHADE), "--cloth-light": css(color, 1.35) } as CSSProperties;
  return (
    <li
      className="volume"
      data-index={index}
      data-as={as}
      data-picked={picked || undefined}
      data-selected={selected || undefined}
      data-held={held || undefined}
      style={{ ...cloth, width: box.width, height: box.height, transform: `translate(${box.x}px, ${box.y}px)` }}
      onPointerEnter={() => setPointed(true)}
      onPointerLeave={() => setPointed(false)}
      onFocus={() => setPointed(true)}
      onBlur={() => setPointed(false)}
    >
      <button
        className="volume-open"
        aria-label={`${comic.title}. ${status}`}
        title={as === "cover" ? comic.title : undefined}
        tabIndex={tabIndex}
        onClick={(event) => press(event, picker, items, index, () => onOpen(comic.id))}
        onKeyDown={(event) => spacePicks(event, picker, [comic.id])}
        // También con la tecla de menú.
        onContextMenu={(event) => {
          event.preventDefault();
          onDetails(comic.id);
        }}
      >
        {as === "cover" ? (
          <Front comic={comic} box={box} />
        ) : (
          <span className="volume-spine" data-cover={comic.id} data-lost={comic.lost || undefined}>
            <span className="spine-name">{series || comic.title}</span>
            {series && <strong>{number || volume}</strong>}
          </span>
        )}
      </button>
      {(comic.lost || comic.finished) && as === "spine" && (
        <span className="spine-read" title={comic.lost ? t.library.status.lost : t.library.status.read}>
          {comic.lost ? <FileX /> : <Check />}
        </span>
      )}
      {(pointed || picker.active) && <PickBox name={comic.title} picker={picker} items={items} index={index} />}
      {as === "spine" && pointed && !held && (
        <span className="volume-peek surface" data-side={box.x + box.width + PEEK_WIDTH > shelfWidth ? "left" : "right"} aria-hidden="true">
          <span className="cover">
            <SmallImage src={coverUrl(comic)} />
          </span>
          <span>
            {comic.title}
            <small>{status}</small>
          </span>
        </span>
      )}
    </li>
  );
});

/** Portada de frente. Si es más ancha que su sitio se ve algo menor, sin recortarla. */
function Front({ comic, box }: { comic: Comic; box: Box }) {
  const [ratio, onSize] = useCoverRatio(comic.id);
  const [failedPath, setFailedPath] = useState<string | null>(null);
  const width = Math.min(box.width, box.height * (ratio ?? box.width / box.height));
  const height = ratio ? width / ratio : box.height;
  const part = isUnderway(comic) ? (comic.page + 1) / comic.pageCount : 0;
  return (
    <span className="volume-front" data-cover={comic.id} data-lost={comic.lost || undefined} data-side={comic.manga ? "left" : "right"} style={{ width, height }}>
      {failedPath === comic.path ? (
        <span className="cover-fallback">{comic.title}</span>
      ) : (
        <SmallImage src={coverUrl(comic)} onSize={onSize} onError={() => setFailedPath(comic.path)} />
      )}
      {comic.lost && (
        <span className="cover-lost" title={t.library.status.lost}>
          <FileX />
        </span>
      )}
      {part > 0 && <span className="ribbon" style={{ height: `${18 + part * 70}%` }} />}
      {comic.finished && part === 0 && (
        <span className="front-read" title={t.library.status.read}>
          <Check />
        </span>
      )}
    </span>
  );
}
