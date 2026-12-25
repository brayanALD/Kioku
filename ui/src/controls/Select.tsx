import { ChevronDown } from "lucide-react";
import type { ReactNode } from "react";

interface Props<T extends string> {
  label: string;
  value: T;
  title?: string;
  onChange: (value: T) => void;
  /** Elementos `option`. */
  children: ReactNode;
}

/** Lista desplegable de Windows, con el aspecto de los demás controles. */
export function Select<T extends string>({ label, value, title, onChange, children }: Props<T>) {
  return (
    <span className="select-frame">
      <select
        className="select"
        aria-label={label}
        title={title}
        value={value}
        onChange={(event) => onChange(event.target.value as T)}
      >
        {children}
      </select>
      <ChevronDown aria-hidden="true" />
    </span>
  );
}
