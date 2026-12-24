import { useState } from "react";
import { PageCanvas, type Box } from "./PageCanvas";

/** Las portadas y miniaturas normales nunca superan este ancho; las grandes, este otro. */
const REDUCED_WIDTH = 400;
export const LARGE_WIDTH = 900;

interface Props {
  src: string;
  /** Ancho que Kioku nunca supera al crear esta imagen. */
  maxWidth?: number;
  onError?: () => void;
}

/**
 * Portada o miniatura. Kioku las entrega reducidas, salvo en formatos que solo
 * sabe leer la ventana, como AVIF: esas se reducen aquí para no ocupar memoria.
 */
export function SmallImage({ src, maxWidth = REDUCED_WIDTH, onError }: Props) {
  const [box, setBox] = useState<Box | null>(null);
  if (box) {
    return (
      <PageCanvas
        src={src}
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
        if (image.naturalWidth <= maxWidth) return;
        // Conserva la proporción y cubre todo el hueco.
        const scale = Math.max(
          image.clientWidth / image.naturalWidth,
          image.clientHeight / image.naturalHeight,
        );
        setBox({ width: image.naturalWidth * scale, height: image.naturalHeight * scale });
      }}
    />
  );
}
