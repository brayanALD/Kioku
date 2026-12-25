import { Check, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

interface Item {
  icon: LucideIcon;
  label: string;
  /** En una lista de opciones, si es la elegida. */
  checked?: boolean;
  disabled?: boolean;
  onSelect: () => void;
}

interface Props {
  icon?: LucideIcon;
  label: string;
  title?: string;
  primary?: boolean;
  disabled?: boolean;
  className?: string;
  items: Item[];
}

/** Botón que despliega unas pocas acciones. Se cierra al elegir, al salir o con Esc. */
export function Menu({ icon: Icon, label, title = label, primary = false, disabled = false, className = "", items }: Props) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    window.addEventListener("pointerdown", close);
    return () => window.removeEventListener("pointerdown", close);
  }, [open]);
  return (
    <div
      ref={root}
      className={`menu ${className}`}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !open) return;
        event.stopPropagation();
        setOpen(false);
        root.current?.querySelector("button")?.focus();
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <button
        type="button"
        className={primary ? "button primary" : "button"}
        disabled={disabled}
        title={title}
        aria-label={title === label ? undefined : `${title}: ${label}`}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {Icon && <Icon />}
        <span>{label}</span>
      </button>
      {open && (
        <div className="menu-items">
          {items.map(({ icon: ItemIcon, label: name, checked, disabled: unavailable, onSelect }, index) => (
            <button
              key={name}
              type="button"
              autoFocus={checked ?? index === 0}
              aria-pressed={checked}
              disabled={unavailable}
              onClick={() => {
                setOpen(false);
                onSelect();
              }}
            >
              <ItemIcon />
              {name}
              {checked && <Check className="menu-check" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
