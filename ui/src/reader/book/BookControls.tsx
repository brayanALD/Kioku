import {
  CircleDashed,
  Flame,
  FlameKindling,
  Lamp,
  LampDesk,
  MoonStar,
  RotateCcw,
  SunMedium,
  type LucideIcon,
} from "lucide-react";
import { Choice } from "../../controls/Choice";
import { Fold } from "../../controls/Fold";
import { Slider } from "../../controls/Slider";
import { Switch } from "../../controls/Switch";
import { t } from "../../i18n";
import { motionAllowed } from "../../settings/store";
import { movementOptions } from "../names";
import { ALIVE, defaultLook, LIGHTS, LOOK_RANGES, TABLES, type BookLook, type Light } from "./look";

export const LIGHT_ICONS: Record<Light, LucideIcon> = {
  neutral: CircleDashed,
  day: SunMedium,
  night: MoonStar,
  lamp: LampDesk,
  oil: Lamp,
  candle: Flame,
  fire: FlameKindling,
};

interface Props {
  look: BookLook;
  onChange: (look: BookLook) => void;
}

/** Luz, mesa y movimiento del modo libro; lo demás, en el ajuste fino. Los cambios se ven al momento. */
export function BookControls({ look, onChange }: Props) {
  const text = t.reader.book;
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
        <h3>{text.light}</h3>
        <div className="lights" role="group" aria-label={text.mood}>
          {LIGHTS.map((light) => {
            const Icon = LIGHT_ICONS[light];
            return (
              <button key={light} className="button" aria-pressed={light === look.light} onClick={() => set({ light })}>
                <Icon />
                {text.lights[light]}
              </button>
            );
          })}
        </div>
        {slider("strength", text.strength)}
        {look.light === "neutral" && <p>{text.neutral}</p>}
        {ALIVE[look.light] && (
          <Switch
            label={text.alive}
            hint={look.light === "day" ? text.aliveDay : text.aliveFlame}
            checked={look.flicker}
            onChange={(flicker) => set({ flicker })}
          />
        )}
      </section>
      <section>
        <h3>{text.table}</h3>
        <div className="lights" role="group" aria-label={text.table}>
          {TABLES.map((table) => (
            <button
              key={table}
              className="button"
              aria-pressed={table === look.table}
              onClick={() => set({ table })}
            >
              <span className="swatch" data-table={table} />
              {text.tables[table]}
            </button>
          ))}
        </div>
      </section>
      <section>
        <h3>{text.movement}</h3>
        <h4>{text.turning}</h4>
        <Choice
          label={text.turning}
          value={look.turning}
          options={movementOptions()}
          onChange={(turning) => set({ turning })}
        />
        {look.turning === "system" && !motionAllowed() && (
          <p>{text.turningCalm}</p>
        )}
        <h4>{text.opening}</h4>
        <Choice
          label={text.opening}
          value={look.opening}
          options={movementOptions()}
          onChange={(opening) => set({ opening })}
        />
        <p>
          {text.openingHint}
          {look.opening === "system" && !motionAllowed() && text.openingCalm}
        </p>
      </section>
      <Fold title={text.fine} hint={text.fineHint}>
        <h4>{text.light}</h4>
        {slider("angle", text.angle, "°", 5)}
        {slider("shadow", text.shadow)}
        {look.light !== "neutral" && slider("keepColor", text.keepColor)}
        <h4>{text.paper}</h4>
        {slider("paper", text.texture)}
        {slider("gloss", text.gloss)}
        {look.light !== "neutral" && slider("through", text.through)}
        {slider("curve", text.curve)}
        {slider("tilt", text.tilt, "°")}
        <Switch
          label={text.thickness}
          hint={text.thicknessHint}
          checked={look.thickness}
          onChange={(thickness) => set({ thickness })}
        />
        <h4>{text.movement}</h4>
        <Slider
          label={text.duration}
          value={look.duration / 1000}
          range={[LOOK_RANGES.duration[0] / 1000, LOOK_RANGES.duration[1] / 1000]}
          step={0.1}
          unit="s"
          onChange={(seconds) => set({ duration: Math.round(seconds * 1000) })}
        />
      </Fold>
      <button className="button" onClick={() => onChange(defaultLook())}>
        <RotateCcw />
        {text.restore}
      </button>
    </div>
  );
}
