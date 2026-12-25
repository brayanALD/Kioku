// Rueda y arrastre, comunes a la vista plana y al libro.
import { useEffect, useEffectEvent, useRef, type MouseEvent, type PointerEvent, type RefObject } from "react";
import { ZOOM_STEP, type Point } from "./zoom";

const WHEEL_PAUSE_MS = 250;
export const DRAG_START_PX = 5;

/** Zona pulsada: izquierda (-1), centro (0) o derecha (1). */
export type Zone = -1 | 0 | 1;
export type OnPress = (zone: Zone) => void;
/** Parte del ancho que ocupa cada lado. */
const SIDE = 0.35;

export function zoneAt(x: number, { left, width }: { left: number; width: number }): Zone {
  const at = (x - left) / width;
  return at < SIDE ? -1 : at > 1 - SIDE ? 1 : 0;
}

const zoneOf = (event: MouseEvent<HTMLElement>) => zoneAt(event.clientX, event.currentTarget.getBoundingClientRect());

/** Pulsar los lados pasa página; el centro, muestra u oculta los controles. */
export const pressHandlers = (moved: RefObject<boolean>, onPress: OnPress) => ({
  onMouseMove(event: MouseEvent<HTMLElement>) {
    event.currentTarget.dataset.zone = String(zoneOf(event));
  },
  onClick(event: MouseEvent<HTMLElement>) {
    if (!moved.current) onPress(zoneOf(event));
  },
});

/** Avanza (1) o retrocede (-1) una vista. */
export type OnTurn = (step: number, atEnd?: boolean) => void;
export type OnZoom = (factor: number, point: Point) => void;

/** Indica si aún queda página por ver hacia abajo (1) o hacia arriba (-1). */
export function canScroll(stage: HTMLElement, step: number): boolean {
  const left = step > 0 ? stage.scrollHeight - stage.clientHeight - stage.scrollTop : stage.scrollTop;
  return left > 2;
}

/** La rueda desplaza; en el borde, pasa página. Con Ctrl, o pellizcando, amplía. */
export function useWheel(ref: RefObject<HTMLElement | null>, onTurn: OnTurn, onZoom: OnZoom) {
  const lastWheel = useRef(0);
  const onWheel = useEffectEvent((event: WheelEvent) => {
    if (event.ctrlKey) {
      event.preventDefault();
      const factor = Math.min(Math.max(Math.exp(-event.deltaY / 400), 1 / ZOOM_STEP), ZOOM_STEP);
      onZoom(factor, { x: event.clientX, y: event.clientY });
      return;
    }
    if (event.deltaY === 0 || !ref.current) return;
    const step = Math.sign(event.deltaY);
    const quiet = event.timeStamp - lastWheel.current >= WHEEL_PAUSE_MS;
    if (canScroll(ref.current, step)) {
      lastWheel.current = event.timeStamp;
      return;
    }
    // Un gesto genera muchos eventos: cuenta como un solo paso.
    if (!quiet) return;
    lastWheel.current = event.timeStamp;
    onTurn(step, step < 0);
  });
  useEffect(() => {
    const stage = ref.current;
    if (!stage) return;
    const listener = (event: WheelEvent) => onWheel(event);
    stage.addEventListener("wheel", listener, { passive: false });
    return () => stage.removeEventListener("wheel", listener);
  }, [ref]);
}

/** Arrastrar con el ratón desplaza la página. `moved` distingue el arrastre del clic. */
export function useDragScroll() {
  const drag = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const moved = useRef(false);
  const end = () => {
    drag.current = null;
  };
  return {
    moved,
    handlers: {
      onPointerDown(event: PointerEvent<HTMLElement>) {
        moved.current = false;
        // Con el dedo ya se encarga el sistema de desplazar.
        if (event.pointerType !== "mouse" || event.button !== 0) return;
        const { scrollLeft: left, scrollTop: top } = event.currentTarget;
        drag.current = { x: event.clientX, y: event.clientY, left, top };
        event.currentTarget.setPointerCapture(event.pointerId);
      },
      onPointerMove(event: PointerEvent<HTMLElement>) {
        const start = drag.current;
        if (!start) return;
        const [dx, dy] = [event.clientX - start.x, event.clientY - start.y];
        moved.current ||= Math.hypot(dx, dy) > DRAG_START_PX;
        if (moved.current) {
          event.currentTarget.scrollTo({ left: start.left - dx, top: start.top - dy, behavior: "instant" });
        }
      },
      onPointerUp: end,
      onPointerCancel: end,
    },
  };
}
