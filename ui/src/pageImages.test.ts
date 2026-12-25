import { beforeAll, beforeEach, expect, test, vi } from "vitest";
import type { Order, Reply } from "./pageWorker";

/** Hilo de mentira: responde al momento y recuerda si lo han terminado. */
class FakeWorker {
  static all: FakeWorker[] = [];
  ended = false;
  private listener: (event: { data: { ticket: number; reply: Reply } }) => void = () => undefined;
  constructor() {
    FakeWorker.all.push(this);
  }
  addEventListener(_: string, listener: FakeWorker["listener"]) {
    this.listener = listener;
  }
  postMessage({ ticket, order }: { ticket: number; order: Order }) {
    if (order.kind === "release") return;
    const broken = order.file.size === 0;
    const reply: Reply = broken
      ? { error: "dañada" }
      : order.kind === "open"
        ? { size: [10, 20] }
        : { bitmap: { width: order.width } as ImageBitmap };
    queueMicrotask(() => this.listener({ data: { ticket, reply } }));
  }
  terminate() {
    this.ended = true;
  }
}

let openPage: typeof import("./pageImages").openPage;
beforeAll(() => vi.stubGlobal("Worker", FakeWorker));
beforeEach(async () => {
  FakeWorker.all = [];
  vi.resetModules();
  ({ openPage } = await import("./pageImages"));
});
const file = new Blob(["página"]);

test("el hilo se renueva cada cierto número de páginas", async () => {
  for (let page = 0; page < 60; page++) {
    const image = await openPage(file, false);
    await image.resize(5, 10, false);
    image.release();
    image.release();
  }
  expect(FakeWorker.all.map(({ ended }) => ended)).toEqual([true, true, false]);
});

test("nunca se termina con una página a medias, y soltarla no impide volver a pedirla", async () => {
  const kept = await openPage(file, true);
  for (let page = 0; page < 40; page++) (await openPage(file, false)).release();
  expect(FakeWorker.all).toHaveLength(1);
  kept.release();
  expect(FakeWorker.all[0]?.ended).toBe(true);
  expect((await kept.resize(7, 14, true)).width).toBe(7);
  expect(FakeWorker.all).toHaveLength(2);
});

test("una página dañada avisa y no deja el hilo ocupado", async () => {
  for (let page = 0; page < 24; page++) await expect(openPage(new Blob([]), false)).rejects.toThrow("dañada");
  expect(FakeWorker.all[0]?.ended).toBe(true);
});
