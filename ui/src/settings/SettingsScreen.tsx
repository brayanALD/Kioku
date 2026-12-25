import {
  ArrowLeft,
  BookOpen,
  FileText,
  HardDrive,
  Keyboard,
  LibraryBig,
  Monitor,
  Palette,
  Undo2,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useEffectEvent, useState } from "react";
import { Choice } from "../controls/Choice";
import { Slider } from "../controls/Slider";
import { engine, type SavedLayout } from "../engine";
import { loadLayoutId, saveLayoutId } from "../library/bento/useLayouts";
import { SORTS } from "../library/collection";
import { ImportStatus } from "../library/ImportStatus";
import type { Importer } from "../library/useImporter";
import { SORT_OPTIONS, VIEW_OPTIONS, VIEWS } from "../library/views";
import { isTyping, useSteps } from "../navigation/inputs";
import { COVER_SIZE, FITS, useCoverSize, useFit, usePageTransition, usePreference } from "../preferences";
import { FIT_NAMES, TRANSITION_OPTIONS, VIEW_NAMES } from "../reader/names";
import { ShortcutList } from "../reader/ShortcutList";
import { useShortcuts } from "../reader/shortcuts";
import { Appearance } from "./Appearance";
import { BookSection } from "./BookSection";
import { BackupCard } from "./data/BackupCard";
import { FolderCard } from "./data/FolderCard";
import { StorageCard } from "./data/StorageCard";
import { ScreenSection } from "./ScreenSection";
import { DIM, type ReaderSettings, type Settings } from "./settings";
import { saveSettings, useSettings } from "./store";
import { difference, nothingToUndo, remember, takeBack, type Undo } from "./undo";

export type Section = "appearance" | "library" | "reading" | "book" | "screen" | "shortcuts" | "data";

const SECTIONS: readonly (readonly [Section, string, LucideIcon])[] = [
  ["appearance", "Apariencia", Palette],
  ["library", "Biblioteca", LibraryBig],
  ["reading", "Lectura", FileText],
  ["book", "Libro", BookOpen],
  ["screen", "Pantalla", Monitor],
  ["shortcuts", "Atajos", Keyboard],
  ["data", "Carpetas y copias", HardDrive],
];

interface Props {
  /** Apartado que se ve al entrar. */
  start: Section;
  importer: Importer;
  /** Vuelve a leer la biblioteca. */
  refresh: () => Promise<void>;
  onSeeLost: () => void;
  onClose: () => void;
}

/** Configuración de Kioku. Todo se aplica y se guarda al momento, y se puede deshacer. */
export function SettingsScreen({ start, importer, refresh, onSeeLost, onClose }: Props) {
  const saved = useSettings();
  const [section, setSection] = useState(start);
  /** Cambia al recuperar una copia: las carpetas y el espacio ya no son los de antes. */
  const [restored, setRestored] = useState(0);
  const [undo, setUndo] = useState<Undo<Settings>>(nothingToUndo);
  useSteps({ onStep: (step) => step < 0 && onClose(), onEscape: onClose });

  function change(part: Partial<Settings>) {
    const next = { ...saved, ...part };
    const what = difference(saved, next);
    if (what === "") return;
    setUndo(remember(undo, saved, what, performance.now()));
    saveSettings(next);
  }

  function goBack() {
    const last = takeBack(undo);
    if (!last) return;
    setUndo(last.undo);
    saveSettings(last.value);
  }
  const onUndoKey = useEffectEvent((event: KeyboardEvent) => {
    if (!event.ctrlKey || event.shiftKey || event.key.toLowerCase() !== "z" || isTyping(event.target)) return;
    event.preventDefault();
    goBack();
  });
  useEffect(() => {
    const listener = (event: KeyboardEvent) => onUndoKey(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);

  return (
    <div className="settings">
      <nav className="sidebar surface" aria-label="Configuración">
        <button className="nav-item" onClick={onClose}>
          <ArrowLeft />
          <strong>Biblioteca</strong>
        </button>
        <h1>Configuración</h1>
        <div className="settings-sections">
          {SECTIONS.map(([id, name, Icon]) => (
            <button
              key={id}
              className="nav-item"
              aria-current={id === section ? "page" : undefined}
              onClick={() => setSection(id)}
            >
              <Icon />
              <strong>{name}</strong>
            </button>
          ))}
        </div>
        <div className="sidebar-foot">
          <p>Los cambios se guardan al momento.</p>
          <button className="button" disabled={undo.steps.length === 0} title="Deshacer (Ctrl + Z)" onClick={goBack}>
            <Undo2 />
            Deshacer
          </button>
        </div>
      </nav>
      <main className="settings-main">
        <ImportStatus importer={importer} onSeeLost={onSeeLost} />
        {section === "appearance" && <Appearance settings={saved} onChange={change} />}
        {section === "library" && <LibrarySection />}
        {section === "reading" && <Reading reader={saved.reader} onChange={(reader) => change({ reader })} />}
        {section === "book" && <BookSection look={saved.book} onChange={(book) => change({ book })} />}
        {section === "screen" && <ScreenSection reader={saved.reader} onChange={(reader) => change({ reader })} />}
        {section === "shortcuts" && <ShortcutSection />}
        {section === "data" && (
          <>
            <FolderCard
              key={`carpetas-${restored}`}
              importer={importer}
              checkOnStart={saved.checkOnStart}
              onCheckOnStart={(checkOnStart) => change({ checkOnStart })}
            />
            <BackupCard
              onRestored={async () => {
                await refresh();
                setRestored((count) => count + 1);
              }}
            />
            <StorageCard key={`espacio-${restored}`} />
          </>
        )}
      </main>
    </div>
  );
}

function LibrarySection() {
  const [view, setView] = usePreference("view", VIEWS);
  const [sort, setSort] = usePreference("sort", SORTS);
  const [layouts, setLayouts] = useState<SavedLayout[]>([]);
  const [layout, setLayout] = useState(loadLayoutId);
  const [size, setSize] = useCoverSize();
  useEffect(() => void engine.layouts().then(setLayouts, () => undefined), []);
  return (
    <section className="surface settings-card" aria-label="Biblioteca">
      <h2>Biblioteca</h2>
      <div className="settings-field">
        <h3>Vista</h3>
        <Choice label="Vista" value={view} options={VIEW_OPTIONS} onChange={setView} />
      </div>
      <div className="settings-field">
        <h3>Orden</h3>
        <Choice label="Orden" value={sort} options={SORT_OPTIONS} onChange={setSort} />
      </div>
      <Slider
        label="Tamaño de las portadas en la cuadrícula"
        value={size}
        range={[COVER_SIZE.min, COVER_SIZE.max]}
        step={COVER_SIZE.step}
        unit="px"
        onChange={setSize}
      />
      <label className="settings-field">
        <h3>Distribución del Bento</h3>
        <select
          className="select"
          value={layouts.some(({ id }) => id === layout) ? String(layout) : ""}
          onChange={(event) => {
            const id = Number(event.target.value) || null;
            saveLayoutId(id);
            setLayout(id);
          }}
        >
          <option value="">Automática</option>
          {layouts.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <p>Las tarjetas, su tamaño y su espacio se cambian desde la Biblioteca, con el botón Organizar.</p>
    </section>
  );
}

interface ReadingProps {
  reader: ReaderSettings;
  onChange: (reader: ReaderSettings) => void;
}

function Reading({ reader, onChange }: ReadingProps) {
  const [fit, setFit] = useFit();
  const [transition, setTransition] = usePageTransition();
  return (
    <section className="surface settings-card" aria-label="Lectura">
      <h2>Lectura</h2>
      <div className="settings-field">
        <h3>Vista de los cómics nuevos</h3>
        <Choice
          label="Vista de los cómics nuevos"
          value={reader.view}
          options={VIEW_NAMES}
          onChange={(view) => onChange({ ...reader, view })}
        />
      </div>
      <div className="settings-field">
        <h3>Sentido de los cómics nuevos</h3>
        <Choice
          label="Sentido de los cómics nuevos"
          value={reader.rightToLeft ? "rtl" : "ltr"}
          options={[
            ["ltr", "Occidental →"],
            ["rtl", "← Manga"],
          ]}
          onChange={(value) => onChange({ ...reader, rightToLeft: value === "rtl" })}
        />
        <p>En el lector puedes elegir otra cosa para cada cómic. Si su archivo dice que es manga, se abre como manga.</p>
      </div>
      <div className="settings-field">
        <h3>Ajuste de página</h3>
        <Choice
          label="Ajuste de página"
          value={fit}
          options={FITS.map((option) => [option, FIT_NAMES[option]] as const)}
          onChange={setFit}
        />
      </div>
      <div className="settings-field">
        <h3>Efecto al pasar página</h3>
        <Choice
          label="Efecto al pasar página"
          value={transition}
          options={TRANSITION_OPTIONS}
          onChange={setTransition}
        />
        <p>Para las vistas de una y dos páginas. El giro de las hojas se elige en Libro.</p>
      </div>
      <Slider
        label="Atenuar las páginas para leer de noche"
        value={reader.dim}
        range={DIM}
        step={5}
        unit="%"
        onChange={(dim) => onChange({ ...reader, dim })}
      />
    </section>
  );
}

function ShortcutSection() {
  const { shortcuts, assign, restore } = useShortcuts();
  return (
    <section className="surface settings-card" aria-label="Atajos">
      <h2>Atajos del lector</h2>
      <ShortcutList shortcuts={shortcuts} onAssign={assign} onRestore={restore} />
    </section>
  );
}
