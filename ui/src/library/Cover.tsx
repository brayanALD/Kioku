import { Star } from "lucide-react";
import { useState } from "react";
import { coverUrl, type Comic } from "../engine";
import { LARGE_WIDTH, SmallImage } from "../SmallImage";
import { isFinished } from "./collection";

interface Props {
  comic: Comic;
  /** Solo la imagen, sin avance ni favorito. */
  plain?: boolean;
  /** Con más detalle, para las tarjetas grandes. */
  large?: boolean;
  /** Toma la proporción de su imagen, donde no tiene que alinearse con otras. */
  fitted?: boolean;
}

/** Proporciones ya vistas: al volver a dibujar una portada, no cambia de tamaño. */
const ratios = new Map<number, number>();
/** Fuera de aquí no parece una portada: se queda con la habitual. */
const USUAL = { min: 0.55, max: 1 };

/** Portada con avance de lectura. Si no se puede crear, muestra el título. */
export function Cover({ comic, plain = false, large = false, fitted = false }: Props) {
  const [ratio, setRatio] = useState(ratios.get(comic.id));
  // Se recuerda la ruta: si el archivo reaparece en otra, se vuelve a intentar.
  const [failedPath, setFailedPath] = useState<string | null>(null);
  const failed = failedPath === comic.path;
  const progress = isFinished(comic) ? 1 : comic.page / comic.pageCount;
  return (
    <span className="cover" style={fitted && ratio ? { aspectRatio: ratio } : undefined}>
      {failed ? (
        <span className="cover-fallback">{comic.title}</span>
      ) : (
        <SmallImage
          key={large ? "large" : "normal"}
          src={coverUrl(comic.id, large)}
          maxWidth={large ? LARGE_WIDTH : undefined}
          onSize={(width, height) => {
            const next = width / height;
            if (next < USUAL.min || next > USUAL.max) return;
            ratios.set(comic.id, next);
            setRatio(next);
          }}
          onError={() => setFailedPath(comic.path)}
        />
      )}
      {!plain && comic.favorite && (
        <span className="cover-favorite" role="img" aria-label="Favorito">
          <Star fill="currentColor" />
        </span>
      )}
      {!plain && comic.readOrder !== null && (
        <span className="cover-progress" aria-hidden="true">
          <span style={{ width: `${progress * 100}%` }} />
        </span>
      )}
    </span>
  );
}
