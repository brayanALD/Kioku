// Descarga y reducción de páginas, compartidas por la vista plana y el libro.
import type { Order, Reply } from "./pageWorker";

const MAX_DECODING = 2;

/** Página descargada. Su imagen original está en otro hilo hasta llamar a `release`. */
export interface PageImage {
  size: [width: number, height: number];
  /** Copia a un tamaño exacto. Tras `release` también funciona, pero tarda más. */
  resize: (width: number, height: number, urgent: boolean) => Promise<ImageBitmap>;
  release: () => void;
}

export async function loadPage(src: string, urgent: boolean, signal: AbortSignal): Promise<PageImage> {
  const response = await fetch(src, { signal });
  if (!response.ok) throw new Error(`Página no disponible (${response.status})`);
  return openPage(await response.blob(), urgent);
}

let lastId = 0;
/** Páginas abiertas y sin soltar, y abiertas desde que existe el hilo. */
let held = 0;
let opened = 0;

/** Prepara una imagen que ya se tiene. */
export async function openPage(file: Blob, urgent: boolean): Promise<PageImage> {
  const id = ++lastId;
  held += 1;
  opened += 1;
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    held -= 1;
    tell({ kind: "release", id });
    renewWorker();
  };
  const reply = await inTurn(urgent, () => ask({ kind: "open", id, file })).catch((reason) => {
    release();
    throw reason;
  });
  if (!("size" in reply)) throw new Error("La imagen no se pudo leer");
  return {
    size: reply.size,
    async resize(width, height, soon) {
      const resized = await inTurn(soon, () =>
        ask({ kind: "resize", id, file, width, height, quality: "high" }),
      );
      if (!("bitmap" in resized)) throw new Error("La imagen no se pudo reducir");
      return resized.bitmap;
    },
    release,
  };
}

/** Páginas tras las que se cambia el hilo por uno nuevo. */
const RENEW_AFTER = 24;

/**
 * El navegador apenas limpia la memoria de un hilo tan pequeño, y cada archivo leído
 * seguiría ocupando la suya. Al terminar el hilo se libera todo de una vez.
 */
function renewWorker() {
  if (opened < RENEW_AFTER || held > 0 || waiting.size > 0) return;
  worker?.terminate();
  worker = null;
  opened = 0;
}

let worker: Worker | null = null;
let lastTicket = 0;
const waiting = new Map<number, (reply: Reply) => void>();

function tell(order: Order): number {
  if (!worker) {
    worker = new Worker(new URL("./pageWorker.ts", import.meta.url), { type: "module" });
    worker.addEventListener("message", ({ data }: MessageEvent<{ ticket: number; reply: Reply }>) => {
      waiting.get(data.ticket)?.(data.reply);
      waiting.delete(data.ticket);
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
