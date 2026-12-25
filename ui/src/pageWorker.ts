// Hilo aparte que descomprime y reduce páginas. En el de la ventana, reducir una sola
// página detiene la interfaz durante varios fotogramas.
import { panelsOf } from "./pagePanels";
import { WHOLE, withoutMargins, type Area, type Sample } from "./pageShape";

export type Order =
  /** Con `trim` se buscan los márgenes vacíos, para no dibujarlos. */
  | (Page & { kind: "open"; trim: boolean })
  /** `area` es la parte de la imagen que se quiere, en puntos. */
  | (Work & { kind: "resize"; width: number; height: number; quality: ResizeQuality })
  | (Work & { kind: "panels"; rightToLeft: boolean })
  | { kind: "release"; id: number };

interface Page {
  id: number;
  file: Blob;
  /** Es una foto guardada girada. */
  turned: boolean;
}

interface Work extends Page {
  area: Pixels;
  /** La página sigue en uso: conviene guardar su original para los próximos encargos. */
  keep: boolean;
}

export type Pixels = readonly [x: number, y: number, width: number, height: number];

export type Reply =
  | { size: [number, number]; drawn: Area }
  | { bitmap: ImageBitmap }
  | { panels: Area[] }
  | { error: string };

/** Originales en uso: así no se descomprimen otra vez para cada trozo. */
const originals = new Map<number, ImageBitmap>();

/** Bastan pocos puntos para distinguir márgenes y viñetas. */
const SAMPLE_WIDTH = 440;

function sampleOf(image: ImageBitmap, [x, y, width, height]: Pixels): Sample {
  const size = { width: Math.min(SAMPLE_WIDTH, width), height: 0 };
  size.height = Math.max(1, Math.round((height * size.width) / width));
  const context = new OffscreenCanvas(size.width, size.height).getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("No se puede examinar la página");
  context.drawImage(image, x, y, width, height, 0, 0, size.width, size.height);
  return { data: context.getImageData(0, 0, size.width, size.height).data, ...size };
}

/**
 * El navegador endereza las fotos giradas, pero sobre la marcha: al recortarlas o al pasarlas a
 * la pantalla se le olvida. Copiarlas lo deja hecho.
 */
async function decode({ file, turned }: Page): Promise<ImageBitmap> {
  const image = await createImageBitmap(file);
  if (!turned) return image;
  const canvas = new OffscreenCanvas(image.width, image.height);
  canvas.getContext("2d")?.drawImage(image, 0, 0);
  image.close();
  return canvas.transferToImageBitmap();
}

/** Original de una página. Si el hilo se renovó mientras estaba en uso, se vuelve a leer. */
async function originalOf(page: Page, keep: boolean): Promise<{ image: ImageBitmap; done: () => void }> {
  const { id } = page;
  const known = originals.get(id);
  if (known) return { image: known, done: () => undefined };
  const image = await decode(page);
  if (!keep) return { image, done: () => image.close() };
  originals.get(id)?.close();
  originals.set(id, image);
  return { image, done: () => undefined };
}

async function obey(order: Order): Promise<Reply | null> {
  switch (order.kind) {
    case "open": {
      const { image } = await originalOf(order, true);
      const { width, height } = image;
      return { size: [width, height], drawn: order.trim ? withoutMargins(sampleOf(image, [0, 0, width, height])) : WHOLE };
    }
    case "resize": {
      const { image, done } = await originalOf(order, order.keep);
      const bitmap = await createImageBitmap(image, ...order.area, {
        resizeWidth: order.width,
        resizeHeight: order.height,
        resizeQuality: order.quality,
      });
      done();
      return { bitmap };
    }
    case "panels": {
      const { image, done } = await originalOf(order, order.keep);
      const panels = panelsOf(sampleOf(image, order.area), order.rightToLeft);
      done();
      return { panels };
    }
    case "release":
      originals.get(order.id)?.close();
      originals.delete(order.id);
      return null;
  }
}

self.addEventListener("message", ({ data: { ticket, order } }: MessageEvent<{ ticket: number; order: Order }>) => {
  obey(order)
    .catch((reason): Reply => ({ error: String(reason) }))
    .then((reply) => {
      if (!reply) return;
      const moved = "bitmap" in reply ? [reply.bitmap] : [];
      self.postMessage({ ticket, reply }, { transfer: moved });
    });
});
