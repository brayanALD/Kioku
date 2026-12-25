import {
  BookCopy,
  Building2,
  Clock,
  Layers,
  PenTool,
  Maximize,
  Minimize,
  Settings,
  Star,
  Tag,
  type LucideIcon,
} from "lucide-react";
import type { Collection, Comic } from "../engine";
import { t } from "../i18n";
import { Logo } from "../Logo";
import { useScreenMode } from "../window/fullscreen";
import { readingStatus, type Sort } from "./collection";
import { CollectionList } from "./CollectionList";
import { Cover } from "./Cover";
import { placeKey, placeName, type Field, type Place } from "./places";

const FIELD_ICONS: Record<Field, LucideIcon> = {
  series: Layers,
  author: PenTool,
  publisher: Building2,
  genre: Tag,
};

/** Lugares que no son colecciones. */
type Section = Exclude<Place, { kind: "collection" }>;

export interface NavEntry {
  place: Section;
  count: number;
}

interface Props {
  place: Place;
  entries: NavEntry[];
  collections: Collection[];
  comics: Comic[];
  sort: Sort;
  onPlace: (place: Place) => void;
  onNewCollection: () => void;
  current: Comic | undefined;
  onOpen: (id: number) => void;
  onDetails: (id: number) => void;
  onSettings: () => void;
  onFullscreen: () => void;
}

function iconOf(place: Section): LucideIcon {
  if (place.kind === "groups" || place.kind === "group") return FIELD_ICONS[place.field];
  return { all: BookCopy, favorites: Star, recent: Clock }[place.kind];
}

export function Sidebar(props: Props) {
  const { place, entries, collections, comics, sort, onPlace, onNewCollection } = props;
  const { current, onOpen, onDetails, onSettings, onFullscreen } = props;
  const fullscreen = useScreenMode() !== "window";
  const { common } = t;
  const text = t.library.sidebar;
  const screenLabel = fullscreen ? common.leaveFullscreen : common.fullscreen;

  function item({ place: target, count }: NavEntry) {
    const inside =
      place.kind === "group" && target.kind === "groups" && place.field === target.field;
    const Icon = iconOf(target);
    const active = inside || placeKey(target) === placeKey(place);
    return (
      <button
        key={placeKey(target)}
        className="nav-item"
        aria-current={active ? "page" : undefined}
        onClick={() => onPlace(target)}
      >
        <Icon />
        <strong>{placeName(target)}</strong>
        <span>{count}</span>
      </button>
    );
  }

  return (
    <div className="sidebar surface">
      <div className="brand">
        <Logo size={36} />
        <span>Kioku</span>
      </div>
      <div className="sidebar-scroll">
        {current && (
          <button className="continue" onClick={() => onOpen(current.id)}>
            <Cover key={current.id} comic={current} />
            <span className="continue-text">
              <strong>{text.continueReading}</strong>
              <span className="comic-title">{current.title}</span>
              <span className="comic-status">{readingStatus(current)}</span>
            </span>
          </button>
        )}
        <nav aria-label={text.sections}>{entries.map(item)}</nav>
        <CollectionList
          collections={collections}
          comics={comics}
          sort={sort}
          place={place}
          onPlace={onPlace}
          onNew={onNewCollection}
          onOpen={onOpen}
          onDetails={onDetails}
        />
      </div>
      <div className="sidebar-foot">
        <div className="sidebar-actions">
          <button className="nav-item" onClick={onSettings}>
            <Settings />
            <strong>{text.settings}</strong>
          </button>
          <button className="button icon-only" aria-label={screenLabel} title={screenLabel} onClick={onFullscreen}>
            {fullscreen ? <Minimize /> : <Maximize />}
          </button>
        </div>
      </div>
    </div>
  );
}
