import { MoveLeft } from "lucide-react";
import { t } from "../i18n";

interface MaybeProps {
  count: number;
  /** Ya se están viendo solo esos. */
  seen: boolean;
  onSee: () => void;
  onDecide: (rightToLeft: boolean) => void;
}

/** Hay cómics que parecen manga y se abren al revés. Nada cambia hasta que alguien lo decide. */
export function MaybeManga({ count, seen, onSee, onDecide }: MaybeProps) {
  const text = t.library.direction;
  return (
    <div className="notice" role="status">
      <div>
        <p>
          <strong>{text.maybe(count)}</strong>
          {text.opensWestern(count)}
        </p>
        <p className="notice-note">{text.why(count)}</p>
      </div>
      <button className="button primary" onClick={() => onDecide(true)}>
        <MoveLeft />
        {text.readManga}
      </button>
      {!seen && (
        <button className="button" onClick={onSee}>
          {text.see(count)}
        </button>
      )}
      <button className="button" onClick={() => onDecide(false)}>
        {text.leave}
      </button>
    </div>
  );
}

/** Un cambio de sentido que se acaba de hacer. */
export interface Turned {
  count: number;
  rightToLeft: boolean;
  /** `null` si cada uno tenía el suyo y no se puede deshacer de una vez. */
  undo: (() => void) | null;
}

export function TurnedNotice({ turned, onClose }: { turned: Turned; onClose: () => void }) {
  const { count, rightToLeft, undo } = turned;
  return (
    <div className="notice" role="status">
      <p>{t.library.direction.turned(count, rightToLeft)}</p>
      {undo && (
        <button className="button" onClick={undo}>
          {t.common.undo}
        </button>
      )}
      <button className="button" onClick={onClose}>
        {t.common.close}
      </button>
    </div>
  );
}
