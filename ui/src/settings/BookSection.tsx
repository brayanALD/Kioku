import { ChevronLeft, ChevronRight } from "lucide-react";
import { useRef, useState } from "react";
import { t } from "../i18n";
import { BookControls } from "../reader/book/BookControls";
import { BookView } from "../reader/book/BookView";
import type { BookLook } from "../reader/book/look";
import { leavesTurn, motionAllowed } from "./store";
import { loadSample, SAMPLE_PAGES } from "./samplePages";

const SPREADS = Array.from({ length: SAMPLE_PAGES / 2 }, (_, index) => [index * 2, index * 2 + 1]);
const SIZES = Array.from({ length: SAMPLE_PAGES }, () => [800, 1200] as [number, number]);

/** Tela granate, a juego con las páginas de muestra. */
const COVER = [0.42, 0.14, 0.16] as const;

interface Props {
  look: BookLook;
  onChange: (look: BookLook) => void;
}

/** Luz y papel del modo libro, con un libro de muestra que se puede hojear. */
export function BookSection({ look, onChange }: Props) {
  const view = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState(1);
  const [available, setAvailable] = useState(true);
  const animated = leavesTurn(look);
  const turn = (step: number) => setPosition((current) => Math.min(Math.max(current + step, 0), SPREADS.length - 1));

  const text = t.settings.book;
  return (
    <section className="surface settings-card" aria-label={t.settings.sections.book}>
      <div>
        <h2>{t.settings.sections.book}</h2>
        <p>{text.hint}</p>
      </div>
      <div className="book-section">
        <div className="book-preview">
          {available ? (
            <BookView
              ref={view}
              load={loadSample}
              spreads={SPREADS}
              position={position}
              sizes={SIZES}
              rightToLeft={false}
              look={look}
              cover={COVER}
              animated={animated}
              lively={motionAllowed()}
              zoom={1}
              onTurn={turn}
              onPress={(zone) => zone !== 0 && turn(zone)}
              onZoom={() => undefined}
              onUnavailable={() => setAvailable(false)}
            />
          ) : (
            <p>{text.unavailable}</p>
          )}
          <button
            className="button icon-only round on-picture"
            aria-label={text.previousLeaf}
            title={text.previousLeaf}
            disabled={position === 0}
            onClick={() => turn(-1)}
          >
            <ChevronLeft />
          </button>
          <button
            className="button icon-only round on-picture"
            aria-label={text.nextLeaf}
            title={text.nextLeaf}
            disabled={position === SPREADS.length - 1}
            onClick={() => turn(1)}
          >
            <ChevronRight />
          </button>
        </div>
        <BookControls look={look} onChange={onChange} />
      </div>
    </section>
  );
}
