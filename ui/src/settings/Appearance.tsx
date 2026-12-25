import { RotateCcw } from "lucide-react";
import { Choice } from "../controls/Choice";
import { Fold } from "../controls/Fold";
import { Switch } from "../controls/Switch";
import { t } from "../i18n";
import { movementOptions } from "../reader/names";
import { isHex } from "../theme/color";
import { meshBackground } from "../theme/mesh";
import { themeInUse } from "../theme/apply";
import { ACCENTS, isGlass, THEMES, toneOf, type Theme } from "../theme/themes";
import { MeshEditor } from "./MeshEditor";
import { defaultSettings, RELIEFS, SPEEDS, TEXT_SIZES, type Settings } from "./settings";

interface Props {
  settings: Settings;
  onChange: (change: Partial<Settings>) => void;
}

export function Appearance({ settings, onChange }: Props) {
  const system = { dark: window.matchMedia("(prefers-color-scheme: dark)").matches };
  const inUse = themeInUse(settings, system);
  const tone = toneOf(inUse);
  const text = t.settings.appearance;

  function choose(theme: Theme) {
    // Un tono distinto al de Windows es una elección propia: deja de seguirlo.
    const follows = themeInUse({ ...settings, theme }, system) === theme;
    onChange(follows ? { theme } : { theme, followSystem: false });
  }

  return (
    <>
      <h2 className="settings-title">{t.settings.sections.appearance}</h2>
      <section className="theme-cards" role="group" aria-label={text.theme}>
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
            <strong>{text.themes[theme]}</strong>
          </button>
        ))}
      </section>

      <section className="surface settings-card settings-columns" aria-label={text.details}>
        <div className="settings-field">
          <h3>{text.accent}</h3>
          <div className="accents">
            {ACCENTS.map(({ id, color }) => (
              <button
                key={color}
                className="accent"
                aria-label={text.accents[id]}
                title={text.accents[id]}
                aria-pressed={color === settings.accent}
                style={{ background: color }}
                onClick={() => onChange({ accent: color })}
              />
            ))}
            <label
              className="accent custom"
              title={text.otherColor}
              data-chosen={!ACCENTS.some(({ color }) => color === settings.accent)}
            >
              <input
                type="color"
                aria-label={text.otherAccent}
                value={settings.accent}
                onChange={(event) => isHex(event.target.value) && onChange({ accent: event.target.value })}
              />
            </label>
          </div>
        </div>
        <div className="settings-field">
          <h3>{text.textSize}</h3>
          <Choice
            label={text.textSize}
            value={settings.textSize}
            options={TEXT_SIZES.map((size) => [size, text.textSizes[size]] as const)}
            onChange={(textSize) => onChange({ textSize })}
          />
        </div>
        <div className="settings-field">
          <h3>{text.relief}</h3>
          <Choice
            label={text.relief}
            value={settings.relief}
            options={RELIEFS.map((relief) => [relief, text.reliefs[relief]] as const)}
            onChange={(relief) => onChange({ relief })}
          />
        </div>
        <div className="settings-field">
          <h3>{text.motion}</h3>
          <Choice
            label={text.motion}
            value={settings.motion}
            options={movementOptions()}
            onChange={(motion) => onChange({ motion })}
          />
        </div>
        <div className="settings-field">
          <h3>{text.speed}</h3>
          <Choice
            label={text.speed}
            value={settings.speed}
            options={SPEEDS.map((speed) => [speed, text.speeds[speed]] as const)}
            onChange={(speed) => onChange({ speed })}
          />
        </div>
        <Switch
          label={text.follow}
          hint={text.followHint}
          checked={settings.followSystem}
          onChange={(followSystem) => onChange({ followSystem })}
        />
      </section>

      <Fold
        // Se abre solo si se está viendo; en los demás temas no cambiaría nada.
        key={String(isGlass(inUse))}
        className="surface settings-card"
        title={text.glass}
        hint={isGlass(inUse) ? undefined : text.glassHint}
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
            const { savedMeshes: _, reader: _reader, book: _book, checkOnStart: _check, culture: _culture, ...appearance } = defaultSettings();
            onChange(appearance);
          }}
        >
          <RotateCcw />
          {text.restore}
        </button>
      </footer>
    </>
  );
}
