import { Check, ChevronRight, Folder, Plus } from "lucide-react";
import { moveFocus } from "../controls/popup";
import type { Collection, Comic } from "../engine";
import { t } from "../i18n";
import { inOrder, isFinished, partRead, peek, readingStatus, type Sort } from "./collection";
import { ProgressBar } from "./Cover";
import { toggleFold, useFolds } from "./folds";
import { placeKey, type Place } from "./places";

interface Props {
  collections: Collection[];
  comics: Comic[];
  sort: Sort;
  place: Place;
  onPlace: (place: Place) => void;
  onNew: () => void;
  onOpen: (id: number) => void;
  onDetails: (id: number) => void;
}

/** Colecciones de la barra lateral. Cada una se despliega por su cuenta, y el apartado entero se pliega. */
export function CollectionList({ collections, comics, sort, place, onPlace, onNew, onOpen, onDetails }: Props) {
  const [folds, setFolds] = useFolds();
  const { common } = t;
  const text = t.library.sidebar;
  const ids = collections.map(({ id }) => id);

  return (
    <nav aria-label={common.collections}>
      <div className="nav-title">
        <button
          className="nav-fold"
          aria-expanded={!folds.folded}
          disabled={collections.length === 0}
          onClick={() => setFolds({ ...folds, folded: !folds.folded })}
        >
          <h2>{common.collections}</h2>
          {collections.length > 0 && <ChevronRight />}
        </button>
        <button className="button icon-only" aria-label={common.newCollection} title={common.newCollection} onClick={onNew}>
          <Plus />
        </button>
      </div>
      {!folds.folded &&
        collections.map((collection) => {
          const { id, name } = collection;
          const target: Place = { kind: "collection", id };
          const open = folds.open.includes(id) && collection.comics.length > 0;
          return (
            <div key={id} className="nav-branch">
              <button
                className="nav-item"
                title={name}
                aria-current={placeKey(target) === placeKey(place) ? "page" : undefined}
                onClick={() => onPlace(target)}
              >
                <Folder />
                <strong>{name}</strong>
                <span>{collection.comics.length}</span>
              </button>
              <button
                className="nav-toggle"
                aria-label={text.comicsOf(name)}
                title={open ? text.fold : text.unfold}
                aria-expanded={open}
                disabled={collection.comics.length === 0}
                onClick={() => setFolds(toggleFold(folds, id, ids))}
              >
                <ChevronRight />
              </button>
              {open && (
                <Contents
                  comics={inOrder(collection, comics, sort)}
                  label={text.comicsOf(name)}
                  onAll={() => onPlace(target)}
                  onOpen={onOpen}
                  onDetails={onDetails}
                />
              )}
            </div>
          );
        })}
    </nav>
  );
}

interface ContentsProps {
  comics: readonly Comic[];
  label: string;
  onAll: () => void;
  onOpen: (id: number) => void;
  onDetails: (id: number) => void;
}

function Contents({ comics, label, onAll, onOpen, onDetails }: ContentsProps) {
  const shown = peek(comics);
  return (
    // Una sola parada de Tab; dentro se usan las flechas.
    <div className="nav-contents" role="group" aria-label={label} onKeyDown={moveFocus}>
      {shown.map((comic, index) => {
        const part = partRead(comic);
        return (
          <button
            key={comic.id}
            tabIndex={index === 0 ? 0 : -1}
            title={`${comic.title}\n${readingStatus(comic)}`}
            onClick={() => onOpen(comic.id)}
            onContextMenu={(event) => {
              event.preventDefault();
              onDetails(comic.id);
            }}
          >
            <span>{comic.title}</span>
            {part !== null ? <ProgressBar part={part} /> : isFinished(comic) && <Check />}
          </button>
        );
      })}
      {comics.length > shown.length && (
        <button className="nav-all" tabIndex={-1} onClick={onAll}>
          {t.library.sidebar.seeAll(comics.length)}
        </button>
      )}
    </div>
  );
}
