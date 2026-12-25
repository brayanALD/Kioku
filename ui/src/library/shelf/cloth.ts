// Color de la tapa y del lomo de cada cómic, sacado de su portada. Se calcula una vez y se guarda.
import { useEffect, useSyncExternalStore } from "react";
import { coverUrl, type Comic } from "../../engine";
import type { Color } from "../../reader/book/renderer";
import { parseHex, toHex } from "../../theme/color";
import { beforeClosing } from "../../window/closing";
import { clothColor, PLAIN } from "./tone";

const STORAGE_KEY = "kioku.cloths";
const SAVE_MS = 1000;
/** Portadas que se miran a la vez. */
const MAX_LOOKING = 3;
/** La portada se mira en pequeño: basta para saber de qué color es. */
const [WIDTH, HEIGHT] = [24, 36];
type Volume = Pick<Comic, "id" | "pageCount">;

/** Si el archivo cambia por otro, casi siempre cambia su número de páginas. */
const keyOf = ({ id, pageCount }: Volume) => `${id}-${pageCount}`;

function load(): Map<string, Color> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}");
    return new Map(
      Object.entries(saved ?? {}).flatMap(([key, hex]) =>
        /^#[0-9a-f]{6}$/.test(String(hex)) ? [[key, parseHex(String(hex)).map((value) => value / 255) as unknown as Color]] : [],
      ),
    );
  } catch {
    // Un valor ilegible equivale a no haberlos calculado.
    return new Map();
  }
}

const known = load();
const listeners = new Map<string, Set<() => void>>();
const waiting: Volume[] = [];
let looking = 0;
let saving: ReturnType<typeof setTimeout> | undefined;

function keep(key: string, color: Color) {
  known.set(key, color);
  for (const listener of listeners.get(key) ?? []) listener();
  clearTimeout(saving);
  saving = setTimeout(save, SAVE_MS);
}

function save() {
  clearTimeout(saving);
  if (saving === undefined) return;
  saving = undefined;
  const colors = [...known].map(([name, [r, g, b]]) => [name, toHex([r * 255, g * 255, b * 255])]);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(colors)));
}
beforeClosing(save);

async function look() {
  // Primero lo último pedido, que es lo que se está viendo.
  const volume = waiting.pop();
  if (!volume || looking >= MAX_LOOKING) return void (volume && waiting.push(volume));
  const key = keyOf(volume);
  if (known.has(key) || !listeners.get(key)?.size) return look();
  looking += 1;
  try {
    const response = await fetch(coverUrl(volume));
    if (!response.ok) throw new Error();
    const image = await createImageBitmap(await response.blob(), { resizeWidth: WIDTH, resizeHeight: HEIGHT });
    const context = new OffscreenCanvas(WIDTH, HEIGHT).getContext("2d", { willReadFrequently: true });
    context?.drawImage(image, 0, 0);
    image.close();
    if (context) keep(key, clothColor(context.getImageData(0, 0, WIDTH, HEIGHT).data));
  } catch {
    // Sin portada, el lomo se queda con el color de siempre; se intentará otra vez al reabrir.
  }
  looking -= 1;
  void look();
}

/** Color de un cómic. Mientras no se conoce es uno corriente, y luego cambia solo. */
export function useCloth(volume: Volume | null): Color {
  const key = volume && keyOf(volume);
  const color = useSyncExternalStore(
    (listener) => {
      if (key === null) return () => undefined;
      const own = listeners.get(key) ?? new Set();
      listeners.set(key, own.add(listener));
      return () => {
        own.delete(listener);
        if (own.size === 0) listeners.delete(key);
      };
    },
    () => (key === null ? PLAIN : (known.get(key) ?? PLAIN)),
  );
  useEffect(() => {
    if (!volume || key === null || known.has(key)) return;
    waiting.push(volume);
    void look();
  }, [key]);
  return color;
}

export const css = (color: Color, light = 1) =>
  `rgb(${color.map((value) => Math.round(Math.min(value * light, 1) * 255)).join(" ")})`;
