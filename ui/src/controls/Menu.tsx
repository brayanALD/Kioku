import { Check, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { moveFocus, useInsideWindow } from "./popup";

interface Item {
  icon: LucideIcon;
  label: string;
  /** Tecla que hace lo mismo. */
  keys?: string;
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
  const list = useRef<HTMLDivElement>(null);
  useInsideWindow(list, open);
  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    window.addEventListener("pointerdown", close);
    return () => window.removeEventListener("pointerdown", close);
  }, [open]);
  function shut() {
    setOpen(false);
    root.current?.querySelector("button")?.focus();
  }
  return (
    <div
      ref={root}
      className={`menu ${className}`}
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) {
          event.stopPropagation();
          shut();
        } else if (event.key === "ArrowDown" && !open) {
          event.preventDefault();
          event.stopPropagation();
          setOpen(true);
        }
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <button
        type="button"
        className={primary ? "button primary" : "button"}
        disabled={disabled}
        // Con poco sitio, el botón es solo un icono: aquí se lee también lo elegido.
        title={title === label ? title : `${title}: ${label}`}
        aria-label={title === label ? undefined : `${title}: ${label}`}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {Icon && <Icon />}
        <span>{label}</span>
      </button>
      {open && (
        <div ref={list} className="menu-items" onKeyDown={moveFocus}>
          {items.map(({ icon: ItemIcon, label: name, keys, checked, disabled: unavailable, onSelect }, index) => (
            <button
              key={name}
              type="button"
              autoFocus={checked ?? index === 0}
              aria-pressed={checked}
              disabled={unavailable}
              onClick={(event) => {
                // Con el ratón, el foco no se queda en el botón: en el lector, Espacio lo volvería a pulsar.
                if (event.detail === 0) shut();
                else setOpen(false);
                onSelect();
              }}
            >
              <ItemIcon />
              <span>{name}</span>
              {checked && <Check className="menu-check" />}
              {keys && <kbd>{keys}</kbd>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
