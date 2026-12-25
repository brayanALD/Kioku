import { MoveLeft } from "lucide-react";

const comics = (count: number, one: string, many: string) => (count === 1 ? `1 cómic ${one}` : `${count} cómics ${many}`);

interface MaybeProps {
  count: number;
  /** Ya se están viendo solo esos. */
  seen: boolean;
  onSee: () => void;
  onDecide: (rightToLeft: boolean) => void;
}

/** Hay cómics que parecen manga y se abren al revés. Nada cambia hasta que alguien lo decide. */
export function MaybeManga({ count, seen, onSee, onDecide }: MaybeProps) {
  return (
    <div className="notice" role="status">
      <div>
        <p>
          <strong>{comics(count, "parece manga", "parecen manga")}</strong>, pero{" "}
          {count === 1 ? "se abre" : "se abren"} de izquierda a derecha.
        </p>
        <p className="notice-note">
          Lo dice {count === 1 ? "su carpeta o su nombre" : "su carpeta o sus nombres"}. ¿Los lees de derecha a izquierda?
        </p>
      </div>
      <button className="button primary" onClick={() => onDecide(true)}>
        <MoveLeft />
        Leer como manga
      </button>
      {!seen && (
        <button className="button" onClick={onSee}>
          {count === 1 ? "Ver cuál" : "Ver cuáles"}
        </button>
      )}
      <button className="button" onClick={() => onDecide(false)}>
        Dejar así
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
      <p>
        {comics(count, "se abrirá", "se abrirán")}{" "}
        {rightToLeft ? "como manga, de derecha a izquierda." : "de izquierda a derecha."}
      </p>
      {undo && (
        <button className="button" onClick={undo}>
          Deshacer
        </button>
      )}
      <button className="button" onClick={onClose}>
        Cerrar
      </button>
    </div>
  );
}
