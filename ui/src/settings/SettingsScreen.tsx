import { ArrowLeft, BookOpen, FileText, Keyboard, LibraryBig, Monitor, Palette, type LucideIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { Choice } from "../controls/Choice";
import { Slider } from "../controls/Slider";
import { engine, type SavedLayout } from "../engine";
import { loadLayoutId, saveLayoutId } from "../library/bento/useLayouts";
import { SORTS } from "../library/collection";
import { SORT_OPTIONS, VIEW_OPTIONS, VIEWS } from "../library/views";
import { useSteps } from "../navigation/inputs";
import { FITS, useFit, usePageTransition, usePreference } from "../preferences";
import { FIT_NAMES, TRANSITION_OPTIONS, VIEW_NAMES } from "../reader/Panel";
import { ShortcutList } from "../reader/ShortcutList";
import { useShortcuts } from "../reader/shortcuts";
import { Appearance } from "./Appearance";
import { BookSection } from "./BookSection";
import { ScreenSection } from "./ScreenSection";
import { DIM, type ReaderSettings, type Settings } from "./settings";
import { previewSettings, saveSettings, useSettings } from "./store";

type Section = "appearance" | "library" | "reading" | "book" | "screen" | "shortcuts";

const SECTIONS: readonly (readonly [Section, string, LucideIcon])[] = [
  ["appearance", "Apariencia", Palette],
  ["library", "Biblioteca", LibraryBig],
  ["reading", "Lectura", FileText],
  ["book", "Libro", BookOpen],
  ["screen", "Pantalla", Monitor],
  ["shortcuts", "Atajos", Keyboard],
];

/** Configuración de Kioku. La apariencia se ve antes de aplicarla. */
export function SettingsScreen({ onClose }: { onClose: () => void }) {
  const saved = useSettings();
  const [draft, setDraft] = useState<Settings>(saved);
  const [section, setSection] = useState<Section>("appearance");
  const [leaving, setLeaving] = useState(false);
  const changed = JSON.stringify(draft) !== JSON.stringify(saved);

  useEffect(() => previewSettings(draft), [draft]);
  useEffect(() => () => previewSettings(null), []);

  /** Guarda al momento lo que no necesita vista previa, sin aplicar la apariencia pendiente. */
  function change(part: Partial<Settings>) {
    saveSettings({ ...saved, ...part });
    setDraft((current) => ({ ...current, ...part }));
  }

  const leave = () => (changed ? setLeaving(true) : onClose());
  useSteps({ onStep: (step) => step < 0 && leave(), onEscape: leave });

  return (
    <div className="settings">
      <nav className="sidebar surface" aria-label="Configuración">
        <button className="nav-item" onClick={leave}>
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
      </nav>
      <main className="settings-main">
        {leaving && changed && (
          <div className="notice" role="alert">
            <p>Tienes cambios de apariencia sin aplicar.</p>
            <div className="dialog-actions">
              <button className="button" onClick={onClose}>
                Descartar
              </button>
              <button
                className="button primary"
                autoFocus
                onClick={() => {
                  saveSettings(draft);
                  onClose();
                }}
              >
                Aplicar
              </button>
            </div>
          </div>
        )}
        {section === "appearance" && (
          <Appearance
            draft={draft}
            changed={changed}
            onChange={setDraft}
            onApply={() => {
              saveSettings(draft);
              setLeaving(false);
            }}
            onDiscard={() => {
              setDraft(saved);
              setLeaving(false);
            }}
          />
        )}
        {section === "library" && <LibrarySection />}
        {section === "reading" && <Reading reader={saved.reader} onChange={(reader) => change({ reader })} />}
        {section === "book" && <BookSection look={saved.book} onChange={(book) => change({ book })} />}
        {section === "screen" && <ScreenSection reader={saved.reader} onChange={(reader) => change({ reader })} />}
        {section === "shortcuts" && <ShortcutSection />}
      </main>
    </div>
  );
}

function LibrarySection() {
  const [view, setView] = usePreference("view", VIEWS);
  const [sort, setSort] = usePreference("sort", SORTS);
  const [layouts, setLayouts] = useState<SavedLayout[]>([]);
  const [layout, setLayout] = useState(loadLayoutId);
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
