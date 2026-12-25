import { useEffect, useEffectEvent } from "react";

const TYPING = "input:not([type=range], [type=checkbox], [type=radio]), textarea, select, [contenteditable]";

/** El teclado está escribiendo en un campo: sus teclas no son atajos. */
export const isTyping = (target: EventTarget | null) => target instanceof Element && target.matches(TYPING);

/** Paso que pide una tecla: atrás (-1), adelante (1) o ninguno. */
export function stepOfKey(event: Pick<KeyboardEvent, "key" | "altKey" | "ctrlKey" | "metaKey" | "shiftKey">): -1 | 1 | null {
  if (event.key === "BrowserBack") return -1;
  if (event.key === "BrowserForward") return 1;
  if (event.ctrlKey || event.metaKey || event.shiftKey) return null;
  if (event.altKey) return event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : null;
  return event.key === "Backspace" ? -1 : null;
}

interface Options {
  onStep: (step: -1 | 1) => void;
  /** Esc que nadie ha usado: ningún diálogo, menú ni campo estaba abierto. */
  onEscape?: () => void;
  /** Teclas que ya tienen otro uso, elegido por la persona. */
  isTaken?: (key: string) => boolean;
}

/** Atrás y Adelante con Alt + flechas, Retroceso, las teclas del navegador y el ratón. */
export function useSteps({ onStep, onEscape, isTaken }: Options) {
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || document.querySelector("dialog[open]")) return;
    if (event.key === "Escape") {
      if (!onEscape) return;
      event.preventDefault();
      onEscape();
      return;
    }
    const step = stepOfKey(event);
    if (!step || (event.key === "Backspace" && (isTyping(event.target) || isTaken?.(event.key)))) return;
    event.preventDefault();
    if (!event.repeat) onStep(step);
  });
  const onMouse = useEffectEvent((event: MouseEvent) => {
    const step = { 3: -1, 4: 1 }[event.button] as -1 | 1 | undefined;
    if (!step) return;
    event.preventDefault();
    if (event.type === "mouseup" && !document.querySelector("dialog[open]")) onStep(step);
  });
  useEffect(() => {
    const key = (event: KeyboardEvent) => onKey(event);
    const mouse = (event: MouseEvent) => onMouse(event);
    window.addEventListener("keydown", key);
    window.addEventListener("mousedown", mouse);
    window.addEventListener("mouseup", mouse);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("mousedown", mouse);
      window.removeEventListener("mouseup", mouse);
    };
  }, []);
}
