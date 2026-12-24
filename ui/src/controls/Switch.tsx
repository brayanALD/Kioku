import { useId, type ReactNode } from "react";

interface Props {
  label: ReactNode;
  hint?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  className?: string;
}

/** Interruptor con su texto al lado. */
export function Switch({ label, hint, checked, onChange, className = "switch-row" }: Props) {
  const id = useId();
  return (
    <div className={className}>
      <span id={id}>
        {label}
        {hint && <small>{hint}</small>}
      </span>
      <button
        type="button"
        className="switch"
        role="switch"
        aria-checked={checked}
        aria-labelledby={id}
        onClick={() => onChange(!checked)}
      />
    </div>
  );
}
