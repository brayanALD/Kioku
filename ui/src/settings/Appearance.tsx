import { RotateCcw } from "lucide-react";
import { Choice } from "../controls/Choice";
import { Fold } from "../controls/Fold";
import { Switch } from "../controls/Switch";
import { MOVEMENT_OPTIONS } from "../reader/names";
import { isHex } from "../theme/color";
import { meshBackground } from "../theme/mesh";
import { themeInUse } from "../theme/apply";
import { ACCENTS, isGlass, THEME_NAMES, THEMES, toneOf, type Theme } from "../theme/themes";
import { MeshEditor } from "./MeshEditor";
import { defaultSettings, type Settings } from "./settings";

interface Props {
  settings: Settings;
  onChange: (change: Partial<Settings>) => void;
}

export function Appearance({ settings, onChange }: Props) {
  const system = { dark: window.matchMedia("(prefers-color-scheme: dark)").matches };
  const inUse = themeInUse(settings, system);
  const tone = toneOf(inUse);

  function choose(theme: Theme) {
    // Un tono distinto al de Windows es una elección propia: deja de seguirlo.
    const follows = themeInUse({ ...settings, theme }, system) === theme;
    onChange(follows ? { theme } : { theme, followSystem: false });
  }

  return (
    <>
      <h2 className="settings-title">Apariencia</h2>
      <section className="theme-cards" role="group" aria-label="Tema">
        {THEMES.map((theme) => (
          <button
            key={theme}
            className="theme-card"
            data-theme={theme}
            aria-pressed={theme === inUse}
            style={isGlass(theme) ? { backgroundImage: meshBackground(settings.mesh[toneOf(theme)]) } : undefined}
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
                aria-pressed={color === settings.accent}
                style={{ background: color }}
                onClick={() => onChange({ accent: color })}
              />
            ))}
            <label
              className="accent custom"
              title="Otro color"
              data-chosen={!ACCENTS.some(({ color }) => color === settings.accent)}
            >
              <input
                type="color"
                aria-label="Otro color de acento"
                value={settings.accent}
                onChange={(event) => isHex(event.target.value) && onChange({ accent: event.target.value })}
              />
            </label>
          </div>
        </div>
        <div className="settings-field">
          <h3>Tamaño de los textos</h3>
          <Choice
            label="Tamaño de los textos"
            value={settings.textSize}
            options={[
              ["small", "Pequeño"],
              ["normal", "Normal"],
              ["large", "Grande"],
              ["huge", "Muy grande"],
            ]}
            onChange={(textSize) => onChange({ textSize })}
          />
        </div>
        <div className="settings-field">
          <h3>Relieve de los botones</h3>
          <Choice
            label="Relieve de los botones"
            value={settings.relief}
            options={[
              ["none", "Sin relieve"],
              ["soft", "Suave"],
              ["strong", "Marcado"],
            ]}
            onChange={(relief) => onChange({ relief })}
          />
        </div>
        <div className="settings-field">
          <h3>Animaciones</h3>
          <Choice
            label="Animaciones"
            value={settings.motion}
            options={MOVEMENT_OPTIONS}
            onChange={(motion) => onChange({ motion })}
          />
        </div>
        <div className="settings-field">
          <h3>Velocidad de las animaciones</h3>
          <Choice
            label="Velocidad de las animaciones"
            value={settings.speed}
            options={[
              ["fast", "Rápida"],
              ["normal", "Normal"],
              ["slow", "Lenta"],
            ]}
            onChange={(speed) => onChange({ speed })}
          />
        </div>
        <Switch
          label="Seguir a Windows"
          hint="Cambia entre claro y oscuro cuando lo hace el sistema."
          checked={settings.followSystem}
          onChange={(followSystem) => onChange({ followSystem })}
        />
      </section>

      <Fold
        // Se abre solo si se está viendo; en los demás temas no cambiaría nada.
        key={String(isGlass(inUse))}
        className="surface settings-card"
        title="Fondo de los temas de cristal"
        hint={isGlass(inUse) ? undefined : "Solo se ve en Cristal oscuro y Cristal claro."}
        open={isGlass(inUse)}
      >
        <MeshEditor
          key={tone}
          tone={tone}
          mesh={settings.mesh[tone]}
          saved={settings.savedMeshes}
          onMesh={(mesh) => onChange({ mesh: { ...settings.mesh, [tone]: mesh } })}
          draft={settings}
          onDraft={onChange}
        />
      </Fold>

      <footer className="settings-foot">
        <button
          className="button"
          onClick={() => {
            // Lo que no es apariencia se queda como está.
            const { savedMeshes: _, reader: _reader, book: _book, checkOnStart: _check, ...appearance } = defaultSettings();
            onChange(appearance);
          }}
        >
          <RotateCcw />
          Restaurar la apariencia
        </button>
      </footer>
    </>
  );
}
