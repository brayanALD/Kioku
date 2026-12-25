import { useCallback, useEffect, useRef, useState, type MouseEvent } from "react";

/** Franja de arriba y de abajo que muestra los controles al leer sin distracciones. */
const EDGE_PX = 90;

/**
 * Muestra los controles flotantes y el puntero al haber actividad, y los oculta tras
 * `hideAfter` segundos. Con `when` en "edges" solo salen al acercarse a un borde.
 */
export function useActivity(when: "move" | "edges", hideAfter: number) {
  const [controls, setControls] = useState(true);
  const [pointer, setPointer] = useState(true);
  const timer = useRef<number>(undefined);

  const wake = useCallback(
    (withControls: boolean, stay = false) => {
      setPointer(true);
      if (withControls) setControls(true);
      window.clearTimeout(timer.current);
      if (stay) return;
      timer.current = window.setTimeout(() => {
        setControls(false);
        setPointer(false);
      }, hideAfter * 1000);
    },
    [hideAfter],
  );
  const show = useCallback(() => wake(true), [wake]);
  // Al cambiar de ajuste se ven un momento: así se nota qué cambió.
  useEffect(() => {
    show();
    return () => window.clearTimeout(timer.current);
  }, [show, when]);

  function onMouseMove({ clientY, target, currentTarget }: MouseEvent<HTMLElement>) {
    const overControls = target instanceof Element && target.closest(".bars") !== null;
    const nearEdge = clientY < EDGE_PX || clientY > currentTarget.clientHeight - EDGE_PX;
    wake(when === "move" || nearEdge || overControls, overControls);
  }
  const toggle = () => (controls ? setControls(false) : show());
  return { controls, pointer, show, toggle, onMouseMove };
}
