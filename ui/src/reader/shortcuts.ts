import { useCallback, useMemo } from "react";
import { store, useStored } from "../stored";

/** Acciones del lector que se pueden asignar a teclas, con su nombre visible. */
export const ACTIONS = {
  right: "Pasar hacia la derecha",
  left: "Pasar hacia la izquierda",
  next: "Página siguiente",
  previous: "Página anterior",
  forward: "Bajar y, al final, avanzar",
  backward: "Subir y, al principio, retroceder",
  down: "Desplazar hacia abajo",
  up: "Desplazar hacia arriba",
  first: "Primera página",
  last: "Última página",
  zoomIn: "Acercar",
  zoomOut: "Alejar",
  zoomReset: "Quitar el zoom",
  loupe: "Lupa: mantener pulsada, o pulsar para fijarla",
  fit: "Cambiar el ajuste de página",
  doublePage: "Una o dos páginas",
  book: "Modo libro",
  lightNeutral: "Luz neutra",
  lightDay: "Luz de día",
  lightNight: "Luz de noche",
  lightLamp: "Lámpara",
  lightOil: "Quinqué",
  lightCandle: "Vela",
  lightFire: "Chimenea",
  strip: "Vista vertical",
  direction: "Modo manga",
  trim: "Quitar los márgenes vacíos",
  panels: "Leer viñeta a viñeta",
  bookmark: "Poner o quitar marcador",
  pages: "Panel de páginas",
  goTo: "Ir a una página",
  nextVolume: "Tomo siguiente",
  previousVolume: "Tomo anterior",
  focus: "Leer sin distracciones",
  fullscreen: "Pantalla completa",
} as const;

export type Action = keyof typeof ACTIONS;
export type Shortcuts = Record<Action, string[]>;

export const ACTION_IDS = Object.keys(ACTIONS) as Action[];

/** Cómo se reparten en la lista de atajos. */
export const ACTION_GROUPS: readonly (readonly [name: string, actions: readonly Action[]])[] = [
  ["Pasar páginas", ["right", "left", "next", "previous", "forward", "backward", "down", "up", "first", "last", "goTo"]],
  ["Cómo se ve", ["doublePage", "book", "strip", "direction", "fit", "trim", "zoomIn", "zoomOut", "zoomReset", "loupe", "panels"]],
  ["Cómic y ventana", ["bookmark", "pages", "nextVolume", "previousVolume", "focus", "fullscreen"]],
  [
    "Luz del modo libro",
    ["lightNeutral", "lightDay", "lightNight", "lightLamp", "lightOil", "lightCandle", "lightFire"],
  ],
];

const DEFAULTS: Shortcuts = {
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
};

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

const KEY_NAMES: Record<string, string> = {
  " ": "Espacio",
  ArrowRight: "→",
  ArrowLeft: "←",
  ArrowUp: "↑",
  ArrowDown: "↓",
  PageDown: "Av Pág",
  PageUp: "Re Pág",
  Home: "Inicio",
  End: "Fin",
  Insert: "Insert",
  Delete: "Supr",
  Backspace: "Retroceso",
};

export function keyName(key: string): string {
  const shifted = key.startsWith("Shift+");
  const base = shifted ? key.slice("Shift+".length) : key;
  const name = KEY_NAMES[base] ?? (base.length === 1 ? base.toUpperCase() : base);
  return shifted ? `Mayús + ${name}` : name;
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
  const shortcuts = { ...DEFAULTS };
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
