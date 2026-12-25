import { Trash2 } from "lucide-react";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { engine, type Storage } from "../../engine";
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
  return (
    <section className="surface settings-card" aria-label="Espacio">
      <div>
        <h2>Espacio</h2>
        {storage ? (
          <p>
            Kioku ocupa {formatBytes(storage.library + storage.copies + storage.covers + storage.browser)}. Tus cómics,{" "}
            {formatBytes(storage.comics)}
            {storage.unmeasured > 0 &&
              `, sin contar ${storage.unmeasured === 1 ? "1 que no está" : `${storage.unmeasured} que no están`} a mano`}
            .
          </p>
        ) : (
          !error && <p>Midiendo…</p>
        )}
      </div>
      {error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )}
      {storage && (
        <ul className="data-rows">
          <Row name="Biblioteca" hint="Progreso, colecciones y datos de tus cómics." size={storage.library} />
          <Row name="Portadas" hint="Se crean la primera vez que se ven. Si las borras, vuelven a crearse." size={storage.covers}>
            {storage.unusedCovers > 0 && (
              <button className="button" onClick={() => void clear(engine.clearCovers(true))}>
                <Trash2 />
                Borrar las que sobran ({formatBytes(storage.unusedCovers)})
              </button>
            )}
            <button className="button" disabled={storage.covers === 0} onClick={() => void clear(engine.clearCovers(false))}>
              <Trash2 />
              Borrar todas
            </button>
          </Row>
          {storage.copies > 0 && (
            <Row
              name="Copias automáticas"
              hint={
                confirming
                  ? "Ya no podrás volver a la biblioteca de antes de actualizar o de recuperar una copia."
                  : "La biblioteca antes de cada actualización y de recuperar una copia."
              }
              size={storage.copies}
            >
              {confirming ? (
                <>
                  <button className="button danger" onClick={() => void clear(engine.clearCopies())}>
                    Borrar
                  </button>
                  <button className="button" onClick={() => setConfirming(false)}>
                    Cancelar
                  </button>
                </>
              ) : (
                <button className="button" onClick={() => setConfirming(true)}>
                  <Trash2 />
                  Borrar…
                </button>
              )}
            </Row>
          )}
          <Row name="Ventana" hint="Lo que necesita Windows para mostrar Kioku, y tus ajustes." size={storage.browser} />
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
