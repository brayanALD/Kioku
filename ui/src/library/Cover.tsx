import { Check, FileX, Star } from "lucide-react";
import { useState } from "react";
import { coverUrl, type Comic } from "../engine";
import { t } from "../i18n";
import { LARGE_WIDTH, SmallImage } from "../SmallImage";
import { isFinished, partRead } from "./collection";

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

/** Ancho de una portada respecto a su alto, cuando se conoce, y cómo anotarlo. */
export function useCoverRatio(id: number) {
  const [ratio, setRatio] = useState(ratios.get(id));
  const onSize = (width: number, height: number) => {
    const next = width / height;
    if (next < USUAL.min || next > USUAL.max) return;
    ratios.set(id, next);
    setRatio(next);
  };
  return [ratio, onSize] as const;
}

/** Cuánto se lleva leído. El texto de al lado ya lo dice. */
export const ProgressBar = ({ part }: { part: number }) => (
  <span className="cover-progress" aria-hidden="true">
    <span style={{ width: `${part * 100}%` }} />
  </span>
);

/** Portada con avance de lectura. Si no se puede crear, muestra el título. */
export function Cover({ comic, plain = false, large = false, fitted = false }: Props) {
  const [ratio, onSize] = useCoverRatio(comic.id);
  // Se recuerda la ruta: si el archivo reaparece en otra, se vuelve a intentar.
  const [failedPath, setFailedPath] = useState<string | null>(null);
  const failed = failedPath === comic.path;
  const part = plain ? null : partRead(comic);
  return (
    <span className="cover" data-cover={comic.id} data-lost={comic.lost || undefined} style={fitted && ratio ? { aspectRatio: ratio } : undefined}>
      {failed ? (
        <span className="cover-fallback">{comic.title}</span>
      ) : (
        <SmallImage
          key={large ? "large" : "normal"}
          src={coverUrl(comic, large)}
          maxWidth={large ? LARGE_WIDTH : undefined}
          onSize={onSize}
          onError={() => setFailedPath(comic.path)}
        />
      )}
      {comic.lost && (
        <span className="cover-lost" title={t.library.status.lost}>
          <FileX />
        </span>
      )}
      {!plain && comic.favorite && (
        <span className="cover-favorite" role="img" aria-label={t.library.status.favorite}>
          <Star fill="currentColor" />
        </span>
      )}
      {!plain && isFinished(comic) && (
        <span className="cover-read" title={t.library.status.read}>
          <Check />
        </span>
      )}
      {part !== null && <ProgressBar part={part} />}
    </span>
  );
}
