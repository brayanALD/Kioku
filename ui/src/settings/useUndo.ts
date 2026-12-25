import { useEffect, useRef, useState } from "react";
import type { Preferences } from "../engine";
import { onStored } from "../stored";
import { readPreferences, UNDOABLE, writePreferences } from "./data/preferences";
import { reloadSettings } from "./store";
import { difference, nothingToUndo, remember, takeBack, type Undo } from "./undo";

const read = () => readPreferences(localStorage, UNDOABLE);

/** Los ajustes que se guardan juntos se comparan por dentro, para distinguir uno de otro. */
function open(saved: Preferences): object {
  return Object.fromEntries(
    Object.entries(saved).map(([key, text]) => {
      try {
        return [key, JSON.parse(text) as unknown];
      } catch {
        return [key, text];
      }
    }),
  );
}

/** Deshace cualquier cambio hecho en Configuración, se guarde donde se guarde. */
export function useUndo() {
  const [undo, setUndo] = useState<Undo<Preferences>>(nothingToUndo);
  const before = useRef<Preferences | null>(null);
  before.current ??= read();

  useEffect(
    () =>
      onStored(() => {
        const now = read();
        const old = before.current ?? now;
        const what = difference(open(old), open(now)) || difference(open(now), open(old));
        if (what === "") return;
        before.current = now;
        setUndo((current) => remember(current, old, what, performance.now()));
      }),
    [],
  );

  function goBack() {
    const last = takeBack(undo);
    if (!last) return;
    setUndo(last.undo);
    before.current = last.value;
    writePreferences(localStorage, last.value, UNDOABLE);
    reloadSettings();
  }

  /** Lo de ahora pasa a ser el punto de partida, por ejemplo tras recuperar una copia. */
  function forget() {
    before.current = read();
    setUndo(nothingToUndo);
  }

  return { canUndo: undo.steps.length > 0, goBack, forget };
}
