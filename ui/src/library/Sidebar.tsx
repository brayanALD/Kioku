import type { Comic } from "../engine";
import { Logo } from "../Logo";
import { THEMES, type Theme } from "../preferences";
import { readingStatus, SECTIONS, type Section } from "./collection";
import { Cover } from "./Cover";

const SECTION_NAMES: Record<Section, string> = { all: "Biblioteca", recent: "Lectura reciente" };
const THEME_NAMES: Record<Theme, string> = { system: "Como el sistema", light: "Claro", dark: "Oscuro" };

interface Props {
  section: Section;
  counts: Record<Section, number>;
  onSection: (section: Section) => void;
  current: Comic | undefined;
  onOpen: (id: number) => void;
  theme: Theme;
  onTheme: (theme: Theme) => void;
}

export function Sidebar({ section, counts, onSection, current, onOpen, theme, onTheme }: Props) {
  return (
    <div className="sidebar">
      <div className="brand">
        <Logo size={36} />
        <span>Kioku</span>
      </div>
      <nav aria-label="Secciones">
        {SECTIONS.map((name) => (
          <button
            key={name}
            className="nav-item"
            aria-current={name === section ? "page" : undefined}
            onClick={() => onSection(name)}
          >
            {SECTION_NAMES[name]}
            <span>{counts[name]}</span>
          </button>
        ))}
      </nav>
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

export { SECTION_NAMES };
