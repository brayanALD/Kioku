import { Check, RotateCcw } from "lucide-react";
import { Choice } from "../controls/Choice";
import { Switch } from "../controls/Switch";
import { isHex } from "../theme/color";
import { meshBackground } from "../theme/mesh";
import { themeInUse } from "../theme/apply";
import { ACCENTS, isGlass, THEME_NAMES, THEMES, toneOf, type Theme } from "../theme/themes";
import { MeshEditor } from "./MeshEditor";
import { defaultSettings, type Settings } from "./settings";

interface Props {
  draft: Settings;
  changed: boolean;
  onChange: (draft: Settings) => void;
  onApply: () => void;
  onDiscard: () => void;
}

export function Appearance({ draft, changed, onChange, onApply, onDiscard }: Props) {
  const system = { dark: window.matchMedia("(prefers-color-scheme: dark)").matches };
  const inUse = themeInUse(draft, system);
  const tone = toneOf(inUse);
  const set = (change: Partial<Settings>) => onChange({ ...draft, ...change });

  function choose(theme: Theme) {
    const next = { ...draft, theme };
    // Un tono distinto al de Windows es una elección propia: deja de seguirlo.
    onChange(themeInUse(next, system) === theme ? next : { ...next, followSystem: false });
  }

  return (
    <>
      <section className="theme-cards" aria-label="Tema">
        {THEMES.map((theme) => (
          <button
            key={theme}
            className="theme-card"
            data-theme={theme}
            aria-pressed={theme === inUse}
            style={isGlass(theme) ? { backgroundImage: meshBackground(draft.mesh[toneOf(theme)]) } : undefined}
            onClick={() => choose(theme)}
          >
            <span className="theme-sample" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            <strong>{THEME_NAMES[theme]}</strong>
          </button>
        ))}
      </section>

      <section className="surface settings-card" aria-label="Fondo de color">
        <MeshEditor
          key={tone}
          tone={tone}
          mesh={draft.mesh[tone]}
          saved={draft.savedMeshes}
          onMesh={(mesh) => set({ mesh: { ...draft.mesh, [tone]: mesh } })}
          draft={draft}
          onDraft={onChange}
        />
      </section>

      <section className="surface settings-card settings-columns" aria-label="Detalles">
        <div className="settings-field">
          <h3>Color de acento</h3>
          <div className="accents">
            {ACCENTS.map(({ name, color }) => (
              <button
                key={color}
                className="accent"
                aria-label={name}
                title={name}
                aria-pressed={color === draft.accent}
                style={{ background: color }}
                onClick={() => set({ accent: color })}
              />
            ))}
            <label
              className="accent custom"
              title="Otro color"
              data-chosen={!ACCENTS.some(({ color }) => color === draft.accent)}
            >
              <input
                type="color"
                aria-label="Otro color de acento"
                value={draft.accent}
                onChange={(event) => isHex(event.target.value) && set({ accent: event.target.value })}
              />
            </label>
          </div>
        </div>
        <div className="settings-field">
          <h3>Relieve de los botones</h3>
          <Choice
            label="Relieve de los botones"
            value={draft.relief}
            options={[
              ["none", "Sin relieve"],
              ["soft", "Suave"],
              ["strong", "Marcado"],
            ]}
            onChange={(relief) => set({ relief })}
          />
        </div>
        <div className="settings-field">
          <h3>Animaciones</h3>
          <Choice
            label="Animaciones"
            value={draft.motion}
            options={[
              ["system", "Como Windows"],
              ["on", "Siempre"],
              ["off", "Nunca"],
            ]}
            onChange={(motion) => set({ motion })}
          />
        </div>
        <div className="settings-field">
          <h3>Velocidad de las animaciones</h3>
          <Choice
            label="Velocidad de las animaciones"
            value={draft.speed}
            options={[
              ["fast", "Rápida"],
              ["normal", "Normal"],
              ["slow", "Lenta"],
            ]}
            onChange={(speed) => set({ speed })}
          />
        </div>
        <Switch
          label="Seguir a Windows"
          hint="Cambia entre claro y oscuro cuando lo hace el sistema."
          checked={draft.followSystem}
          onChange={(followSystem) => set({ followSystem })}
        />
      </section>

      <footer className="settings-foot">
        <button
          className="button"
          onClick={() => onChange({ ...defaultSettings(), savedMeshes: draft.savedMeshes, reader: draft.reader, book: draft.book })}
        >
          <RotateCcw />
          Valores iniciales
        </button>
        <p>{changed ? "Así quedará Kioku. Aún no se ha guardado." : "Prueba los cambios: no se guardan hasta aplicarlos."}</p>
        <button className="button" disabled={!changed} onClick={onDiscard}>
          Descartar
        </button>
        <button className="button primary" disabled={!changed} onClick={onApply}>
          <Check />
          Aplicar
        </button>
      </footer>
    </>
  );
}
