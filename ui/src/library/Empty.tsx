import { BookCopy, FilterX, X } from "lucide-react";
import type { ReactNode } from "react";
import { t } from "../i18n";
import { Logo } from "../Logo";
import type { Place } from "./places";

interface Props {
  place: Place;
  name: string;
  query: string;
  filtered: boolean;
  /** Se piden los que no están en su sitio, y están todos. */
  nothingLost: boolean;
  /** Cómics que sí aparecen en el resto de la biblioteca. */
  everywhere: number;
  onEverywhere: () => void;
  onUnfilter: () => void;
  onClearSearch: () => void;
}

/** Explica por qué no se ve nada y qué se puede hacer. */
export function EmptyPlace(props: Props) {
  const { place, name, query, filtered, nothingLost, everywhere, onEverywhere, onUnfilter, onClearSearch } = props;
  const text = t.library.empty;
  if (nothingLost) {
    return (
      <Empty title={text.nothingLost}>
        <p>{text.nothingLostText}</p>
        <button className="button primary" onClick={onUnfilter}>
          <BookCopy />
          {text.seeLibrary}
        </button>
      </Empty>
    );
  }
  if (query !== "" || filtered) {
    return (
      <Empty title={text.noResults}>
        <p>{text.noneIn(name, query, filtered)}</p>
        <div className="empty-actions">
          {everywhere > 0 && (
            <button className="button primary" onClick={onEverywhere}>
              <BookCopy />
              {text.everywhere(everywhere)}
            </button>
          )}
          {query !== "" && (
            <button className="button" onClick={onClearSearch}>
              <X />
              {text.clearSearch}
            </button>
          )}
          {filtered && (
            <button className="button" onClick={onUnfilter}>
              <FilterX />
              {t.library.filters.clear}
            </button>
          )}
        </div>
      </Empty>
    );
  }
  switch (place.kind) {
    case "favorites":
      return (
        <Empty title={text.noFavorites}>
          <p>{text.noFavoritesText}</p>
        </Empty>
      );
    case "recent":
      return (
        <Empty title={text.nothingRead}>
          <p>{text.nothingReadText}</p>
        </Empty>
      );
    case "groups":
      return (
        <Empty title={text.noGroups}>
          <p>{text.noGroupsText}</p>
        </Empty>
      );
    default:
      return (
        <Empty title={text.noComics}>
          <p>{text.noComicsText(name)}</p>
        </Empty>
      );
  }
}

export function Empty({ title, logo = false, children }: { title: string; logo?: boolean; children: ReactNode }) {
  return (
    <div className="empty">
      {logo && <Logo size={104} />}
      <h2>{title}</h2>
      {children}
    </div>
  );
}
