import { useEffect, useState } from "react";
import { Choice } from "../controls/Choice";
import { Select } from "../controls/Select";
import { Slider } from "../controls/Slider";
import { Switch } from "../controls/Switch";
import { engine, type Screen } from "../engine";
import { HIDE_AFTER, type ReaderSettings } from "./settings";

interface Props {
  reader: ReaderSettings;
  onChange: (reader: ReaderSettings) => void;
}

const screenName = ({ width, height, primary }: Screen, index: number) =>
  `Pantalla ${index + 1}: ${width} × ${height}${primary ? ", la principal" : ""}`;

/** Pantalla completa y controles del lector. */
export function ScreenSection({ reader, onChange }: Props) {
  const [screens, setScreens] = useState<Screen[]>([]);
  useEffect(() => void engine.screens().then(setScreens, () => undefined), []);
  const set = (change: Partial<ReaderSettings>) => onChange({ ...reader, ...change });
  const connected = screens.some(({ name }) => name === reader.screen);

  return (
    <section className="surface settings-card" aria-label="Pantalla">
      <h2>Pantalla</h2>
      <Switch
        label="Abrir los cómics a pantalla completa"
        hint="Al cerrar el cómic, la ventana vuelve a como estaba."
        checked={reader.fullscreen}
        onChange={(fullscreen) => set({ fullscreen })}
      />
      {(screens.length > 1 || reader.screen !== null) && (
        <div className="settings-field">
          <h3>Leer a pantalla completa en</h3>
          <Select
            label="Leer a pantalla completa en"
            value={reader.screen ?? ""}
            onChange={(screen) => set({ screen: screen || null })}
          >
            <option value="">La pantalla donde esté la ventana</option>
            {screens.map((screen, index) => (
              <option key={screen.name} value={screen.name}>
                {screenName(screen, index)}
              </option>
            ))}
            {reader.screen !== null && !connected && <option value={reader.screen}>Pantalla no conectada</option>}
          </Select>
        </div>
      )}
      <div className="settings-field">
        <h3>Controles del lector</h3>
        <Choice
          label="Controles del lector"
          value={reader.controls}
          options={[
            ["docked", "Con su propio sitio"],
            ["move", "Flotan al mover el ratón"],
            ["edges", "Solo junto a los bordes"],
          ]}
          onChange={(controls) => set({ controls })}
        />
        <p>
          Con su propio sitio nunca tapan la página; a pantalla completa, flotan. La última opción sirve para leer sin
          distracciones. En el lector, un clic en el centro los muestra o los oculta.
        </p>
      </div>
      <Slider
        label="Si flotan, ocultarlos tras"
        value={reader.hideAfter}
        range={HIDE_AFTER}
        step={0.5}
        unit="s"
        onChange={(hideAfter) => set({ hideAfter })}
      />
      <p>Fuera del lector, F11 pone toda la aplicación a pantalla completa.</p>
    </section>
  );
}
