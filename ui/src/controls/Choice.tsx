import type { LucideIcon } from "lucide-react";

type Option<T extends string> = readonly [value: T, name: string, icon?: LucideIcon];

interface Props<T extends string> {
  label: string;
  value: T;
  options: readonly Option<T>[];
  onChange: (value: T) => void;
}

/** Grupo de botones donde siempre hay una opción elegida. */
export function Choice<T extends string>({ label, value, options, onChange }: Props<T>) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map(([option, name, Icon]) => (
        <button key={option} type="button" aria-pressed={option === value} title={Icon && name} onClick={() => onChange(option)}>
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
