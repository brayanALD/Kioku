// Hilo aparte que descomprime y reduce páginas. En el de la ventana, reducir una sola
// página detiene la interfaz durante varios fotogramas.

export type Order =
  | { kind: "open"; id: number; file: Blob }
  | { kind: "resize"; id: number; file: Blob; width: number; height: number; quality: ResizeQuality }
  | { kind: "release"; id: number };

export type Reply = { size: [number, number] } | { bitmap: ImageBitmap } | { error: string };

/** Originales a la espera de su primera reducción: así no se descomprimen dos veces. */
const originals = new Map<number, ImageBitmap>();

async function obey(order: Order): Promise<Reply | null> {
  switch (order.kind) {
    case "open": {
      const original = await createImageBitmap(order.file);
      originals.set(order.id, original);
      return { size: [original.width, original.height] };
    }
    case "resize": {
      const known = originals.get(order.id);
      const original = known ?? (await createImageBitmap(order.file));
      const bitmap = await createImageBitmap(original, {
        resizeWidth: order.width,
        resizeHeight: order.height,
        resizeQuality: order.quality,
      });
      if (!known) original.close();
      return { bitmap };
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
