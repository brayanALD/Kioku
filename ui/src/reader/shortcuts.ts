import { useCallback, useMemo } from "react";
import { t, type Messages } from "../i18n";
import { store, useStored } from "../stored";

/** Teclas iniciales de cada acción del lector. Sus nombres están en `t.reader.shortcuts`. */
const DEFAULTS = {
  right: ["ArrowRight"],
  left: ["ArrowLeft"],
  next: ["PageDown"],
  previous: ["PageUp"],
  forward: [" "],
  backward: ["Shift+ "],
  down: ["ArrowDown"],
  up: ["ArrowUp"],
  first: ["Home"],
  last: ["End"],
  zoomIn: ["+", "="],
  zoomOut: ["-"],
  zoomReset: ["0"],
  loupe: ["z"],
  fit: ["a"],
  doublePage: ["d"],
  book: ["l"],
  lightNeutral: ["1"],
  lightDay: ["2"],
  lightNight: ["3"],
  lightLamp: ["4"],
  lightOil: ["5"],
  lightCandle: ["6"],
  lightFire: ["7"],
  strip: ["w"],
  direction: ["m"],
  trim: ["r"],
  panels: ["v"],
  bookmark: ["b"],
  pages: ["p"],
  goTo: ["g"],
  nextVolume: ["Shift+PageDown"],
  previousVolume: ["Shift+PageUp"],
  focus: ["s"],
  fullscreen: ["f", "F11"],
} satisfies Record<string, string[]>;

export type Action = keyof typeof DEFAULTS;
export type Shortcuts = Record<Action, string[]>;

export const ACTION_IDS = Object.keys(DEFAULTS) as Action[];

/** Cómo se reparten en la lista de atajos. */
export const ACTION_GROUPS: readonly (readonly [name: keyof Messages["reader"]["shortcuts"]["groups"], actions: readonly Action[]])[] = [
  ["pages", ["right", "left", "next", "previous", "forward", "backward", "down", "up", "first", "last", "goTo"]],
  ["look", ["doublePage", "book", "strip", "direction", "fit", "trim", "zoomIn", "zoomOut", "zoomReset", "loupe", "panels"]],
  ["comic", ["bookmark", "pages", "nextVolume", "previousVolume", "focus", "fullscreen"]],
  ["light", ["lightNeutral", "lightDay", "lightNight", "lightLamp", "lightOil", "lightCandle", "lightFire"]],
];

/** Teclas que no se pueden asignar: salir, moverse entre botones y modificadoras. */
const RESERVED = ["Escape", "Tab", "Enter", "Shift", "Control", "Alt", "AltGraph", "Meta", "CapsLock", "Dead", "Unidentified", "Process"];

/** Nombre estable de la tecla pulsada, o `null` si no puede ser un atajo. */
export function keyOf(event: KeyboardEvent): string | null {
  const altGraph = event.getModifierState("AltGraph");
  if (((event.ctrlKey || event.altKey) && !altGraph) || event.metaKey) return null;
  if (RESERVED.includes(event.key)) return null;
  // Mayúsculas ya cambia símbolos como "+"; solo se anota en el resto de teclas.
  if (event.key.length === 1 && event.key !== " ") return event.key.toLowerCase();
  return event.shiftKey ? `Shift+${event.key}` : event.key;
}

export function keyName(key: string): string {
  const shifted = key.startsWith("Shift+");
  const base = shifted ? key.slice("Shift+".length) : key;
  const name = t.reader.shortcuts.keys[base] ?? (base.length === 1 ? base.toUpperCase() : base);
  return shifted ? t.reader.shortcuts.shift(name) : name;
}

/** Nombre de un botón seguido de la tecla que hace lo mismo, si tiene. */
export function withKey(name: string, shortcuts: Shortcuts, action: Action): string {
  const key = shortcuts[action][0];
  return key === undefined ? name : `${name} (${keyName(key)})`;
}

export function actionFor(shortcuts: Shortcuts, key: string): Action | undefined {
  return ACTION_IDS.find((action) => shortcuts[action].includes(key));
}

const STORAGE_KEY = "kioku.shortcuts";

/** Lee lo guardado. Las acciones ausentes o dañadas usan sus teclas iniciales. */
export function readShortcuts(text: string | null): Shortcuts {
  let saved: Partial<Record<Action, unknown>> = {};
  try {
    saved = JSON.parse(text ?? "{}") ?? {};
  } catch {
    // Un valor ilegible equivale a no haber cambiado nada.
  }
  const own = new Map(
    ACTION_IDS.flatMap((action) => {
      const keys = saved[action];
      return Array.isArray(keys) ? [[action, keys.filter((key) => typeof key === "string")] as const] : [];
    }),
  );
  // Una acción añadida después no le quita la tecla a la que ya la usaba.
  const taken = new Set([...own.values()].flat());
  const shortcuts: Shortcuts = { ...DEFAULTS };
  for (const action of ACTION_IDS) {
    shortcuts[action] = own.get(action) ?? DEFAULTS[action].filter((key) => !taken.has(key));
  }
  return shortcuts;
}

export const loadShortcuts = () => readShortcuts(localStorage.getItem(STORAGE_KEY));

export function useShortcuts() {
  const saved = useStored(STORAGE_KEY);
  const shortcuts = useMemo(() => readShortcuts(saved), [saved]);

  /** Asigna una tecla. Si la usaba otra acción, esa se queda sin ella. */
  const assign = useCallback(
    (action: Action, key: string) => {
      const next = { ...shortcuts };
      for (const other of ACTION_IDS) next[other] = shortcuts[other].filter((used) => used !== key);
      next[action] = [key];
      store(STORAGE_KEY, JSON.stringify(next));
    },
    [shortcuts],
  );
  const restore = useCallback(() => store(STORAGE_KEY, null), []);

  return { shortcuts, assign, restore };
}
