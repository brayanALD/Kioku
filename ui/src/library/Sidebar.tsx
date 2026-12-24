import type { Collection, Comic } from "../engine";
import { Logo } from "../Logo";
import { THEMES, type Theme } from "../preferences";
import { readingStatus } from "./collection";
import { Cover } from "./Cover";
import { placeKey, type Field, type Place } from "./places";

export const FIELD_NAMES: Record<Field, string> = {
  series: "Series",
  author: "Autores",
  publisher: "Editoriales",
  genre: "Géneros",
};
const THEME_NAMES: Record<Theme, string> = { system: "Como el sistema", light: "Claro", dark: "Oscuro" };

export interface NavEntry {
  place: Place;
  name: string;
  count: number;
}

interface Props {
  /** `null` mientras se busca: los resultados no son de ningún lugar. */
  place: Place | null;
  entries: NavEntry[];
  collections: Collection[];
  onPlace: (place: Place) => void;
  onNewCollection: () => void;
  current: Comic | undefined;
  onOpen: (id: number) => void;
  theme: Theme;
  onTheme: (theme: Theme) => void;
}

export function Sidebar(props: Props) {
  const { place, entries, collections, onPlace, onNewCollection, current, onOpen, theme, onTheme } = props;

  function item({ place: target, name, count }: NavEntry) {
    const inside =
      place?.kind === "group" && target.kind === "groups" && place.field === target.field;
    const active = place !== null && (inside || placeKey(target) === placeKey(place));
    return (
      <button
        key={placeKey(target)}
        className="nav-item"
        aria-current={active ? "page" : undefined}
        onClick={() => onPlace(target)}
      >
        <strong>{name}</strong>
        <span>{count}</span>
      </button>
    );
  }

  return (
    <div className="sidebar">
      <div className="brand">
        <Logo size={36} />
        <span>Kioku</span>
      </div>
      {current && (
        <button className="continue" onClick={() => onOpen(current.id)}>
          <Cover key={current.id} comic={current} />
          <span className="continue-text">
            <strong>Continuar leyendo</strong>
            <span className="comic-title">{current.title}</span>
            <span className="comic-status">{readingStatus(current)}</span>
          </span>
        </button>
      )}
      <nav aria-label="Secciones">{entries.map(item)}</nav>
      <nav aria-label="Colecciones">
        <div className="nav-title">
          <h2>Colecciones</h2>
          <button className="button" onClick={onNewCollection}>
            Nueva
          </button>
        </div>
        {collections.map(({ id, name, comics }) =>
          item({ place: { kind: "collection", id }, name, count: comics.length }),
        )}
      </nav>
      <label className="theme">
        Tema
        <select value={theme} onChange={(event) => onTheme(event.target.value as Theme)}>
          {THEMES.map((name) => (
            <option key={name} value={name}>
              {THEME_NAMES[name]}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
