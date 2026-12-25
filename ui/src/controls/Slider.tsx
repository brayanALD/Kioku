import { locale } from "../i18n";
interface Props {
  label: string;
  value: number;
  range: readonly [min: number, max: number];
  step?: number;
  unit: string;
  onChange: (value: number) => void;
}

/** Deslizador con su nombre y su valor a la vista. */
export function Slider({ label, value, range: [min, max], step = 1, unit, onChange }: Props) {
  const text = `${value.toLocaleString(locale())} ${unit}`;
  return (
    <label className="slider">
      <span>
        {label}
        {/* No es un `output`: la etiqueta se quedaría con él y el deslizador, sin nombre. */}
        <span className="slider-value">{text}</span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label={label}
        aria-valuetext={text}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </label>
  );
}
