import type { Area } from "../pageShape";
import { within, type Mark } from "./text";

/** Texto encontrado, resaltado sobre su página. */
export function Marks({ marks, page, drawn }: { marks: readonly Mark[]; page: number; drawn: Area }) {
  return marks
    .filter((mark) => mark.page === page)
    .map(({ area, current }, index) => {
      const { x, y, width, height } = within(area, drawn);
      return (
        <span
          key={index}
          className={current ? "found current" : "found"}
          aria-hidden="true"
          style={{ left: `${x * 100}%`, top: `${y * 100}%`, width: `${width * 100}%`, height: `${height * 100}%` }}
        />
      );
    });
}
