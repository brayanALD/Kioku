import type { LucideIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

interface Props {
  icon: LucideIcon;
  label: string;
  primary?: boolean;
  disabled?: boolean;
  className?: string;
  items: { icon: LucideIcon; label: string; onSelect: () => void }[];
}

/** Botón que despliega unas pocas acciones. Se cierra al elegir, al salir o con Esc. */
export function Menu({ icon: Icon, label, primary = false, disabled = false, className = "", items }: Props) {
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
        title={label}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Icon />
        <span>{label}</span>
      </button>
      {open && (
        <div className="menu-items">
          {items.map(({ icon: ItemIcon, label: name, onSelect }, index) => (
            <button
              key={name}
              type="button"
              autoFocus={index === 0}
              onClick={() => {
                setOpen(false);
                onSelect();
              }}
            >
              <ItemIcon />
              {name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
