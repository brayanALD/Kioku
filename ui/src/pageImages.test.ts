import { beforeAll, beforeEach, expect, test, vi } from "vitest";
import { WHOLE } from "./pageShape";
import type { Order, Reply } from "./pageWorker";

/** Hilo de mentira: responde al momento y recuerda si lo han terminado. */
class FakeWorker {
  static all: FakeWorker[] = [];
  ended = false;
  orders: Order[] = [];
  private listener: (event: { data: { ticket: number; reply: Reply } }) => void = () => undefined;
  constructor() {
    FakeWorker.all.push(this);
  }
  addEventListener(_: string, listener: FakeWorker["listener"]) {
    this.listener = listener;
  }
  postMessage({ ticket, order }: { ticket: number; order: Order }) {
    this.orders.push(order);
    if (order.kind === "release") return;
    const broken = order.file.size === 0;
    const reply: Reply = broken
      ? { error: "dañada" }
      : order.kind === "open"
        ? { size: [10, 20], drawn: order.trim ? { x: 0.1, y: 0.25, width: 0.8, height: 0.5 } : WHOLE }
        : order.kind === "panels"
          ? { panels: [] }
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
  for (let page = 0; page < 25; page++) (await openPage(file, false)).release();
  expect(FakeWorker.all).toHaveLength(1);
  kept.release();
  expect(FakeWorker.all[0]?.ended).toBe(true);
  expect((await kept.resize(7, 14, true)).width).toBe(7);
  expect(FakeWorker.all).toHaveLength(2);
});

test("leyendo seguido, con páginas siempre en uso, el hilo también se renueva", async () => {
  let previous = await openPage(file, true);
  for (let page = 0; page < 130; page++) {
    const next = await openPage(file, true);
    previous.release();
    previous = next;
  }
  expect(FakeWorker.all.length).toBeGreaterThan(2);
  expect((await previous.resize(7, 14, true)).width).toBe(7);
});

test("en una pausa se libera el hilo, aunque haya páginas a la vista", async () => {
  vi.useFakeTimers();
  try {
    const shown = await openPage(file, true);
    for (let page = 0; page < 5; page++) (await openPage(file, false)).release();
    vi.advanceTimersByTime(1500);
    expect(FakeWorker.all[0]?.ended).toBe(false);
    vi.advanceTimersByTime(1000);
    expect(FakeWorker.all[0]?.ended).toBe(true);
    expect((await shown.resize(7, 14, true)).width).toBe(7);
  } finally {
    vi.useRealTimers();
  }
});

test("sin márgenes, todo se mide sobre lo que se ve", async () => {
  const image = await openPage(file, true, true);
  expect(image.size).toEqual([8, 10]);
  await image.resize(4, 5, true);
  await image.resize(4, 2, true, [2, 6]);
  const areas = FakeWorker.all[0]?.orders.flatMap((order) => (order.kind === "resize" ? [order.area] : []));
  expect(areas).toEqual([
    [1, 5, 8, 10],
    [1, 7, 8, 4],
  ]);
});

test("una página dañada avisa y no deja el hilo ocupado", async () => {
  for (let page = 0; page < 24; page++) await expect(openPage(new Blob([]), false)).rejects.toThrow("dañada");
  expect(FakeWorker.all[0]?.ended).toBe(true);
});
