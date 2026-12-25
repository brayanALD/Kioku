// Descarga y reducción de páginas, compartidas por la vista plana y el libro.
import type { Area } from "./pageShape";
import type { Order, Pixels, Reply } from "./pageWorker";

const MAX_DECODING = 2;

/** Página descargada. Su imagen original está en otro hilo hasta llamar a `release`. */
export interface PageImage {
  /** Tamaño de lo que se ve, ya sin los márgenes recortados. */
  size: [width: number, height: number];
  /** Parte del archivo que se ve, de 0 a 1. */
  drawn: Area;
  /**
   * Copia a un tamaño exacto. Tras `release` también funciona, pero tarda más. `rows` pide
   * solo una franja: las filas de la imagen que van de una a otra.
   */
  resize: (width: number, height: number, urgent: boolean, rows?: readonly [from: number, to: number]) => Promise<ImageBitmap>;
  /** Viñetas en orden de lectura, en partes de lo que se ve. */
  panels: (rightToLeft: boolean) => Promise<Area[]>;
  release: () => void;
}

/** Carga una página por su número. La usan todas las vistas del lector. */
export type LoadPage = (page: number, urgent: boolean, signal: AbortSignal) => Promise<PageImage>;

/** Descarga una página. Con `trim`, sus márgenes vacíos no cuentan. */
export async function loadPage(src: string, urgent: boolean, signal: AbortSignal, trim = false): Promise<PageImage> {
  const response = await fetch(src, { signal });
  if (!response.ok) throw new Error(`Página no disponible (${response.status})`);
  return openPage(await response.blob(), urgent, trim, response.headers.has("x-turned"));
}

let lastId = 0;
/** Páginas abiertas y sin soltar, y lo que ha trabajado el hilo desde que existe. */
let held = 0;
let opened = 0;

/** Prepara una imagen que ya se tiene. `turned`: es una foto guardada girada. */
export async function openPage(file: Blob, urgent: boolean, trim = false, turned = false): Promise<PageImage> {
  const id = ++lastId;
  held += 1;
  opened += 1;
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    held -= 1;
    // Un hilo renovado no la tiene: no hace falta crear otro para decírselo.
    if (worker) tell({ kind: "release", id });
    renewWorker();
  };
  const reply = await inTurn(urgent, () => ask({ kind: "open", id, file, turned, trim })).catch((reason) => {
    release();
    throw reason;
  });
  if (!("size" in reply)) throw new Error("La imagen no se pudo leer");
  const [fullWidth, fullHeight] = reply.size;
  opened += Math.max(0, (fullWidth * fullHeight) / USUAL_PIXELS - 1);
  const { drawn } = reply;
  const [x, y] = [Math.round(drawn.x * fullWidth), Math.round(drawn.y * fullHeight)];
  const size: PageImage["size"] = [
    Math.max(1, Math.round(drawn.width * fullWidth)),
    Math.max(1, Math.round(drawn.height * fullHeight)),
  ];
  return {
    size,
    drawn,
    async panels(rightToLeft) {
      const found = await inTurn(true, () => ask({ kind: "panels", id, file, turned, area: [x, y, ...size], keep: !released, rightToLeft }));
      return "panels" in found ? found.panels : [];
    },
    async resize(width, height, soon, [from, to] = [0, size[1]]) {
      const area: Pixels = [x, y + from, size[0], to - from];
      const resized = await inTurn(soon, () =>
        ask({ kind: "resize", id, file, turned, area, keep: !released, width, height, quality: "high" }),
      );
      if (!("bitmap" in resized)) throw new Error("La imagen no se pudo reducir");
      return resized.bitmap;
    },
    release,
  };
}

/** Páginas tras las que se cambia el hilo por uno nuevo, si ninguna está en uso. */
const RENEW_AFTER = 24;
/** Al leer seguido siempre hay alguna en uso: se cambia igual, y se volverá a leer. */
const RENEW_ANYWAY = 30;
/** En una pausa también: lo que se ve ya está dibujado. */
const PAUSE_MS = 2000;
const RENEW_IN_PAUSE = 4;
/** Puntos de una página normal. Una tira muy alta cuenta como varias. */
const USUAL_PIXELS = 4_000_000;

/**
 * El navegador apenas limpia la memoria de un hilo tan pequeño, y cada archivo leído
 * seguiría ocupando la suya. Al terminar el hilo se libera todo de una vez.
 */
function renewWorker(limit = held > 0 ? RENEW_ANYWAY : RENEW_AFTER) {
  if (opened < limit || waiting.size > 0) return;
  worker?.terminate();
  worker = null;
  opened = 0;
}

let worker: Worker | null = null;
let lastTicket = 0;
let pause: ReturnType<typeof setTimeout> | undefined;
const waiting = new Map<number, (reply: Reply) => void>();

function tell(order: Order): number {
  if (!worker) {
    worker = new Worker(new URL("./pageWorker.ts", import.meta.url), { type: "module" });
    worker.addEventListener("message", ({ data }: MessageEvent<{ ticket: number; reply: Reply }>) => {
      waiting.get(data.ticket)?.(data.reply);
      waiting.delete(data.ticket);
      clearTimeout(pause);
      pause = setTimeout(() => renewWorker(RENEW_IN_PAUSE), PAUSE_MS);
    });
  }
  const ticket = ++lastTicket;
  worker.postMessage({ ticket, order });
  return ticket;
}

async function ask(order: Order): Promise<Reply> {
  const reply = await new Promise<Reply>((resolve) => waiting.set(tell(order), resolve));
  if ("error" in reply) throw new Error(reply.error);
  return reply;
}

let decoding = 0;
const queue: (() => void)[] = [];

/** Descomprime pocas imágenes a la vez, y antes las que se están viendo. */
async function inTurn<T>(urgent: boolean, work: () => Promise<T>): Promise<T> {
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
