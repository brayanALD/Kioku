import { useEffect, useState, useSyncExternalStore } from "react";

/** Minutos que se pueden elegir; 0 es sin límite. */
export const TIMER_MINUTES = [0, 15, 25, 45] as const;
export type TimerMinutes = (typeof TIMER_MINUTES)[number];

/** Dura mientras Kioku está abierto, aunque se cambie de cómic. */
let timer: { minutes: TimerMinutes; end: number } | null = null;
const listeners = new Set<() => void>();

export function setTimer(minutes: TimerMinutes) {
  timer = minutes === 0 ? null : { minutes, end: Date.now() + minutes * 60_000 };
  for (const listener of listeners) listener();
}

/** Minutos que faltan, redondeados hacia arriba: nunca se lee "0" antes de tiempo. */
export const minutesLeft = (end: number, now: number) => Math.max(0, Math.ceil((end - now) / 60_000));

export function useTimer() {
  const current = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => timer,
  );
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!current) return;
    setNow(Date.now());
    // Cada minuto y justo al final: no hace falta mirar más a menudo.
    const next = () => {
      const left = current.end - Date.now();
      return left <= 0 ? null : left % 60_000 || 60_000;
    };
    let id = 0;
    const wait = () => {
      const delay = next();
      if (delay !== null) id = window.setTimeout(() => (setNow(Date.now()), wait()), delay + 5);
    };
    wait();
    return () => window.clearTimeout(id);
  }, [current]);
  const left = current ? minutesLeft(current.end, now) : 0;
  return { minutes: current?.minutes ?? 0, left, finished: current !== null && left === 0 };
}
