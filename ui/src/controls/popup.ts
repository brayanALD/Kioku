// Lo que comparten los menús y los paneles que se despliegan.
import { useEffect, useLayoutEffect, useState, type KeyboardEvent, type RefObject } from "react";

/** Aire que queda siempre entre un menú y el borde de la ventana. */
const MARGIN = 12;

/** Cuánto hay que apartar, en horizontal, algo que se sale de la ventana. */
export function shiftInside(left: number, right: number, width: number): number {
  const over = Math.max(right + MARGIN - width, 0);
  return left - over < MARGIN ? MARGIN - left : -over || 0;
}

/** Un menú abierto cerca de un borde se aparta lo justo para verse entero. */
export function useInsideWindow(popup: RefObject<HTMLElement | null>, open: boolean) {
  useLayoutEffect(() => {
    const element = popup.current;
    if (!open || !element) return;
    const place = () => {
      element.style.translate = "";
      const { left, right } = element.getBoundingClientRect();
      const shift = shiftInside(left, right, window.innerWidth);
      if (shift !== 0) element.style.translate = `${shift}px 0`;
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [popup, open]);
}

/** Recorre los botones de un grupo con las flechas, Inicio y Fin. */
export function moveFocus(event: KeyboardEvent<HTMLElement>) {
  const { key, currentTarget } = event;
  if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(key)) return;
  const buttons = [...currentTarget.querySelectorAll<HTMLElement>("button:not(:disabled)")];
  const at = buttons.indexOf(document.activeElement as HTMLElement);
  if (at < 0) return;
  event.preventDefault();
  event.stopPropagation();
  const next = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: -1 }[key] ?? at;
  buttons.at(next % buttons.length)?.focus();
}

/** Al cerrarse un panel, el teclado vuelve a donde estaba al abrirlo. */
export function useReturnFocus() {
  // Se anota al dibujar: en cuanto aparece, el panel puede tomar el foco.
  const [before] = useState(() => document.activeElement);
  useEffect(
    () => () => {
      // Si mientras tanto se ha ido a otro sitio, allí se queda.
      if (document.activeElement !== document.body) return;
      if (before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true });
    },
    [before],
  );
}
