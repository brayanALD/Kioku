import { EyeOff, Landmark, Lightbulb, Search, Shuffle, X } from "lucide-react";
import { useReturnFocus } from "../../controls/popup";
import { t } from "../../i18n";
import type { Card } from "./choose";
import { hueOf, initialsOf, KIND_ICONS, yearsOf } from "./CultureTile";

interface Props {
  card: Card;
  /** Cómics de la biblioteca que tienen que ver con ella. */
  owned: number;
  onSeeOwned: () => void;
  onAnother: () => void;
  /** Apaga todas las tarjetas de cultura. */
  onHide: () => void;
  onClose: () => void;
}

/** Ficha completa de una figura, en el sitio de los detalles de un cómic. */
export function CulturePanel({ card, owned, onSeeOwned, onAnother, onHide, onClose }: Props) {
  useReturnFocus();
  const { common } = t;
  const text = t.library.culture;
  const Icon = KIND_ICONS[card.kind];
  return (
    <aside
      className="details surface"
      aria-label={text.title}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        onClose();
      }}
    >
      <div className="details-head">
        <span className="culture-label">
          <Landmark />
          {text.title}
        </span>
        <button className="button icon-only" aria-label={common.close} title={common.closeKey} autoFocus onClick={onClose}>
          <X />
        </button>
      </div>
      <div className="details-body" key={card.id}>
        <div className="culture-art" style={hueOf(card)} aria-hidden="true">
          <span>{initialsOf(card.name)}</span>
          <Icon />
        </div>
        <h2>{card.name}</h2>
        <p>{[text.kinds[card.kind], text.regions[card.region], yearsOf(card)].filter(Boolean).join(" · ")}</p>
        <p className="culture-story">{card.text}</p>
        {card.works && (
          <>
            <h3>{text.works}</h3>
            <ul className="culture-works">
              {card.works.map((work) => (
                <li key={work}>{work}</li>
              ))}
            </ul>
          </>
        )}
        <p className="culture-fact">
          <Lightbulb />
          <span>{card.fact}</span>
        </p>
        {owned > 0 && (
          <button className="button primary" onClick={onSeeOwned}>
            <Search />
            {text.owned(owned)}
          </button>
        )}
        <button className="button" onClick={onAnother}>
          <Shuffle />
          {text.another}
        </button>
        <button className="link culture-hide" title={text.hideHint} onClick={onHide}>
          <EyeOff />
          {text.hide}
        </button>
      </div>
    </aside>
  );
}
