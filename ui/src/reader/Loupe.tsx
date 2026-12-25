import { useEffect, useRef } from "react";
import type { LoadPage } from "../pageImages";
import type { Point } from "./zoom";

/** Diámetro de la lente, en píxeles de la interfaz. */
const SIZE = 300;
const POWER = { initial: 2.5, min: 1.5, max: 6, step: 1.15 };

interface Props {
  load: LoadPage;
  /** Último sitio del puntero al abrirse. */
  start: Point;
}

/**
 * Lupa redonda que sigue al puntero sobre la vista plana. La rueda cambia su aumento.
 *
 * Enseña la página ampliada desde el archivo original: estirar lo ya dibujado se vería
 * borroso.
 */
export function Loupe({ load, start }: Props) {
  const lens = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = lens.current;
    const paint = canvas?.getContext("2d");
    if (!canvas || !paint) return;
    const closing = new AbortController();
    const scale = window.devicePixelRatio;
    canvas.width = canvas.height = Math.round(SIZE * scale);
    /** Páginas ampliadas; `null` mientras se preparan. */
    const sharp = new Map<number, ImageBitmap | null>();
    let point = start;
    let power = POWER.initial;
    let frame = 0;

    async function sharpen(page: number, width: number, height: number) {
      sharp.set(page, null);
      const image = await load(page, true, closing.signal);
      try {
        const fits = Math.min(1, image.size[0] / width, image.size[1] / height);
        const bitmap = await image.resize(Math.round(width * fits), Math.round(height * fits), true);
        if (closing.signal.aborted) return bitmap.close();
        sharp.set(page, bitmap);
        request();
      } finally {
        image.release();
      }
    }

    function draw() {
      frame = 0;
      if (!canvas || !paint) return;
      canvas.style.translate = `${point.x - SIZE / 2}px ${point.y - SIZE / 2}px`;
      paint.fillStyle = "#0a0a0c";
      paint.fillRect(0, 0, canvas.width, canvas.height);
      /** Dibuja lo que ocupa un elemento, ampliado desde el puntero. Devuelve si asoma. */
      const magnify = (element: Element, image: CanvasImageSource | null) => {
        const box = element.getBoundingClientRect();
        const at = (edge: number, center: number) => ((edge - center) * power + SIZE / 2) * scale;
        const [x, y] = [at(box.left, point.x), at(box.top, point.y)];
        const [width, height] = [box.width * power * scale, box.height * power * scale];
        if (width === 0 || x > canvas.width || y > canvas.height || x + width < 0 || y + height < 0) return false;
        if (image) paint.drawImage(image, x, y, width, height);
        return true;
      };
      for (const shown of document.querySelectorAll<HTMLElement>(".stage canvas.page:not(.waiting), .strip-page")) {
        const page = Number(shown.dataset.page);
        const box = shown.getBoundingClientRect();
        const image = sharp.get(page) ?? null;
        if (!magnify(shown, image)) continue;
        // Hasta tener la página ampliada, se estira lo ya dibujado.
        if (!image) for (const drawn of shown instanceof HTMLCanvasElement ? [shown] : shown.querySelectorAll("canvas")) magnify(drawn, drawn);
        if (!sharp.has(page)) {
          // Con detalle de sobra para acercar algo más sin volver a pedirla.
          const detail = POWER.initial * 1.4 * scale;
          sharpen(page, box.width * detail, box.height * detail).catch(() => undefined);
        }
      }
    }
    const request = () => (frame ||= requestAnimationFrame(draw));

    const follow = (event: PointerEvent) => {
      point = { x: event.clientX, y: event.clientY };
      request();
    };
    const zoom = (event: WheelEvent) => {
      event.preventDefault();
      event.stopPropagation();
      const next = event.deltaY < 0 ? power * POWER.step : power / POWER.step;
      power = Math.min(Math.max(next, POWER.min), POWER.max);
      request();
    };
    request();
    window.addEventListener("pointermove", follow);
    window.addEventListener("wheel", zoom, { capture: true, passive: false });
    return () => {
      closing.abort();
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", follow);
      window.removeEventListener("wheel", zoom, { capture: true });
      for (const bitmap of sharp.values()) bitmap?.close();
    };
  }, [load]);

  return <canvas ref={lens} className="loupe" aria-hidden="true" />;
}
