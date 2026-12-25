import { useCallback, useState } from "react";
import { PageCanvas, type Box } from "./PageCanvas";
import { loadPage, type LoadPage } from "./pageImages";

/** Las portadas y miniaturas normales nunca superan este ancho; las grandes, este otro. */
const REDUCED_WIDTH = 400;
export const LARGE_WIDTH = 900;

interface Props {
  src: string;
  /** Ancho que Kioku nunca supera al crear esta imagen. */
  maxWidth?: number;
  /** Tamaño de la imagen, en cuanto se conoce. */
  onSize?: (width: number, height: number) => void;
  onError?: () => void;
}

/**
 * Portada o miniatura. Kioku las entrega reducidas, salvo en formatos que solo
 * sabe leer la ventana, como AVIF: esas se reducen aquí para no ocupar memoria.
 */
export function SmallImage({ src, maxWidth = REDUCED_WIDTH, onSize, onError }: Props) {
  const [box, setBox] = useState<Box | null>(null);
  const load = useCallback<LoadPage>((_, urgent, signal) => loadPage(src, urgent, signal), [src]);
  if (box) {
    return (
      <PageCanvas
        page={0}
        load={load}
        label=""
        className="small-image"
        box={box}
        visible
        onError={() => onError?.()}
      />
    );
  }
  return (
    <img
      src={src}
      alt=""
      draggable={false}
      onError={onError}
      onLoad={({ currentTarget: image }) => {
        onSize?.(image.naturalWidth, image.naturalHeight);
        if (image.naturalWidth <= maxWidth) return;
        // Conserva la proporción y cabe en el hueco.
        const scale = Math.min(
          image.clientWidth / image.naturalWidth,
          image.clientHeight / image.naturalHeight,
        );
        setBox({ width: image.naturalWidth * scale, height: image.naturalHeight * scale });
      }}
    />
  );
}
