import { Blinds, Flame, Lamp, RotateCcw, Sun } from "lucide-react";
import { Choice } from "../../controls/Choice";
import { Slider } from "../../controls/Slider";
import { Switch } from "../../controls/Switch";
import { motionAllowed } from "../../settings/store";
import { defaultLook, LOOK_RANGES, type BookLook } from "./look";

const LIGHT_OPTIONS = [
  ["neutral", "Neutra", Sun],
  ["lamp", "Lámpara", Lamp],
  ["candle", "Vela", Flame],
  ["window", "Ventana", Blinds],
] as const;

interface Props {
  look: BookLook;
  onChange: (look: BookLook) => void;
}

/** Luz, papel y movimiento del modo libro. Los cambios se ven al momento. */
export function BookControls({ look, onChange }: Props) {
  const set = (change: Partial<BookLook>) => onChange({ ...look, ...change });
  const slider = (name: keyof typeof LOOK_RANGES, label: string, unit = "%", step = 1) => (
    <Slider
      label={label}
      value={look[name]}
      range={LOOK_RANGES[name]}
      step={step}
      unit={unit}
      onChange={(value) => set({ [name]: value })}
    />
  );
  return (
    <div className="book-controls">
      <section>
        <h3>Luz</h3>
        <div className="lights" role="group" aria-label="Ambiente">
          {LIGHT_OPTIONS.map(([light, name, Icon]) => (
            <button
              key={light}
              className="button"
              aria-pressed={light === look.light}
              onClick={() => set({ light })}
            >
              <Icon />
              {name}
            </button>
          ))}
        </div>
        {slider("strength", "Intensidad")}
        {slider("angle", "Dirección", "°", 5)}
        {slider("shadow", "Sombras")}
        {look.light === "neutral" ? (
          <p>La luz neutra respeta los colores del cómic.</p>
        ) : (
          slider("keepColor", "Conservar los colores")
        )}
        {look.light === "candle" && (
          <Switch
            label="Llama viva"
            hint="La luz tiembla mientras lees. Gasta algo más de batería."
            checked={look.flicker}
            onChange={(flicker) => set({ flicker })}
          />
        )}
      </section>
      <section>
        <h3>Papel</h3>
        {slider("paper", "Textura")}
        {slider("gloss", "Brillo")}
        {slider("curve", "Curvatura")}
        {slider("tilt", "Inclinación del libro", "°")}
        <Switch
          label="Grosor del libro"
          hint="Muestra el canto de las hojas y la tapa."
          checked={look.thickness}
          onChange={(thickness) => set({ thickness })}
        />
      </section>
      <section>
        <h3>Movimiento</h3>
        <Choice
          label="Girar la hoja al pasar página"
          value={look.turning}
          options={[
            ["on", "Girar siempre"],
            ["system", "Según Windows"],
            ["off", "No girar"],
          ]}
          onChange={(turning) => set({ turning })}
        />
        {look.turning === "system" && !motionAllowed() && (
          <p>Windows tiene las animaciones reducidas: ahora la hoja no gira sola. Siempre puedes arrastrarla.</p>
        )}
        <Slider
          label="Duración al pasar la hoja"
          value={look.duration / 1000}
          range={[LOOK_RANGES.duration[0] / 1000, LOOK_RANGES.duration[1] / 1000]}
          step={0.1}
          unit="s"
          onChange={(seconds) => set({ duration: Math.round(seconds * 1000) })}
        />
      </section>
      <button className="button" onClick={() => onChange(defaultLook())}>
        <RotateCcw />
        Restaurar luz y papel
      </button>
    </div>
  );
}
