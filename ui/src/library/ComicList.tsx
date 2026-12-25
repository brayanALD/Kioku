import type { RefObject } from "react";
import type { Comic } from "../engine";
import { isFinished, readingDay, readingStatus } from "./collection";
import { Cover } from "./Cover";
import type { Group } from "./places";
import type { Picker } from "./selection";
import type { Reorder } from "./useReorder";
import { VirtualGrid, type View } from "./VirtualGrid";

interface ListProps {
  view: View;
  size: number;
  onSize: (size: number) => void;
  picker: Picker;
  scrollOffset: RefObject<number>;
  restartKey?: string;
}

interface ComicListProps extends ListProps {
  comics: Comic[];
  alphabetical: boolean;
  onMove: Reorder | null;
  /** Añade el día de la última lectura. */
  showDay: boolean;
  selectedId: number | null;
  onOpen: (id: number) => void;
  onDetails: (id: number) => void;
}

const comicId = (comic: Comic) => comic.id;
const comicIds = (comic: Comic) => [comic.id];
const comicTitle = (comic: Comic) => comic.title;

export function ComicList({ comics, showDay, selectedId, onOpen, onDetails, ...list }: ComicListProps) {
  return (
    <VirtualGrid
      {...list}
      items={comics}
      itemKey={comicId}
      itemName={comicTitle}
      itemComics={comicIds}
      isSelected={(comic) => comic.id === selectedId}
      onOpen={(comic) => onOpen(comic.id)}
      render={(comic, { tabIndex, large, onPress, onKeyDown, pick }) => {
        const day = showDay ? readingDay(comic) : null;
        return (
          <>
            <button
              className="comic-open"
              title={comic.title}
              tabIndex={tabIndex}
              onClick={onPress}
              onKeyDown={onKeyDown}
              // También con la tecla de menú: así los detalles no son otra parada de Tab.
              onContextMenu={(event) => {
                event.preventDefault();
                onDetails(comic.id);
              }}
            >
              <Cover comic={comic} large={large} />
              <span className="comic-text">
                <span className="comic-title">{comic.title}</span>
                <span className="comic-status">{[readingStatus(comic), day].filter(Boolean).join(" · ")}</span>
              </span>
            </button>
            {pick}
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

interface GroupListProps extends ListProps {
  groups: Group[];
  onOpen: (name: string) => void;
}

const groupName = (group: Group) => group.name;
const groupIds = (group: Group) => group.comics.map((comic) => comic.id);

/** Series, autores, editoriales o géneros, con la portada de lo próximo por leer. */
export function GroupList({ groups, onOpen, ...list }: GroupListProps) {
  return (
    <VirtualGrid
      {...list}
      items={groups}
      itemKey={groupName}
      itemName={groupName}
      itemComics={groupIds}
      alphabetical
      onOpen={({ name }) => onOpen(name)}
      render={({ name, comics }, { tabIndex, large, onPress, onKeyDown, pick }) => {
        const next = nextIn(comics);
        return (
          <>
            <button
              className="comic-open group-open"
              title={name}
              tabIndex={tabIndex}
              onClick={onPress}
              onKeyDown={onKeyDown}
            >
              {next && <Cover key={next.id} comic={next} plain large={large} />}
              <span className="comic-text">
                <span className="comic-title">{name}</span>
                <span className="comic-status">{groupStatus(comics)}</span>
              </span>
            </button>
            {pick}
          </>
        );
      }}
    />
  );
}
