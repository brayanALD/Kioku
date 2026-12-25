import { useEffect, useState } from "react";
import { Choice } from "../controls/Choice";
import { Select } from "../controls/Select";
import { Slider } from "../controls/Slider";
import { Switch } from "../controls/Switch";
import { engine, type Screen } from "../engine";
import { t } from "../i18n";
import { CONTROLS, HIDE_AFTER, type ReaderSettings } from "./settings";

interface Props {
  reader: ReaderSettings;
  onChange: (reader: ReaderSettings) => void;
}

/** Pantalla completa y controles del lector. */
export function ScreenSection({ reader, onChange }: Props) {
  const [screens, setScreens] = useState<Screen[]>([]);
  useEffect(() => void engine.screens().then(setScreens, () => undefined), []);
  const set = (change: Partial<ReaderSettings>) => onChange({ ...reader, ...change });
  const text = t.settings.screen;
  const connected = screens.some(({ name }) => name === reader.screen);

  return (
    <section className="surface settings-card" aria-label={t.settings.sections.screen}>
      <h2>{t.settings.sections.screen}</h2>
      <Switch
        label={text.fullscreen}
        hint={text.fullscreenHint}
        checked={reader.fullscreen}
        onChange={(fullscreen) => set({ fullscreen })}
      />
      {(screens.length > 1 || reader.screen !== null) && (
        <div className="settings-field">
          <h3>{text.where}</h3>
          <Select
            label={text.where}
            value={reader.screen ?? ""}
            onChange={(screen) => set({ screen: screen || null })}
          >
            <option value="">{text.here}</option>
            {screens.map((screen, index) => (
              <option key={screen.name} value={screen.name}>
                {text.name(index + 1, screen.width, screen.height, screen.primary)}
              </option>
            ))}
            {reader.screen !== null && !connected && <option value={reader.screen}>{text.disconnected}</option>}
          </Select>
        </div>
      )}
      <div className="settings-field">
        <h3>{text.controls}</h3>
        <Choice
          label={text.controls}
          value={reader.controls}
          options={CONTROLS.map((option) => [option, text.controlOptions[option]] as const)}
          onChange={(controls) => set({ controls })}
        />
        <p>{text.controlsHint}</p>
      </div>
      <Slider
        label={text.hideAfter}
        value={reader.hideAfter}
        range={HIDE_AFTER}
        step={0.5}
        unit="s"
        onChange={(hideAfter) => set({ hideAfter })}
      />
      <p>{text.f11}</p>
    </section>
  );
}
