import { useEffect, useState, useSyncExternalStore } from "react";

/** Minutos que se pueden elegir; 0 es sin límite. */
export const TIMER_MINUTES = [0, 15, 25, 45] as const;
export type TimerMinutes = (typeof TIMER_MINUTES)[number];

/** Lo que se añade cada vez que se pide un poco más. */
export const EXTRA_MINUTES = 5;

export interface Timer {
  /** Lo que se eligió, para señalarlo en la lista. */
  chosen: TimerMinutes;
  /** Con lo que se ha ido añadiendo. */
  minutes: number;
  end: number;
}

/** Añade un poco más: a lo que falta o, si ya ha terminado, desde ahora. */
export const extended = (timer: Timer, now: number): Timer => ({
  ...timer,
  minutes: timer.minutes + EXTRA_MINUTES,
  end: Math.max(timer.end, now) + EXTRA_MINUTES * 60_000,
});

/** Dura mientras Kioku está abierto, aunque se cambie de cómic. */
let timer: Timer | null = null;
const listeners = new Set<() => void>();

function change(next: Timer | null) {
  timer = next;
  for (const listener of listeners) listener();
}

export const setTimer = (minutes: TimerMinutes) =>
  change(minutes === 0 ? null : { chosen: minutes, minutes, end: Date.now() + minutes * 60_000 });

export const extendTimer = () => change(timer && extended(timer, Date.now()));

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
  return { chosen: current?.chosen ?? 0, minutes: current?.minutes ?? 0, left, finished: current !== null && left === 0 };
}
