import { Check, Minus } from "lucide-react";
import { t } from "../i18n";
import type { Picker } from "./selection";

interface Props {
  name: string;
  picker: Picker;
  items: readonly (readonly number[])[];
  index: number;
}

/** Casilla para elegir un elemento sin abrirlo. Con el teclado se usa Espacio. */
export function PickBox({ name, picker, items, index }: Props) {
  const item = items[index] ?? [];
  const chosen = picker.coverage(item);
  return (
    <button
      className="pick"
      role="checkbox"
      aria-checked={chosen === "some" ? "mixed" : chosen === "all"}
      aria-label={t.library.pick(name)}
      title={t.library.pickHint}
      tabIndex={-1}
      onClick={(event) => (event.shiftKey ? picker.extend(items, index) : picker.toggle(item))}
    >
      {chosen === "some" ? <Minus /> : <Check />}
    </button>
  );
}
