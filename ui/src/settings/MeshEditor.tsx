import { Minus, Plus, RotateCcw, Save, Trash2 } from "lucide-react";
import { useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import { Slider } from "../controls/Slider";
import { Switch } from "../controls/Switch";
import { isHex, MIN_CONTRAST } from "../theme/color";
import {
  defaultMesh,
  LIMITS,
  MAX_POINTS,
  meshBackground,
  meshContrast,
  MIN_POINTS,
  PRESETS,
  type Mesh,
  type MeshPoint,
} from "../theme/mesh";
import type { Tone } from "../theme/themes";
import { MAX_NAME_LENGTH, saveMesh, type SavedMesh, type Settings } from "./settings";

const KEY_STEP = 2;
const MOVES: Record<string, readonly [number, number]> = {
  ArrowLeft: [-KEY_STEP, 0],
  ArrowRight: [KEY_STEP, 0],
  ArrowUp: [0, -KEY_STEP],
  ArrowDown: [0, KEY_STEP],
};
const NUMBER = new Intl.NumberFormat("es", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

interface Props {
  tone: Tone;
  mesh: Mesh;
  saved: SavedMesh[];
  onMesh: (mesh: Mesh) => void;
  draft: Settings;
  onDraft: (draft: Settings) => void;
}

/** Edita los colores del fondo de cristal. */
export function MeshEditor({ tone, mesh, saved, onMesh, draft, onDraft }: Props) {
  const [name, setName] = useState<string | null>(null);
  const [selected, setSelected] = useState(0);
  const area = useRef<HTMLDivElement>(null);
  const dragging = useRef<number | null>(null);

  const set = (change: Partial<Mesh>) => onMesh({ ...mesh, ...change });
  const setPoint = (index: number, change: Partial<MeshPoint>) =>
    set({ points: mesh.points.map((point, other) => (other === index ? { ...point, ...change } : point)) });

  function drag(event: PointerEvent) {
    const index = dragging.current;
    const box = area.current?.getBoundingClientRect();
    if (index === null || !box) return;
    const percent = (position: number, start: number, size: number) =>
      Math.round(Math.min(Math.max(((position - start) / size) * 100, 0), 100));
    setPoint(index, {
      x: percent(event.clientX, box.left, box.width),
      y: percent(event.clientY, box.top, box.height),
    });
  }

  function moveWithKeys(event: KeyboardEvent, index: number) {
    const move = MOVES[event.key];
    const point = mesh.points[index];
    if (!move || !point) return;
    event.preventDefault();
    const clamp = (value: number) => Math.min(Math.max(value, 0), 100);
    setPoint(index, { x: clamp(point.x + move[0]), y: clamp(point.y + move[1]) });
  }

  const contrast = meshContrast(mesh, tone);
  const own = saved.filter((item) => item.tone === tone);
  const same = (other: Mesh) => JSON.stringify(other) === JSON.stringify(mesh);
  const preview = {
    "--mesh": meshBackground(mesh),
    "--mesh-opacity": mesh.opacity / 100,
    "--glass-blur": `${mesh.blur}px`,
    "--glass-alpha": `${mesh.glass}%`,
  } as CSSProperties;

  return (
    <div className="mesh-editor">
      <div className="mesh-canvas">
        <div>
          <h2>Fondo de color</h2>
          <p>Arrastra los puntos, o muévelos con las flechas. Solo se ve en los temas de cristal.</p>
        </div>
        <div ref={area} className="mesh-area" data-theme={`glass-${tone}`} style={preview}>
          <div className="mesh-fill" aria-hidden="true" />
          <div className="mesh-sample surface">
            <strong>Vista previa</strong>
            <span>Así se leerá el texto sobre el cristal</span>
          </div>
          {mesh.points.map((point, index) => (
            <button
              key={index}
              className="mesh-point"
              aria-label={`Color ${index + 1}`}
              aria-pressed={index === selected}
              style={{ left: `${point.x}%`, top: `${point.y}%`, background: point.color }}
              onPointerDown={(event) => {
                dragging.current = index;
                setSelected(index);
                event.currentTarget.setPointerCapture(event.pointerId);
              }}
              onPointerMove={drag}
              onPointerUp={() => (dragging.current = null)}
              onPointerCancel={() => (dragging.current = null)}
              onKeyDown={(event) => moveWithKeys(event, index)}
              onFocus={() => setSelected(index)}
            />
          ))}
        </div>
        <p role="status" className={contrast < MIN_CONTRAST ? "mesh-contrast low" : "mesh-contrast"}>
          <strong>Contraste {NUMBER.format(Math.floor(contrast * 10) / 10)} a 1</strong>
          {contrast < MIN_CONTRAST
            ? "Poco legible. Sube la opacidad del cristal o cambia el color."
            : "Se lee bien en todo el fondo."}
        </p>
      </div>

      <div className="mesh-controls">
        <div className="settings-field">
          <h3>Combinaciones</h3>
          <div className="mesh-presets">
            {[...PRESETS[tone], ...own].map((preset, index) => (
              <button
                key={`${index}-${preset.name}`}
                className="mesh-preset"
                aria-pressed={same(preset.mesh)}
                onClick={() => {
                  setSelected(0);
                  onMesh(structuredClone(preset.mesh));
                }}
              >
                <span
                  style={{
                    background: `linear-gradient(120deg, ${preset.mesh.points.map(({ color }) => color).join(", ")})`,
                  }}
                />
                {preset.name}
              </button>
            ))}
          </div>
        </div>

        <div className="settings-field">
          <h3>Colores</h3>
          <div className="mesh-colors">
            {mesh.points.map((point, index) => (
              <label
                key={index}
                className="mesh-color"
                data-chosen={index === selected}
                style={{ background: point.color }}
              >
                <input
                  type="color"
                  aria-label={`Cambiar el color ${index + 1}`}
                  value={point.color}
                  onFocus={() => setSelected(index)}
                  onChange={(event) => isHex(event.target.value) && setPoint(index, { color: event.target.value })}
                />
              </label>
            ))}
            <button
              className="button icon-only"
              aria-label="Añadir un color"
              title="Añadir un color"
              disabled={mesh.points.length >= MAX_POINTS}
              onClick={() => {
                const color = mesh.points[selected]?.color ?? "#808080";
                setSelected(mesh.points.length);
                set({ points: [...mesh.points, { x: 50, y: 50, color }] });
              }}
            >
              <Plus />
            </button>
            <button
              className="button icon-only"
              aria-label="Quitar el color elegido"
              title="Quitar el color elegido"
              disabled={mesh.points.length <= MIN_POINTS}
              onClick={() => {
                set({ points: mesh.points.filter((_, index) => index !== selected) });
                setSelected(0);
              }}
            >
              <Minus />
            </button>
          </div>
        </div>

        <Slider
          label="Intensidad del color"
          value={mesh.intensity}
          range={LIMITS.intensity}
          unit="%"
          onChange={(intensity) => set({ intensity })}
        />
        <Slider
          label="Opacidad del fondo"
          value={mesh.opacity}
          range={LIMITS.opacity}
          unit="%"
          onChange={(opacity) => set({ opacity })}
        />
        <Slider
          label="Desenfoque del cristal"
          value={mesh.blur}
          range={LIMITS.blur}
          unit="px"
          onChange={(blur) => set({ blur })}
        />
        <Slider
          label="Opacidad del cristal"
          value={mesh.glass}
          range={LIMITS.glass}
          unit="%"
          onChange={(glass) => set({ glass })}
        />
        <Switch
          label="Fondo en movimiento"
          hint="Los colores se desplazan despacio. Gasta algo más de batería."
          checked={draft.meshMotion}
          onChange={(meshMotion) => onDraft({ ...draft, meshMotion })}
        />

        {name === null ? (
          <div className="mesh-actions">
            <button className="button" onClick={() => setName("")}>
              <Save />
              Guardar combinación
            </button>
            <button className="button" disabled={same(defaultMesh(tone))} onClick={() => onMesh(defaultMesh(tone))}>
              <RotateCcw />
              Restaurar
            </button>
            {own.some((item) => same(item.mesh)) && (
              <button
                className="button"
                onClick={() =>
                  onDraft({
                    ...draft,
                    savedMeshes: draft.savedMeshes.filter((item) => item.tone !== tone || !same(item.mesh)),
                  })
                }
              >
                <Trash2 />
                Borrar esta
              </button>
            )}
          </div>
        ) : (
          <form
            className="mesh-actions"
            onSubmit={(event) => {
              event.preventDefault();
              onDraft(saveMesh(draft, tone, name));
              setName(null);
            }}
            onKeyDown={(event) => {
              if (event.key !== "Escape") return;
              event.preventDefault();
              setName(null);
            }}
          >
            <input
              className="field"
              aria-label="Nombre de la combinación"
              placeholder="Nombre de la combinación"
              autoFocus
              maxLength={MAX_NAME_LENGTH}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
            <button type="button" className="button" onClick={() => setName(null)}>
              Cancelar
            </button>
            <button className="button primary" disabled={name.trim() === ""}>
              Guardar
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
