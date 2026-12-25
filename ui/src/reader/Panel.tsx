import { Layers, Plus, X } from "lucide-react";
import { useState, type ReactNode } from "react";
import type { PageView } from "../engine";
import { FITS, type Fit, type PageTransition } from "../preferences";
import { BookControls } from "./book/BookControls";
import type { BookLook } from "./book/look";
import { Choice } from "../controls/Choice";
import { useReturnFocus } from "../controls/popup";
import { Slider } from "../controls/Slider";
import { DIM, STRIP_GAP } from "../settings/settings";
import { Switch } from "../controls/Switch";
import type { ChosenMode } from "./mode";
import { FIT_NAMES, STRIP_FIT_NAMES, TRANSITION_OPTIONS, VIEW_NAMES } from "./names";
import { PageIndex } from "./PageIndex";
import { ShortcutList } from "./ShortcutList";
import type { Action, Shortcuts } from "./shortcuts";
import { STRIP_FITS, type StripFit } from "./strip/StripView";
import { TextPanel } from "./TextPanel";
import { EXTRA_MINUTES, extendTimer, setTimer, TIMER_MINUTES, type useTimer } from "./timer";
import type { useTextSearch } from "./useTextSearch";

export type PanelTab = "pages" | "text" | "settings" | "shortcuts";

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
  stripFit: StripFit;
  onStripFit: (fit: StripFit) => void;
  stripGap: number;
  onStripGap: (gap: number) => void;
  onTrim: (trim: boolean) => void;
  /** `null` si el formato no guarda texto. */
  text: ReturnType<typeof useTextSearch> | null;
  onHit: (index: number) => void;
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
  useReturnFocus();
  return (
    <aside className="panel surface" aria-label="Opciones del lector">
      <div className="panel-head">
        <Choice
          label="Sección"
          value={tab}
          options={[
            ["pages", "Páginas"],
            ...(props.text ? ([["text", "Texto"]] as const) : []),
            ["settings", "Ajustes"],
            ["shortcuts", "Atajos"],
          ]}
          onChange={onTab}
        />
        <button className="button icon-only" aria-label="Cerrar" title="Cerrar (Esc)" onClick={onClose}>
          <X />
        </button>
      </div>
      {tab === "pages" && <PageIndex {...props} />}
      {tab === "text" && props.text && <TextPanel text={props.text} pageCount={props.pageCount} onHit={props.onHit} />}
      {tab === "settings" && <Settings {...props} />}
      {tab === "shortcuts" && <ShortcutList {...props} />}
    </aside>
  );
}

function Settings(props: Props) {
  const { mode, onMode, view, onView, look, onLook, fit, onFit, transition, onTransition, dim, onDim, timer } = props;
  return (
    <div className="panel-body">
      {view !== "strip" && (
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
      )}
      <Field title="Vista">
        <Choice label="Vista" value={view} options={VIEW_NAMES} onChange={onView} />
        {(view === "double" || view === "book") && (
          <label className="check">
            <input
              type="checkbox"
              checked={mode.firstAlone}
              onChange={(event) => onMode({ ...mode, firstAlone: event.target.checked })}
            />
            Mostrar la portada sola. Cámbialo si las parejas no coinciden.
          </label>
        )}
        <Switch
          label="Sin márgenes vacíos"
          hint="El dibujo se ve más grande. El archivo no cambia."
          checked={mode.trim}
          onChange={props.onTrim}
        />
      </Field>
      {props.seriesSize > 1 && (
        <SeriesMode key={JSON.stringify(mode)} count={props.seriesSize} onApply={props.onSeriesMode} />
      )}
      {view === "strip" && (
        <Field title="Ancho de la tira" hint="Se aplica a todos los cómics en vertical.">
          <Choice
            label="Ancho de la tira"
            value={props.stripFit}
            options={STRIP_FITS.map((option) => [option, STRIP_FIT_NAMES[option]] as const)}
            onChange={props.onStripFit}
          />
          <Slider
            label="Espacio entre páginas"
            value={props.stripGap}
            range={STRIP_GAP}
            step={4}
            unit="px"
            onChange={props.onStripGap}
          />
        </Field>
      )}
      {(view === "single" || view === "double") && (
        <Field title="Ajuste de página" hint="Se aplica a todos los cómics.">
          <Choice
            label="Ajuste de página"
            value={fit}
            options={FITS.map((option) => [option, FIT_NAMES[option]] as const)}
            onChange={onFit}
          />
        </Field>
      )}
      {(view === "single" || view === "double") && (
        <Field title="Efecto al pasar página">
          <Choice
            label="Efecto al pasar página"
            value={transition}
            options={TRANSITION_OPTIONS}
            onChange={onTransition}
          />
        </Field>
      )}
      <Field title="Leer de noche">
        <Slider label="Atenuar las páginas" value={dim} range={DIM} step={5} unit="%" onChange={onDim} />
      </Field>
      <Field title="Temporizador" hint={timer.left > 0 ? `Quedan ${timer.left} min.` : undefined}>
        <Choice
          label="Temporizador"
          value={String(timer.chosen)}
          options={TIMER_MINUTES.map((minutes) => [String(minutes), minutes === 0 ? "No" : `${minutes} min`] as const)}
          onChange={(value) => setTimer(TIMER_MINUTES.find((minutes) => String(minutes) === value) ?? 0)}
        />
        {timer.chosen !== 0 && (
          <button className="button" onClick={extendTimer}>
            <Plus />
            {EXTRA_MINUTES} minutos más
          </button>
        )}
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
        Usar así toda la serie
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
