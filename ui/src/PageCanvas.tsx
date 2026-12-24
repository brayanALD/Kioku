import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { PageSize } from "./engine";

const REPAINT_DELAY_MS = 120;
const MAX_DECODING = 2;

export interface Box {
  width: number;
  height: number;
}

interface Props {
  src: string;
  label: string;
  className?: string;
  /** Tamaño en pantalla, o `undefined` si aún no se conoce. */
  box: Box | undefined;
  /** Las páginas vecinas se preparan, pero no se ven. */
  visible: boolean;
  onSize?: (size: PageSize) => void;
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
  const { src, label, className = "page", box, visible, onSize, onPainted, onUnmount, onError } = props;
  const canvas = useRef<HTMLCanvasElement>(null);
  // Imagen original descomprimida. Se libera en cuanto se dibuja por primera vez.
  const original = useRef<ImageBitmap | null>(null);
  const [picture, setPicture] = useState<{ file: Blob; size: PageSize } | null>(null);
  const painted = useRef(false);
  const isVisible = useEffectEvent(() => visible);
  const sizeKnown = useEffectEvent((size: PageSize) => onSize?.(size));
  const paintDone = useEffectEvent(() => onPainted?.());
  const failed = useEffectEvent(onError);
  const unmounted = useEffectEvent(() => onUnmount?.());

  useEffect(() => {
    const closing = new AbortController();
    load(src, isVisible(), closing.signal).then(
      ({ file, bitmap }) => {
        if (closing.signal.aborted) return bitmap.close();
        original.current = bitmap;
        const size: PageSize = [bitmap.width, bitmap.height];
        setPicture({ file, size });
        sizeKnown(size);
      },
      () => {
        if (!closing.signal.aborted) failed();
      },
    );
    return () => {
      closing.abort();
      original.current?.close();
      original.current = null;
    };
  }, [src]);

  // Al volver a crearse habrá que dibujarla otra vez.
  useEffect(() => () => unmounted(), []);

  // Ampliar por encima del original no añadiría detalle.
  const scale = window.devicePixelRatio;
  const width = picture && box ? Math.min(Math.round(box.width * scale), picture.size[0]) : 0;
  const height = picture && box ? Math.min(Math.round(box.height * scale), picture.size[1]) : 0;

  useEffect(() => {
    if (!picture || width === 0 || height === 0) return;
    let cancelled = false;
    async function paint(file: Blob) {
      const source = original.current ?? file;
      const reduced = await decode(isVisible(), () =>
        createImageBitmap(source, { resizeWidth: width, resizeHeight: height, resizeQuality: "high" }),
      );
      if (cancelled || !canvas.current) return reduced.close();
      canvas.current.width = width;
      canvas.current.height = height;
      canvas.current.getContext("bitmaprenderer")?.transferFromImageBitmap(reduced);
      original.current?.close();
      original.current = null;
      if (!painted.current) {
        painted.current = true;
        paintDone();
      }
    }
    const start = () =>
      void paint(picture.file).catch(() => {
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
      className={visible ? className : `${className} waiting`}
      style={visible ? box : undefined}
      role={label ? "img" : undefined}
      aria-label={label || undefined}
    />
  );
}

async function load(src: string, urgent: boolean, signal: AbortSignal) {
  const response = await fetch(src, { signal });
  if (!response.ok) throw new Error(`Página no disponible (${response.status})`);
  const file = await response.blob();
  const bitmap = await decode(urgent, () => createImageBitmap(file));
  return { file, bitmap };
}

let decoding = 0;
const queue: (() => void)[] = [];

/** Descomprime pocas imágenes a la vez, y antes las que se están viendo. */
async function decode<T>(urgent: boolean, work: () => Promise<T>): Promise<T> {
  if (decoding >= MAX_DECODING) {
    await new Promise<void>((resume) => (urgent ? queue.unshift(resume) : queue.push(resume)));
  } else {
    decoding += 1;
  }
  try {
    return await work();
  } finally {
    // El turno pasa directamente al siguiente.
    const next = queue.shift();
    if (next) next();
    else decoding -= 1;
  }
}
