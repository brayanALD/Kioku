import { ChevronLeft, ChevronRight } from "lucide-react";
import { useRef, useState } from "react";
import { turnEffect, usePageTransition } from "../preferences";
import { BookControls } from "../reader/book/BookControls";
import { BookView } from "../reader/book/BookView";
import type { BookLook } from "../reader/book/look";
import { motionAllowed } from "./store";
import { loadSample, SAMPLE_PAGES } from "./samplePages";

const SPREADS = Array.from({ length: SAMPLE_PAGES / 2 }, (_, index) => [index * 2, index * 2 + 1]);
const SIZES = Array.from({ length: SAMPLE_PAGES }, () => [800, 1200] as [number, number]);

interface Props {
  look: BookLook;
  onChange: (look: BookLook) => void;
}

/** Luz y papel del modo libro, con un libro de muestra que se puede hojear. */
export function BookSection({ look, onChange }: Props) {
  const view = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState(1);
  const [available, setAvailable] = useState(true);
  const [transition] = usePageTransition();
  const animated = turnEffect(transition) !== null;
  const turn = (step: number) => setPosition((current) => Math.min(Math.max(current + step, 0), SPREADS.length - 1));

  return (
    <section className="surface settings-card" aria-label="Libro">
      <div>
        <h2>Libro</h2>
        <p>Así se verá un cómic en la vista Libro. Arrastra una hoja para pasarla.</p>
        {!animated && (
          <p>Ahora las hojas no giran solas. Para verlo, elige "Deslizar" en Lectura, Transición al pasar página.</p>
        )}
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
              animated={animated}
              lively={motionAllowed()}
              zoom={1}
              onTurn={turn}
              onZoom={() => undefined}
              onUnavailable={() => setAvailable(false)}
            />
          ) : (
            <p>Este equipo no puede mostrar el modo libro.</p>
          )}
          <button
            className="button icon-only round on-picture"
            aria-label="Hoja anterior"
            title="Hoja anterior"
            disabled={position === 0}
            onClick={() => turn(-1)}
          >
            <ChevronLeft />
          </button>
          <button
            className="button icon-only round on-picture"
            aria-label="Hoja siguiente"
            title="Hoja siguiente"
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
