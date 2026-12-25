import { Trash2 } from "lucide-react";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { engine, type Storage } from "../../engine";
import { t } from "../../i18n";
import { formatBytes } from "./describe";

/** Cuánto ocupa Kioku, y lo que se puede borrar sin perder nada. */
export function StorageCard() {
  const [storage, setStorage] = useState<Storage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const measure = useCallback(() => engine.storage().then(setStorage, (reason) => setError(String(reason))), []);
  useEffect(() => void measure(), [measure]);

  async function clear(work: Promise<void>) {
    setError(null);
    setConfirming(false);
    await work.catch((reason) => setError(String(reason)));
    await measure();
  }
  const text = t.settings.storage;
  return (
    <section className="surface settings-card" aria-label={text.title}>
      <div>
        <h2>{text.title}</h2>
        {storage ? (
          <p>
            {text.total(
              formatBytes(storage.library + storage.copies + storage.covers + storage.browser),
              formatBytes(storage.comics),
              storage.unmeasured,
            )}
          </p>
        ) : (
          !error && <p>{text.measuring}</p>
        )}
      </div>
      {error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )}
      {storage && (
        <ul className="data-rows">
          <Row name={t.common.library} hint={text.libraryHint} size={storage.library} />
          <Row name={text.covers} hint={text.coversHint} size={storage.covers}>
            {storage.unusedCovers > 0 && (
              <button className="button" onClick={() => void clear(engine.clearCovers(true))}>
                <Trash2 />
                {text.clearUnused(formatBytes(storage.unusedCovers))}
              </button>
            )}
            <button className="button" disabled={storage.covers === 0} onClick={() => void clear(engine.clearCovers(false))}>
              <Trash2 />
              {text.clearAll}
            </button>
          </Row>
          {storage.copies > 0 && (
            <Row
              name={text.copies}
              hint={
                confirming ? text.copiesAsk : text.copiesHint
              }
              size={storage.copies}
            >
              {confirming ? (
                <>
                  <button className="button danger" onClick={() => void clear(engine.clearCopies())}>
                    {text.clear}
                  </button>
                  <button className="button" onClick={() => setConfirming(false)}>
                    {t.common.cancel}
                  </button>
                </>
              ) : (
                <button className="button" onClick={() => setConfirming(true)}>
                  <Trash2 />
                  {text.clearMore}
                </button>
              )}
            </Row>
          )}
          <Row name={text.window} hint={text.windowHint} size={storage.browser} />
        </ul>
      )}
    </section>
  );
}

interface RowProps {
  name: string;
  hint: string;
  size: number;
  children?: ReactNode;
}

function Row({ name, hint, size, children }: RowProps) {
  return (
    <li>
      <span className="data-name">
        <strong>{name}</strong>
        <small>{hint}</small>
      </span>
      {children && <span className="data-actions">{children}</span>}
      <output>{formatBytes(size)}</output>
    </li>
  );
}
