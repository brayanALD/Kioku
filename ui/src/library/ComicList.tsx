import type { RefObject } from "react";
import type { Comic } from "../engine";
import { isFinished, readingDay, readingStatus } from "./collection";
import { Cover } from "./Cover";
import type { Group } from "./places";
import { VirtualGrid, type View } from "./VirtualGrid";

interface ComicListProps {
  comics: Comic[];
  view: View;
  /** Añade el día de la última lectura. */
  showDay: boolean;
  selectedId: number | null;
  onOpen: (id: number) => void;
  onDetails: (id: number) => void;
  scrollOffset: RefObject<number>;
  restartKey?: string;
}

export function ComicList(props: ComicListProps) {
  const { comics, view, showDay, selectedId, onOpen, onDetails, scrollOffset, restartKey } = props;
  return (
    <VirtualGrid
      items={comics}
      itemKey={(comic) => comic.id}
      isSelected={(comic) => comic.id === selectedId}
      view={view}
      scrollOffset={scrollOffset}
      restartKey={restartKey}
      render={(comic, tabIndex) => {
        const day = showDay ? readingDay(comic) : null;
        return (
          <>
            <button
              className="comic-open"
              title={comic.title}
              tabIndex={tabIndex}
              onClick={() => onOpen(comic.id)}
              // También con la tecla de menú: así los detalles no son otra parada de Tab.
              onContextMenu={(event) => {
                event.preventDefault();
                onDetails(comic.id);
              }}
            >
              <Cover comic={comic} />
              <span className="comic-text">
                <span className="comic-title">{comic.title}</span>
                <span className="comic-status">{[readingStatus(comic), day].filter(Boolean).join(" · ")}</span>
              </span>
            </button>
            <button
              className="comic-details button"
              aria-label={`Detalles de ${comic.title}`}
              title="Detalles (clic derecho o tecla de menú)"
              tabIndex={-1}
              onClick={() => onDetails(comic.id)}
            >
              Detalles
            </button>
          </>
        );
      }}
    />
  );
}

/** Lo próximo por leer de un grupo. */
export const nextIn = (comics: Comic[]) => comics.find((comic) => !isFinished(comic)) ?? comics[0];

export function groupStatus(comics: Comic[]): string {
  const read = comics.filter(isFinished).length;
  const count = comics.length === 1 ? "1 cómic" : `${comics.length} cómics`;
  if (read === 0) return count;
  return `${count} · ${read === comics.length ? "todo leído" : read === 1 ? "1 leído" : `${read} leídos`}`;
}

interface GroupListProps {
  groups: Group[];
  view: View;
  onOpen: (name: string) => void;
  scrollOffset: RefObject<number>;
}

/** Series, autores, editoriales o géneros, con la portada de lo próximo por leer. */
export function GroupList({ groups, view, onOpen, scrollOffset }: GroupListProps) {
  return (
    <VirtualGrid
      items={groups}
      itemKey={(group) => group.name}
      view={view}
      scrollOffset={scrollOffset}
      render={({ name, comics }, tabIndex) => {
        const next = nextIn(comics);
        return (
          <button className="comic-open group-open" title={name} tabIndex={tabIndex} onClick={() => onOpen(name)}>
            {next && <Cover key={next.id} comic={next} plain />}
            <span className="comic-text">
              <span className="comic-title">{name}</span>
              <span className="comic-status">{groupStatus(comics)}</span>
            </span>
          </button>
        );
      }}
    />
  );
}
