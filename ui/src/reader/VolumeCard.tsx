import { ArrowLeft, ArrowRight, BookCopy, RotateCcw, X } from "lucide-react";
import { useEffect, useRef } from "react";
import { t } from "../i18n";
import { readingStatus } from "../library/collection";
import { Cover } from "../library/Cover";
import type { Volume } from "../library/series";

interface Props {
  /** Extremo del cómic al que se llegó: su final (1) o su principio (-1). */
  side: -1 | 1;
  title: string;
  /** Tomo que sigue por ese lado, si lo hay. */
  volume: Volume | null;
  /** Hay otros cómics de su serie. */
  inSeries: boolean;
  onOpen: () => void;
  onLibrary: () => void;
  onRestart: () => void;
  onClose: () => void;
}

/** Al pasar el final o el principio de un tomo, ofrece el que sigue. */
export function VolumeCard({ side, title, volume, inSeries, onOpen, onLibrary, onRestart, onClose }: Props) {
  const main = useRef<HTMLButtonElement>(null);
  useEffect(() => main.current?.focus(), []);
  const ended = side > 0;
  const text = t.reader.volume;
  return (
    <div className="volume-end" onClick={(event) => event.target === event.currentTarget && onClose()}>
      <section className="volume-card surface" role="dialog" aria-label={ended ? text.end : text.start}>
        {volume && <Cover comic={volume.comic} plain large />}
        <div className="volume-text">
          <p>{ended ? text.finished(title) : text.startsHere(title)}</p>
          {volume ? (
            <>
              <h2>
                <span>{ended ? text.next : text.previous}</span>
                {volume.comic.title}
              </h2>
              <p>
                {readingStatus(volume.comic)}
                {volume.gap && text.gap}
              </p>
            </>
          ) : (
            <>
              <h2>{text.theEnd}</h2>
              {inSeries && <p>{text.noNext}</p>}
            </>
          )}
          <div className="dialog-actions">
            {volume && (
              <button ref={main} className="button primary" onClick={onOpen}>
                {ended ? <ArrowRight /> : <ArrowLeft />}
                {ended ? text.readNext : text.openPrevious}
              </button>
            )}
            <button ref={volume ? undefined : main} className={volume ? "button" : "button primary"} onClick={onLibrary}>
              <BookCopy />
              {text.toLibrary}
            </button>
            {ended && !volume && (
              <button className="button" onClick={onRestart}>
                <RotateCcw />
                {text.restart}
              </button>
            )}
          </div>
        </div>
        <button className="button icon-only round" aria-label={t.common.stayHere} title={text.stayKey} onClick={onClose}>
          <X />
        </button>
      </section>
    </div>
  );
}
