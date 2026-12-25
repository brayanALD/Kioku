import { BookOpen, FileDown, Hourglass } from "lucide-react";
import type { Drag } from "./engine";
import { t } from "./i18n";

interface Props {
  drag: Drag;
  /** Hay un cómic abierto: un solo archivo se abre en su lugar. */
  reading: boolean;
  /** Ya hay una importación en marcha: ahora no se puede empezar otra. */
  busy: boolean;
}

/** Suelto aquí, un archivo se abre si se está leyendo; en la biblioteca, se añade. */
export const opensOnDrop = (drag: Drag, reading: boolean) => reading && drag.single;

/** Dice qué pasará al soltar lo que se arrastra. */
export function DropTarget({ drag, reading, busy }: Props) {
  const [Icon, title, note] = opensOnDrop(drag, reading)
    ? ([BookOpen, t.library.drop.read, null] as const)
    : busy
      ? ([Hourglass, t.library.drop.busy, t.library.drop.busyText] as const)
      : ([FileDown, t.library.drop.add, t.library.drop.addText] as const);
  return (
    <div className="drop-target" role="status">
      <div className="surface">
        <Icon />
        <strong>{title}</strong>
        {note && <span>{note}</span>}
      </div>
    </div>
  );
}
