import { Layers, Plus, X } from "lucide-react";
import { useState, type ReactNode } from "react";
import type { PageView } from "../engine";
import { t } from "../i18n";
import type { Fit, PageTransition } from "../preferences";
import { BookControls } from "./book/BookControls";
import type { BookLook } from "./book/look";
import { Choice } from "../controls/Choice";
import { useReturnFocus } from "../controls/popup";
import { Slider } from "../controls/Slider";
import { DIM, STRIP_GAP } from "../settings/settings";
import { Switch } from "../controls/Switch";
import type { ChosenMode } from "./mode";
import { directionOptions, fitOptions, stripFitOptions, transitionOptions, viewOptions } from "./names";
import { PageIndex } from "./PageIndex";
import { ShortcutList } from "./ShortcutList";
import type { Action, Shortcuts } from "./shortcuts";
import type { StripFit } from "./strip/StripView";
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
  const text = t.reader.panel;
  useReturnFocus();
  return (
    <aside className="panel surface" aria-label={text.title}>
      <div className="panel-head">
        <Choice
          label={text.section}
          value={tab}
          options={[
            ["pages", text.pages],
            ...(props.text ? ([["text", text.text]] as const) : []),
            ["settings", text.settings],
            ["shortcuts", text.shortcuts],
          ]}
          onChange={onTab}
        />
        <button className="button icon-only" aria-label={t.common.close} title={t.common.closeKey} onClick={onClose}>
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
  const text = t.reader.panel;
  return (
    <div className="panel-body">
      {view !== "strip" && (
        <Field title={text.direction} hint={text.directionHint}>
          <Choice
            label={text.direction}
            value={mode.rightToLeft ? "rtl" : "ltr"}
            options={directionOptions()}
            onChange={(value) => onMode({ ...mode, rightToLeft: value === "rtl" })}
          />
        </Field>
      )}
      <Field title={t.common.view}>
        <Choice label={t.common.view} value={view} options={viewOptions()} onChange={onView} />
        {(view === "double" || view === "book") && (
          <label className="check">
            <input
              type="checkbox"
              checked={mode.firstAlone}
              onChange={(event) => onMode({ ...mode, firstAlone: event.target.checked })}
            />
            {text.firstAlone}
          </label>
        )}
        <Switch
          label={text.trim}
          hint={text.trimHint}
          checked={mode.trim}
          onChange={props.onTrim}
        />
      </Field>
      {props.seriesSize > 1 && (
        <SeriesMode key={JSON.stringify(mode)} count={props.seriesSize} onApply={props.onSeriesMode} />
      )}
      {view === "strip" && (
        <Field title={t.reader.bars.stripWidth} hint={text.stripHint}>
          <Choice
            label={t.reader.bars.stripWidth}
            value={props.stripFit}
            options={stripFitOptions()}
            onChange={props.onStripFit}
          />
          <Slider
            label={text.stripGap}
            value={props.stripGap}
            range={STRIP_GAP}
            step={4}
            unit="px"
            onChange={props.onStripGap}
          />
        </Field>
      )}
      {(view === "single" || view === "double") && (
        <Field title={t.reader.bars.fit} hint={text.fitHint}>
          <Choice
            label={t.reader.bars.fit}
            value={fit}
            options={fitOptions()}
            onChange={onFit}
          />
        </Field>
      )}
      {(view === "single" || view === "double") && (
        <Field title={text.transition}>
          <Choice
            label={text.transition}
            value={transition}
            options={transitionOptions()}
            onChange={onTransition}
          />
        </Field>
      )}
      <Field title={text.night}>
        <Slider label={text.dim} value={dim} range={DIM} step={5} unit="%" onChange={onDim} />
      </Field>
      <Field title={text.timer} hint={timer.left > 0 ? text.timeLeft(timer.left) : undefined}>
        <Choice
          label={text.timer}
          value={String(timer.chosen)}
          options={TIMER_MINUTES.map((minutes) => [String(minutes), minutes === 0 ? text.noTimer : text.minutes(minutes)] as const)}
          onChange={(value) => setTimer(TIMER_MINUTES.find((minutes) => String(minutes) === value) ?? 0)}
        />
        {timer.chosen !== 0 && (
          <button className="button" onClick={extendTimer}>
            <Plus />
            {text.moreMinutes(EXTRA_MINUTES)}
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
  const text = t.reader.panel;
  const apply = () =>
    onApply().then(
      () => setResult(text.seriesDone(count)),
      (reason) => setResult(text.seriesFailed(String(reason))),
    );
  return (
    <section className="panel-field">
      <button className="button" disabled={result !== null} onClick={() => void apply()}>
        <Layers />
        {text.wholeSeries}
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
