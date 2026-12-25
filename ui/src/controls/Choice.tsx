import type { LucideIcon } from "lucide-react";
import type { KeyboardEvent } from "react";

type Option<T extends string> = readonly [value: T, name: string, icon?: LucideIcon];

interface Props<T extends string> {
  label: string;
  value: T;
  options: readonly Option<T>[];
  onChange: (value: T) => void;
}

const STEPS: Record<string, -1 | 1> = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 };

/** Grupo donde siempre hay una opción elegida. Es una sola parada de Tab; dentro, las flechas eligen. */
export function Choice<T extends string>({ label, value, options, onChange }: Props<T>) {
  const current = options.findIndex(([option]) => option === value);
  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    const step = STEPS[event.key];
    if (!step || event.altKey) return;
    // En el lector, las flechas sueltas pasan página.
    event.preventDefault();
    event.stopPropagation();
    const index = (current + step + options.length) % options.length;
    const next = options[index];
    if (!next) return;
    onChange(next[0]);
    event.currentTarget.querySelectorAll("button")[index]?.focus();
  }
  return (
    <div className="segmented" role="radiogroup" aria-label={label} onKeyDown={onKeyDown}>
      {options.map(([option, name, Icon], index) => (
        <button
          key={option}
          type="button"
          role="radio"
          aria-checked={option === value}
          tabIndex={index === Math.max(current, 0) ? 0 : -1}
          title={Icon && name}
          onClick={() => onChange(option)}
        >
          {Icon ? (
            <>
              <Icon />
              <span>{name}</span>
            </>
          ) : (
            name
          )}
        </button>
      ))}
    </div>
  );
}
