import { useEffect, useEffectEvent, useState } from "react";
import { ACTION_GROUPS, ACTIONS, actionFor, keyName, keyOf, type Action, type Shortcuts } from "./shortcuts";

interface Props {
  shortcuts: Shortcuts;
  onAssign: (action: Action, key: string) => void;
  onRestore: () => void;
}

export function ShortcutList({ shortcuts, onAssign, onRestore }: Props) {
  const [waiting, setWaiting] = useState<Action | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const capture = useEffectEvent((event: KeyboardEvent) => {
    if (!waiting) return;
    // La tecla elegida no debe ejecutar además su acción actual.
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.key === "Escape") return setWaiting(null);
    const key = keyOf(event);
    if (!key) return;
    const previous = actionFor(shortcuts, key);
    setNotice(
      previous && previous !== waiting
        ? `${keyName(key)} ya no se usa para «${ACTIONS[previous]}».`
        : null,
    );
    onAssign(waiting, key);
    setWaiting(null);
  });
  useEffect(() => {
    const listener = (event: KeyboardEvent) => capture(event);
    window.addEventListener("keydown", listener, { capture: true });
    return () => window.removeEventListener("keydown", listener, { capture: true });
  }, []);

  return (
    <div className="panel-body">
      <p>Pulsa un atajo para cambiarlo. Esc siempre sirve para salir.</p>
      {notice && <p role="status">{notice}</p>}
      <div className="shortcut-groups">
        {ACTION_GROUPS.map(([name, actions]) => (
          <section key={name} className="shortcut-group">
            <h3>{name}</h3>
            <ul className="shortcuts">
              {actions.map((action) => {
                const keys = shortcuts[action].map(keyName).join(" o ") || "Sin atajo";
                return (
                  <li key={action}>
                    <span>{ACTIONS[action]}</span>
                    <button
                      className="button"
                      aria-label={`${ACTIONS[action]}: ${keys}. Cambiar el atajo`}
                      aria-pressed={waiting === action}
                      onClick={() => setWaiting(action)}
                    >
                      {waiting === action ? "Pulsa una tecla…" : keys}
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
      <button
        className="button"
        onClick={() => {
          setWaiting(null);
          onRestore();
          setNotice("Atajos iniciales restaurados.");
        }}
      >
        Restaurar los atajos
      </button>
    </div>
  );
}
