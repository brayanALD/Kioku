import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { PageSize } from "./engine";
import type { LoadPage, PageImage } from "./pageImages";
import type { Area } from "./pageShape";

const REPAINT_DELAY_MS = 120;

export interface Box {
  width: number;
  height: number;
}

interface Props {
  page: number;
  /** Si cambia, la página se carga otra vez. */
  load: LoadPage;
  label: string;
  className?: string;
  /** Tamaño en pantalla, o `undefined` si aún no se conoce. */
  box: Box | undefined;
  /** Las páginas vecinas se preparan, pero no se ven. */
  visible: boolean;
  /** Tamaño de lo que se ve, y qué parte del archivo es. */
  onSize?: (size: PageSize, drawn: Area) => void;
  onPainted?: () => void;
  onUnmount?: () => void;
  onError: () => void;
}

/**
 * Página dibujada al tamaño justo que ocupa en pantalla.
 *
 * Con `<img>`, el navegador conserva cada página descomprimida a su tamaño
 * original, que puede ocupar 50 MB. Aquí solo queda la copia reducida.
 */
export function PageCanvas(props: Props) {
  const { page, load, label, className = "page", box, visible, onSize, onPainted, onUnmount, onError } = props;
  const canvas = useRef<HTMLCanvasElement>(null);
  const [picture, setPicture] = useState<PageImage | null>(null);
  const painted = useRef(false);
  const isVisible = useEffectEvent(() => visible);
  const sizeKnown = useEffectEvent((image: PageImage) => onSize?.(image.size, image.drawn));
  const paintDone = useEffectEvent(() => onPainted?.());
  const failed = useEffectEvent(onError);
  const unmounted = useEffectEvent(() => onUnmount?.());

  useEffect(() => {
    const closing = new AbortController();
    let loaded: PageImage | null = null;
    load(page, isVisible(), closing.signal).then(
      (image) => {
        if (closing.signal.aborted) return image.release();
        loaded = image;
        setPicture(image);
        sizeKnown(image);
      },
      () => {
        if (!closing.signal.aborted) failed();
      },
    );
    return () => {
      closing.abort();
      loaded?.release();
    };
  }, [load, page]);

  // Al volver a crearse habrá que dibujarla otra vez.
  useEffect(() => () => unmounted(), []);

  // Ampliar por encima del original no añadiría detalle.
  const scale = window.devicePixelRatio;
  const width = picture && box ? Math.min(Math.round(box.width * scale), picture.size[0]) : 0;
  const height = picture && box ? Math.min(Math.round(box.height * scale), picture.size[1]) : 0;

  useEffect(() => {
    if (!picture || width === 0 || height === 0) return;
    let cancelled = false;
    async function paint(image: PageImage) {
      const reduced = await image.resize(width, height, isVisible());
      if (cancelled || !canvas.current) return reduced.close();
      canvas.current.width = width;
      canvas.current.height = height;
      canvas.current.getContext("bitmaprenderer")?.transferFromImageBitmap(reduced);
      // El original, que puede ocupar 50 MB, solo hacía falta para la primera copia.
      image.release();
      if (!painted.current) {
        painted.current = true;
        paintDone();
      }
    }
    const start = () =>
      void paint(picture).catch(() => {
        if (!cancelled) failed();
      });
    // Mientras cambia el tamaño se estira lo ya dibujado; al parar, se afina.
    const timer = window.setTimeout(start, painted.current ? REPAINT_DELAY_MS : 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [picture, width, height]);

  return (
    <canvas
      ref={canvas}
      data-page={page}
      className={visible ? className : `${className} waiting`}
      style={visible ? box : undefined}
      role={label ? "img" : undefined}
      aria-label={label || undefined}
    />
  );
}
