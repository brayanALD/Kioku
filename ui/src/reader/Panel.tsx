import { Layers, X } from "lucide-react";
import { useState, type ReactNode } from "react";
import type { PageView } from "../engine";
import { FITS, turnEffect, type Fit, type PageTransition } from "../preferences";
import { BookControls } from "./book/BookControls";
import type { BookLook } from "./book/look";
import { Choice } from "../controls/Choice";
import { Slider } from "../controls/Slider";
import { DIM } from "../settings/settings";
import type { ChosenMode } from "./mode";
import { PageIndex } from "./PageIndex";
import { ShortcutList } from "./ShortcutList";
import type { Action, Shortcuts } from "./shortcuts";
import { setTimer, TIMER_MINUTES, type useTimer } from "./timer";

export type PanelTab = "pages" | "settings" | "shortcuts";

export const FIT_NAMES: Record<Fit, string> = {
  screen: "Página entera",
  width: "Ancho",
  height: "Alto",
  original: "Tamaño real",
};

export const VIEW_NAMES = [
  ["single", "Una"],
  ["double", "Dos"],
  ["book", "Libro"],
] as const satisfies readonly (readonly [PageView, string])[];

export const TRANSITION_OPTIONS = [
  ["system", "Como el resto"],
  ["on", "Deslizar"],
  ["fade", "Fundir"],
  ["off", "Ninguna"],
] as const;

interface Props {
  tab: PanelTab;
  onTab: (tab: PanelTab) => void;
  onClose: () => void;
  openedId: number;
  pageCount: number;
  visiblePages: number[];
  bookmarks: number[];
  onPage: (page: number) => void;
  mode: ChosenMode;
  onMode: (mode: ChosenMode) => void;
  /** Cómics de su serie, contando este. */
  seriesSize: number;
  /** Aplica su sentido y su vista al resto de la serie. */
  onSeriesMode: () => Promise<void>;
  view: PageView;
  onView: (view: PageView) => void;
  look: BookLook;
  onLook: (look: BookLook) => void;
  fit: Fit;
  onFit: (fit: Fit) => void;
  transition: PageTransition;
  onTransition: (transition: PageTransition) => void;
  dim: number;
  onDim: (dim: number) => void;
  timer: ReturnType<typeof useTimer>;
  shortcuts: Shortcuts;
  onAssign: (action: Action, key: string) => void;
  onRestore: () => void;
}

export function Panel(props: Props) {
  const { tab, onTab, onClose } = props;
  return (
    <aside className="panel surface" aria-label="Opciones del lector">
      <div className="panel-head">
        <Choice
          label="Sección"
          value={tab}
          options={[
            ["pages", "Páginas"],
            ["settings", "Ajustes"],
            ["shortcuts", "Atajos"],
          ]}
          onChange={onTab}
        />
        <button className="button icon-only" aria-label="Cerrar" title="Cerrar" onClick={onClose}>
          <X />
        </button>
      </div>
      {tab === "pages" && <PageIndex {...props} />}
      {tab === "settings" && <Settings {...props} />}
      {tab === "shortcuts" && <ShortcutList {...props} />}
    </aside>
  );
}

function Settings(props: Props) {
  const { mode, onMode, view, onView, look, onLook, fit, onFit, transition, onTransition, dim, onDim, timer } = props;
  return (
    <div className="panel-body">
      <Field title="Sentido de lectura" hint="Solo cambia en este cómic.">
        <Choice
          label="Sentido de lectura"
          value={mode.rightToLeft ? "rtl" : "ltr"}
          options={[
            ["ltr", "Occidental →"],
            ["rtl", "← Manga"],
          ]}
          onChange={(value) => onMode({ ...mode, rightToLeft: value === "rtl" })}
        />
      </Field>
      <Field title="Vista">
        <Choice label="Vista" value={view} options={VIEW_NAMES} onChange={onView} />
        {view !== "single" && (
          <label className="check">
            <input
              type="checkbox"
              checked={mode.firstAlone}
              onChange={(event) => onMode({ ...mode, firstAlone: event.target.checked })}
            />
            Mostrar la portada sola. Cámbialo si las parejas no coinciden.
          </label>
        )}
      </Field>
      {props.seriesSize > 1 && (
        <SeriesMode key={JSON.stringify(mode)} count={props.seriesSize} onApply={props.onSeriesMode} />
      )}
      {view !== "book" && (
        <Field title="Ajuste de página" hint="Se aplica a todos los cómics.">
          <Choice
            label="Ajuste de página"
            value={fit}
            options={FITS.map((option) => [option, FIT_NAMES[option]] as const)}
            onChange={onFit}
          />
        </Field>
      )}
      <Field title="Transición al pasar página">
        <Choice
          label="Transición al pasar página"
          value={transition}
          options={TRANSITION_OPTIONS}
          onChange={onTransition}
        />
        {view === "book" && !turnEffect(transition) && (
          <p>La hoja no gira sola. Elige "Deslizar" para verla girar, o arrástrala.</p>
        )}
      </Field>
      <Field title="Leer de noche">
        <Slider label="Atenuar las páginas" value={dim} range={DIM} step={5} unit="%" onChange={onDim} />
      </Field>
      <Field title="Temporizador" hint={timer.left > 0 ? `Quedan ${timer.left} min.` : undefined}>
        <Choice
          label="Temporizador"
          value={String(timer.minutes)}
          options={TIMER_MINUTES.map((minutes) => [String(minutes), minutes === 0 ? "No" : `${minutes} min`] as const)}
          onChange={(value) => setTimer(TIMER_MINUTES.find((minutes) => String(minutes) === value) ?? 0)}
        />
      </Field>
      {view === "book" && <BookControls look={look} onChange={onLook} />}
    </div>
  );
}

/** Aplicar a la serie es siempre una decisión expresa: nada se hereda por su cuenta. */
function SeriesMode({ count, onApply }: { count: number; onApply: () => Promise<void> }) {
  const [result, setResult] = useState<string | null>(null);
  const apply = () =>
    onApply().then(
      () => setResult(`Los ${count} cómics de la serie se abrirán así.`),
      (reason) => setResult(`No se pudo aplicar. ${reason}`),
    );
  return (
    <section className="panel-field">
      <button className="button" disabled={result !== null} onClick={() => void apply()}>
        <Layers />
        Usar este sentido y vista en toda la serie
      </button>
      {result && <p role="status">{result}</p>}
    </section>
  );
}

function Field({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="panel-field">
      <h2>{title}</h2>
      {children}
      {hint && <p>{hint}</p>}
    </section>
  );
}
