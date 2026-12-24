import { useState } from "react";
import { PageCanvas, type Box } from "./PageCanvas";

/** Las portadas y miniaturas que crea Kioku nunca superan este ancho. */
const REDUCED_WIDTH = 400;

interface Props {
  src: string;
  onError?: () => void;
}

/**
 * Portada o miniatura. Kioku las entrega reducidas, salvo en formatos que solo
 * sabe leer la ventana, como AVIF: esas se reducen aquí para no ocupar memoria.
 */
export function SmallImage({ src, onError }: Props) {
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
        if (image.naturalWidth <= REDUCED_WIDTH) return;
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
