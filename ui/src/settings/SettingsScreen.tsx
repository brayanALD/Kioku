import { ArrowLeft, BookOpen, Keyboard, Palette, type LucideIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { Choice } from "../controls/Choice";
import { FITS, useFit, usePageTransition } from "../preferences";
import { FIT_NAMES, TRANSITION_OPTIONS } from "../reader/Panel";
import { ShortcutList } from "../reader/ShortcutList";
import { useShortcuts } from "../reader/shortcuts";
import { Appearance } from "./Appearance";
import type { Settings } from "./settings";
import { previewSettings, saveSettings, useSettings } from "./store";

type Section = "appearance" | "reading" | "shortcuts";

const SECTIONS: readonly (readonly [Section, string, LucideIcon])[] = [
  ["appearance", "Apariencia", Palette],
  ["reading", "Lectura", BookOpen],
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

  const leave = () => (changed ? setLeaving(true) : onClose());

  return (
    <div
      className="settings"
      onKeyDown={(event) => {
        if (event.key === "Escape" && !event.defaultPrevented) leave();
      }}
    >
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
        {section === "reading" && <Reading />}
        {section === "shortcuts" && <ShortcutSection />}
      </main>
    </div>
  );
}

function Reading() {
  const [fit, setFit] = useFit();
  const [transition, setTransition] = usePageTransition();
  return (
    <section className="surface settings-card" aria-label="Lectura">
      <h2>Lectura</h2>
      <p>Se aplica a todos los cómics. El sentido y las páginas a la vez se eligen en cada uno.</p>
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
        <h3>Transición al pasar página</h3>
        <Choice
          label="Transición al pasar página"
          value={transition}
          options={TRANSITION_OPTIONS}
          onChange={setTransition}
        />
      </div>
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
