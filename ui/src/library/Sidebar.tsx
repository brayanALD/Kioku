import {
  Building2,
  Clock,
  Folder,
  Layers,
  LibraryBig,
  PenTool,
  Maximize,
  Minimize,
  Plus,
  Settings,
  Star,
  Tag,
  type LucideIcon,
} from "lucide-react";
import type { Collection, Comic } from "../engine";
import { Logo } from "../Logo";
import { saveSettings, useSettings } from "../settings/store";
import { themeInUse } from "../theme/apply";
import { useScreenMode } from "../window/fullscreen";
import { THEME_NAMES, THEMES, type Theme } from "../theme/themes";
import { readingStatus } from "./collection";
import { Cover } from "./Cover";
import { placeKey, type Field, type Place } from "./places";

export const FIELD_NAMES: Record<Field, string> = {
  series: "Series",
  author: "Autores",
  publisher: "Editoriales",
  genre: "Géneros",
};
const FIELD_ICONS: Record<Field, LucideIcon> = {
  series: Layers,
  author: PenTool,
  publisher: Building2,
  genre: Tag,
};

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
  onSettings: () => void;
  onFullscreen: () => void;
}

function iconOf(place: Place): LucideIcon {
  if (place.kind === "groups" || place.kind === "group") return FIELD_ICONS[place.field];
  return { all: LibraryBig, favorites: Star, recent: Clock, collection: Folder }[place.kind];
}

export function Sidebar(props: Props) {
  const { place, entries, collections, onPlace, onNewCollection, current, onOpen, onSettings, onFullscreen } = props;
  const fullscreen = useScreenMode() !== "window";
  const screenLabel = fullscreen ? "Salir de pantalla completa" : "Pantalla completa";

  function item({ place: target, name, count }: NavEntry) {
    const inside =
      place?.kind === "group" && target.kind === "groups" && place.field === target.field;
    const Icon = iconOf(target);
    const active = place !== null && (inside || placeKey(target) === placeKey(place));
    return (
      <button
        key={placeKey(target)}
        className="nav-item"
        aria-current={active ? "page" : undefined}
        onClick={() => onPlace(target)}
      >
        <Icon />
        <strong>{name}</strong>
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
            <button className="button icon-only" aria-label="Nueva colección" title="Nueva colección" onClick={onNewCollection}>
              <Plus />
            </button>
          </div>
          {collections.map(({ id, name, comics }) =>
            item({ place: { kind: "collection", id }, name, count: comics.length }),
          )}
        </nav>
      </div>
      <div className="sidebar-foot">
        <ThemeDots />
        <div className="sidebar-actions">
          <button className="nav-item" onClick={onSettings}>
            <Settings />
            <strong>Configuración</strong>
          </button>
          <button className="button icon-only" aria-label={screenLabel} title={screenLabel} onClick={onFullscreen}>
            {fullscreen ? <Minimize /> : <Maximize />}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Cambio rápido entre los cuatro temas. */
function ThemeDots() {
  const settings = useSettings();
  const system = { dark: window.matchMedia("(prefers-color-scheme: dark)").matches };
  const inUse = themeInUse(settings, system);

  function choose(theme: Theme) {
    const next = { ...settings, theme };
    // Un tono distinto al de Windows es una elección propia: deja de seguirlo.
    if (themeInUse(next, system) !== theme) next.followSystem = false;
    saveSettings(next);
  }

  return (
    <div className="theme-dots" role="group" aria-label="Tema">
      {THEMES.map((theme) => (
        <button
          key={theme}
          className={`to-${theme}`}
          aria-label={THEME_NAMES[theme]}
          title={THEME_NAMES[theme]}
          aria-pressed={theme === inUse}
          onClick={() => choose(theme)}
        />
      ))}
    </div>
  );
}
