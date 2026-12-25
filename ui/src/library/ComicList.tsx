import { Check } from "lucide-react";
import type { RefObject } from "react";
import type { Comic } from "../engine";
import { t } from "../i18n";
import { isFinished, isUnderway, partRead, readingDay, readingStatus, stateOf } from "./collection";
import { Cover, ProgressBar } from "./Cover";
import { formatName } from "./filters";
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
      headings={t.library.columns.comics}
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
              {list.view === "list" && <ComicFacts comic={comic} />}
            </button>
            {pick}
            <button
              className="comic-details button"
              aria-label={t.library.detailsOf(comic.title)}
              title={t.library.detailsHint}
              tabIndex={-1}
              onClick={() => onDetails(comic.id)}
            >
              {t.common.details}
            </button>
          </>
        );
      }}
    />
  );
}

/** Columnas de la lista. Con poco sitio las sustituye el renglón que va bajo el título. */
function ComicFacts({ comic }: { comic: Comic }) {
  const part = partRead(comic);
  return (
    <>
      <span className="comic-fact state">
        {isFinished(comic) && !isUnderway(comic) && !comic.lost && <Check />}
        {stateOf(comic)}
        {part !== null && <ProgressBar part={part} />}
      </span>
      <span className="comic-fact number">
        {comic.pageCount} <span className="spoken">{t.common.pagesNoun}</span>
      </span>
      <span className="comic-fact">{formatName(comic)}</span>
      <span className="comic-fact">{readingDay(comic)}</span>
    </>
  );
}

/** Lo próximo por leer de un grupo. */
export const nextIn = (comics: Comic[]) => comics.find((comic) => !isFinished(comic)) ?? comics[0];

export function groupStatus(comics: Comic[]): string {
  const read = comics.filter(isFinished).length;
  const count = t.common.comics(comics.length);
  if (read === 0) return count;
  return `${count} · ${read === comics.length ? t.library.status.allRead : t.library.status.someRead(read)}`;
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
      headings={t.library.columns.groups}
      items={groups}
      itemKey={groupName}
      itemName={groupName}
      itemComics={groupIds}
      alphabetical
      onOpen={({ name }) => onOpen(name)}
      render={({ name, comics }, { tabIndex, large, onPress, onKeyDown, pick }) => {
        const next = nextIn(comics);
        const read = comics.filter(isFinished).length;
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
              {list.view === "list" && (
                <>
                  <span className="comic-fact state">
                    {read === comics.length && <Check />}
                    {read === 0
                      ? t.library.status.none
                      : read === comics.length
                        ? t.library.status.all
                        : t.library.status.someOf(read, comics.length)}{" "}
                    <span className="spoken">{t.common.readNoun}</span>
                    {read > 0 && read < comics.length && <ProgressBar part={read / comics.length} />}
                  </span>
                  <span className="comic-fact number">
                    {comics.length} <span className="spoken">{t.common.comicsNoun}</span>
                  </span>
                </>
              )}
            </button>
            {pick}
          </>
        );
      }}
    />
  );
}
