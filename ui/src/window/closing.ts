// Lo que hay que hacer antes de que Kioku se cierre. Cada parte de la interfaz anota aquí lo suyo.
import { useEffect, useEffectEvent } from "react";

type Task = () => unknown;

/** Algo que se perdería al cerrar ahora. */
export interface Doubt {
  text: string;
  /** Nombre del botón que cierra igualmente. */
  leave: string;
  /** Otra salida, que no pierde nada. */
  keep?: { name: string; run: () => Promise<unknown> };
}

/** Más que de sobra para guardar. Si algo se atasca, no debe impedir que Kioku se cierre. */
const PATIENCE_MS = 3000;

const tasks = new Set<Task>();
const doubts = new Set<() => Doubt | null>();

function keepIn<T>(set: Set<T>, item: T) {
  set.add(item);
  return () => void set.delete(item);
}

/** Guarda lo pendiente antes de cerrar. Devuelve cómo dejar de hacerlo. */
export const beforeClosing = (task: Task) => keepIn(tasks, task);

/** Lo mismo, mientras un componente está a la vista. */
export function useBeforeClosing(task: Task) {
  const latest = useEffectEvent(task);
  useEffect(() => beforeClosing(() => latest()), []);
}

/** Pregunta antes de cerrar si `find` encuentra algo que se perdería. */
export function useClosingDoubt(find: () => Doubt | null) {
  const latest = useEffectEvent(find);
  useEffect(() => keepIn(doubts, () => latest()), []);
}

/** Lo que se perdería ahora mismo. */
export const currentDoubts = (): Doubt[] => [...doubts].flatMap((find) => find() ?? []);

/** Guarda todo a la vez. Nunca falla: cada parte ya cuenta sus errores mientras se usa Kioku. */
export async function finishTasks(patience = PATIENCE_MS) {
  const all = [...tasks].map(async (task) => task());
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([Promise.allSettled(all), new Promise((resolve) => (timer = setTimeout(resolve, patience)))]);
  clearTimeout(timer);
}
