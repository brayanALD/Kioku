import { useEffect, useEffectEvent, useState } from "react";
import { t } from "../i18n";
import { ACTION_GROUPS, actionFor, keyName, keyOf, type Action, type Shortcuts } from "./shortcuts";

interface Props {
  shortcuts: Shortcuts;
  onAssign: (action: Action, key: string) => void;
  onRestore: () => void;
}

export function ShortcutList({ shortcuts, onAssign, onRestore }: Props) {
  const [waiting, setWaiting] = useState<Action | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const text = t.reader.shortcuts;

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
        ? text.noLonger(keyName(key), text.actions[previous])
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
      <p>{text.hint}</p>
      {notice && <p role="status">{notice}</p>}
      <div className="shortcut-groups">
        {ACTION_GROUPS.map(([name, actions]) => (
          <section key={name} className="shortcut-group">
            <h3>{text.groups[name]}</h3>
            <ul className="shortcuts">
              {actions.map((action) => {
                const keys = shortcuts[action].map(keyName).join(text.or) || text.noKey;
                return (
                  <li key={action}>
                    <span>{text.actions[action]}</span>
                    <button
                      className="button"
                      aria-label={text.change(text.actions[action], keys)}
                      aria-pressed={waiting === action}
                      onClick={() => setWaiting(action)}
                    >
                      {waiting === action ? text.press : keys}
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
          setNotice(text.restored);
        }}
      >
        {text.restore}
      </button>
    </div>
  );
}
