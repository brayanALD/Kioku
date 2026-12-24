import { useEffect, useState } from "react";
import { engine, type LastRead } from "./engine";
import { Logo } from "./Logo";

interface Props {
  error: string | null;
  opening: boolean;
  onPick: () => void;
  onContinue: () => void;
}

export function Welcome({ error, opening, onPick, onContinue }: Props) {
  const [last, setLast] = useState<LastRead | null>(null);
  const [dataError, setDataError] = useState<string | null>(null);

  useEffect(() => {
    engine.lastRead().then(setLast, (reason) => setDataError(String(reason)));
  }, []);

  const message = error ?? dataError;
  return (
    <main className="welcome">
      <Logo size={112} />
      <h1>Kioku</h1>
      <div className="welcome-actions">
        {last && (
          <button className="button primary" disabled={opening} onClick={onContinue}>
            <span>Continuar leyendo</span>
            <small>
              {last.title} · página {last.page + 1} de {last.pageCount}
            </small>
          </button>
        )}
        <button className={last ? "button" : "button primary"} disabled={opening} onClick={onPick}>
          Abrir un cómic CBZ
        </button>
      </div>
      {message && (
        <p className="message" role="alert">
          {message}
        </p>
      )}
    </main>
  );
}
