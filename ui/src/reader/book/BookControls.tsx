import { CircleDashed, Flame, FlameKindling, Lamp, LampDesk, MoonStar, RotateCcw, SunMedium } from "lucide-react";
import { Choice } from "../../controls/Choice";
import { Fold } from "../../controls/Fold";
import { Slider } from "../../controls/Slider";
import { Switch } from "../../controls/Switch";
import { motionAllowed } from "../../settings/store";
import { ALIVE, defaultLook, LOOK_RANGES, type BookLook, type Table } from "./look";
import { MOVEMENT_OPTIONS } from "../names";

/** En el mismo orden que `LIGHTS`. */
export const LIGHT_OPTIONS = [
  ["neutral", "Neutra", CircleDashed],
  ["day", "Día", SunMedium],
  ["night", "Noche", MoonStar],
  ["lamp", "Lámpara", LampDesk],
  ["oil", "Quinqué", Lamp],
  ["candle", "Vela", Flame],
  ["fire", "Chimenea", FlameKindling],
] as const;

const TABLE_OPTIONS = [
  ["walnut", "Nogal"],
  ["oak", "Roble"],
  ["cloth", "Paño"],
  ["plain", "Lisa"],
] as const satisfies readonly (readonly [Table, string])[];

interface Props {
  look: BookLook;
  onChange: (look: BookLook) => void;
}

/** Luz, mesa y movimiento del modo libro; lo demás, en el ajuste fino. Los cambios se ven al momento. */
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
        {look.light === "neutral" && <p>La luz neutra respeta los colores del cómic.</p>}
        {ALIVE[look.light] && (
          <Switch
            label="Luz viva"
            hint={`${look.light === "day" ? "Las hojas de fuera se mecen" : "La llama tiembla"} mientras lees. Gasta algo más de batería.`}
            checked={look.flicker}
            onChange={(flicker) => set({ flicker })}
          />
        )}
      </section>
      <section>
        <h3>Mesa</h3>
        <div className="lights" role="group" aria-label="Mesa">
          {TABLE_OPTIONS.map(([table, name]) => (
            <button
              key={table}
              className="button"
              aria-pressed={table === look.table}
              onClick={() => set({ table })}
            >
              <span className="swatch" data-table={table} />
              {name}
            </button>
          ))}
        </div>
      </section>
      <section>
        <h3>Movimiento</h3>
        <h4>Girar la hoja al pasar página</h4>
        <Choice
          label="Girar la hoja al pasar página"
          value={look.turning}
          options={MOVEMENT_OPTIONS}
          onChange={(turning) => set({ turning })}
        />
        {look.turning === "system" && !motionAllowed() && (
          <p>Windows tiene las animaciones reducidas: ahora la hoja no gira sola. Siempre puedes arrastrarla.</p>
        )}
        <h4>Abrir y cerrar el libro</h4>
        <Choice
          label="Abrir y cerrar el libro"
          value={look.opening}
          options={MOVEMENT_OPTIONS}
          onChange={(opening) => set({ opening })}
        />
        <p>
          Al entrar, la portada sale de la biblioteca y el libro se abre por tu página.
          {look.opening === "system" && !motionAllowed() && " Ahora Windows pide menos movimiento y aparece ya abierto."}
        </p>
      </section>
      <Fold title="Ajuste fino" hint="Sombras, papel y duración">
        <h4>Luz</h4>
        {slider("angle", "Dirección", "°", 5)}
        {slider("shadow", "Sombras")}
        {look.light !== "neutral" && slider("keepColor", "Conservar los colores")}
        <h4>Papel</h4>
        {slider("paper", "Textura")}
        {slider("gloss", "Brillo")}
        {look.light !== "neutral" && slider("through", "Trasluz")}
        {slider("curve", "Curvatura")}
        {slider("tilt", "Inclinación del libro", "°")}
        <Switch
          label="Grosor del libro"
          hint="Muestra el canto de las hojas y la tapa."
          checked={look.thickness}
          onChange={(thickness) => set({ thickness })}
        />
        <h4>Movimiento</h4>
        <Slider
          label="Duración al pasar la hoja"
          value={look.duration / 1000}
          range={[LOOK_RANGES.duration[0] / 1000, LOOK_RANGES.duration[1] / 1000]}
          step={0.1}
          unit="s"
          onChange={(seconds) => set({ duration: Math.round(seconds * 1000) })}
        />
      </Fold>
      <button className="button" onClick={() => onChange(defaultLook())}>
        <RotateCcw />
        Restaurar el libro
      </button>
    </div>
  );
}
