import {
  ArrowLeft,
  BookCopy,
  BookOpen,
  FileText,
  HardDrive,
  Keyboard,
  Monitor,
  Palette,
  Settings2,
  Undo2,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Choice } from "../controls/Choice";
import { Select } from "../controls/Select";
import { Slider } from "../controls/Slider";
import { Switch } from "../controls/Switch";
import { engine, type SavedLayout } from "../engine";
import { t } from "../i18n";
import { useLayoutId } from "../library/bento/useLayouts";
import { SORTS } from "../library/collection";
import { ImportStatus } from "../library/ImportStatus";
import type { Importer } from "../library/useImporter";
import { sortOptions, viewOptions as libraryViews, VIEWS } from "../library/views";
import { isTyping, useSteps } from "../navigation/inputs";
import { COVER_SIZE, useCoverSize, useFit, usePageTransition, usePreference } from "../preferences";
import { directionOptions, fitOptions, transitionOptions, viewOptions } from "../reader/names";
import { ShortcutList } from "../reader/ShortcutList";
import { useShortcuts } from "../reader/shortcuts";
import { Appearance } from "./Appearance";
import { BookSection } from "./BookSection";
import { BackupCard } from "./data/BackupCard";
import { FolderCard } from "./data/FolderCard";
import { StorageCard } from "./data/StorageCard";
import { FixedKeys } from "./FixedKeys";
import { GeneralSection } from "./GeneralSection";
import { ScreenSection } from "./ScreenSection";
import { DIM, type ReaderSettings, type Settings } from "./settings";
import { saveSettings, useSettings } from "./store";
import { useUndo } from "./useUndo";

export type Section = "general" | "appearance" | "library" | "reading" | "book" | "screen" | "shortcuts" | "data";

const SECTIONS: readonly (readonly [Section, LucideIcon])[] = [
  ["general", Settings2],
  ["appearance", Palette],
  ["library", BookCopy],
  ["reading", FileText],
  ["book", BookOpen],
  ["screen", Monitor],
  ["shortcuts", Keyboard],
  ["data", HardDrive],
];

interface Props {
  /** Apartado que se ve al entrar. */
  start: Section;
  importer: Importer;
  /** Vuelve a leer la biblioteca. */
  refresh: () => Promise<void>;
  onSeeLost: () => void;
  /** Enseña el tutorial otra vez. */
  onTour: () => void;
  onClose: () => void;
}

/** Configuración de Kioku. Todo se aplica y se guarda al momento, y se puede deshacer. */
export function SettingsScreen({ start, importer, refresh, onSeeLost, onTour, onClose }: Props) {
  const saved = useSettings();
  const [section, setSection] = useState(start);
  /** Cambia al recuperar una copia: las carpetas y el espacio ya no son los de antes. */
  const [restored, setRestored] = useState(0);
  const { canUndo, goBack, forget } = useUndo();
  useSteps({ onStep: (step) => step < 0 && onClose(), onEscape: onClose });

  const sections = useRef<HTMLDivElement>(null);
  // En una ventana baja, el apartado elegido puede quedar fuera de la vista.
  useEffect(() => {
    // Entre llaves: los motores recientes devuelven una promesa, y React la tomaría por una limpieza.
    void sections.current?.querySelector("[aria-current]")?.scrollIntoView({ block: "nearest" });
  }, [section]);

  const change = (part: Partial<Settings>) => saveSettings({ ...saved, ...part });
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

  const text = t.settings;
  return (
    <div className="settings">
      <nav className="sidebar surface" aria-label={text.title}>
        <button className="nav-item" title={text.backHint} onClick={onClose}>
          <ArrowLeft />
          <strong>{t.common.back}</strong>
        </button>
        <h1>{text.title}</h1>
        <div ref={sections} className="settings-sections">
          {SECTIONS.map(([id, Icon]) => (
            <button
              key={id}
              className="nav-item"
              aria-current={id === section ? "page" : undefined}
              onClick={() => setSection(id)}
            >
              <Icon />
              <strong>{text.sections[id]}</strong>
            </button>
          ))}
        </div>
        <div className="sidebar-foot">
          <p>{text.saved}</p>
          <button className="button" disabled={!canUndo} title={text.undoKey} onClick={goBack}>
            <Undo2 />
            {t.common.undo}
          </button>
        </div>
      </nav>
      <main className="settings-main">
        <ImportStatus importer={importer} onSeeLost={onSeeLost} />
        {section === "general" && <GeneralSection settings={saved} onChange={change} onTour={onTour} />}
        {section === "appearance" && <Appearance settings={saved} onChange={change} />}
        {section === "library" && <LibrarySection reader={saved.reader} onChange={(reader) => change({ reader })} />}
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
                forget();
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

function LibrarySection({ reader, onChange }: ReadingProps) {
  const [view, setView] = usePreference("view", VIEWS);
  const [sort, setSort] = usePreference("sort", SORTS);
  const [layouts, setLayouts] = useState<SavedLayout[]>([]);
  const [layout, setLayout] = useLayoutId();
  const [size, setSize] = useCoverSize();
  useEffect(() => void engine.layouts().then(setLayouts, () => undefined), []);
  const text = t.settings.library;
  return (
    <section className="surface settings-card" aria-label={t.common.library}>
      <h2>{t.common.library}</h2>
      <div className="settings-field">
        <h3>{t.common.view}</h3>
        <Choice label={t.common.view} value={view} options={libraryViews()} onChange={setView} />
      </div>
      <div className="settings-field">
        <h3>{text.order}</h3>
        <Choice label={text.order} value={sort} options={sortOptions()} onChange={setSort} />
      </div>
      <Slider
        label={text.coverSize}
        value={size}
        range={[COVER_SIZE.min, COVER_SIZE.max]}
        step={COVER_SIZE.step}
        unit="px"
        onChange={setSize}
      />
      <div className="settings-field">
        <h3>{text.layout}</h3>
        <Select
          label={text.layout}
          value={layouts.some(({ id }) => id === layout) ? String(layout) : ""}
          onChange={(id) => setLayout(Number(id) || null)}
        >
          <option value="">{text.automatic}</option>
          {layouts.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </Select>
        <p>{text.layoutHint}</p>
      </div>
      <Switch
        label={text.keepOpened}
        hint={text.keepOpenedHint}
        checked={reader.keepOpened}
        onChange={(keepOpened) => onChange({ ...reader, keepOpened })}
      />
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
  const text = t.settings.reading;
  return (
    <section className="surface settings-card" aria-label={t.settings.sections.reading}>
      <h2>{t.settings.sections.reading}</h2>
      <div className="settings-field">
        <h3>{text.view}</h3>
        <Choice
          label={text.view}
          value={reader.view}
          options={viewOptions()}
          onChange={(view) => onChange({ ...reader, view })}
        />
      </div>
      <div className="settings-field">
        <h3>{text.direction}</h3>
        <Choice
          label={text.direction}
          value={reader.rightToLeft ? "rtl" : "ltr"}
          options={directionOptions()}
          onChange={(value) => onChange({ ...reader, rightToLeft: value === "rtl" })}
        />
        <p>{text.directionHint}</p>
      </div>
      <div className="settings-field">
        <h3>{t.reader.bars.fit}</h3>
        <Choice
          label={t.reader.bars.fit}
          value={fit}
          options={fitOptions()}
          onChange={setFit}
        />
      </div>
      <div className="settings-field">
        <h3>{t.reader.panel.transition}</h3>
        <Choice
          label={t.reader.panel.transition}
          value={transition}
          options={transitionOptions()}
          onChange={setTransition}
        />
        <p>{text.transitionHint}</p>
      </div>
      <Slider
        label={text.dim}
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
  const text = t.settings.shortcuts;
  return (
    <>
      <section className="surface settings-card" aria-label={text.reader}>
        <h2>{text.inReader}</h2>
        <ShortcutList shortcuts={shortcuts} onAssign={assign} onRestore={restore} />
        <section className="shortcut-group">
          <h3>{text.fixed}</h3>
          <FixedKeys keys={text.readerKeys} />
        </section>
      </section>
      <section className="surface settings-card" aria-label={text.library}>
        <div>
          <h2>{text.inLibrary}</h2>
          <p>{text.libraryHint}</p>
        </div>
        <FixedKeys keys={text.libraryKeys} />
      </section>
    </>
  );
}
