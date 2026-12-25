import { ArchiveRestore, Save, Undo2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Choice } from "../../controls/Choice";
import { Switch } from "../../controls/Switch";
import { engine, type BackupPreview, type Preferences, type RestoreMode } from "../../engine";
import { locale, t } from "../../i18n";
import { motionAllowed, reloadSettings } from "../store";
import { changesOf, formatBytes } from "./describe";
import { readPreferences, writePreferences } from "./preferences";

const MODES: readonly RestoreMode[] = ["merge", "replace"];

type Stage =
  | { kind: "saved"; text: string }
  | { kind: "preview"; preview: BackupPreview }
  /** `before` son los ajustes que había, si se cambiaron. */
  | { kind: "restored"; before: Preferences | null }
  | { kind: "undone" }
  | null;

const dateOf = (seconds: number) =>
  new Date(seconds * 1000).toLocaleString(locale(), { dateStyle: "long", timeStyle: "short" });
const today = () => {
  const now = new Date();
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((part) => String(part).padStart(2, "0")).join("-");
};

/** Guardar y recuperar lo que se ha hecho con los cómics, sin los cómics. */
export function BackupCard({ onRestored }: { onRestored: () => Promise<void> }) {
  const [stage, setStage] = useState<Stage>(null);
  const [mode, setMode] = useState<RestoreMode>("merge");
  const [withPreferences, setWithPreferences] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const card = useRef<HTMLElement>(null);
  const text = t.settings.backup;
  // Lo que hay que decidir puede quedar por debajo de lo que se ve.
  useEffect(() => {
    if (stage) card.current?.scrollIntoView({ block: "nearest", behavior: motionAllowed() ? "smooth" : "auto" });
  }, [stage]);

  /** Ninguna de estas acciones puede coincidir con otra. */
  async function attempt(work: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (reason) {
      setError(String(reason));
    } finally {
      setBusy(false);
    }
  }

  const save = () =>
    attempt(async () => {
      const saved = await engine.exportBackup(readPreferences(localStorage), today());
      if (!saved) return;
      setStage({ kind: "saved", text: text.savedIn(saved.name, saved.comics, formatBytes(saved.bytes)) });
    });
  const choose = () =>
    attempt(async () => {
      const preview = await engine.chooseBackup();
      if (preview) setStage({ kind: "preview", preview });
    });
  const restore = () =>
    attempt(async () => {
      const { preferences } = await engine.restoreBackup(mode);
      const changes = withPreferences && Object.keys(preferences).length > 0;
      const before = changes ? readPreferences(localStorage) : null;
      if (changes) applyPreferences(preferences);
      setStage({ kind: "restored", before });
      await onRestored();
    });
  const undo = (before: Preferences | null) =>
    attempt(async () => {
      await engine.undoRestore();
      if (before) applyPreferences(before);
      setStage({ kind: "undone" });
      await onRestored();
    });

  return (
    <section ref={card} className="surface settings-card" aria-label={text.title}>
      <div>
        <h2>{text.title}</h2>
        <p>{text.hint}</p>
      </div>
      <div className="data-actions">
        <button className="button primary" disabled={busy} onClick={() => void save()}>
          <Save />
          {text.save}
        </button>
        <button className="button" disabled={busy} onClick={() => void choose()}>
          <ArchiveRestore />
          {text.restore}
        </button>
      </div>
      {error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )}
      {stage?.kind === "saved" && (
        <p className="notice" role="status">
          {stage.text}
        </p>
      )}
      {stage?.kind === "undone" && (
        <p className="notice" role="status">
          {text.undone}
        </p>
      )}
      {stage?.kind === "restored" && (
        <div className="notice" role="status">
          <p>{text.restored}</p>
          <button className="button" disabled={busy} onClick={() => void undo(stage.before)}>
            <Undo2 />
            {t.common.undo}
          </button>
          <button className="button" onClick={() => setStage(null)}>
            {t.common.close}
          </button>
        </div>
      )}
      {stage?.kind === "preview" && (
        <div className="backup-preview">
          <div>
            <h3>{stage.preview.name}</h3>
            <p>{text.from(stage.preview.merge.total, dateOf(stage.preview.created))}</p>
          </div>
          <Choice
            label={text.how}
            value={mode}
            options={MODES.map((option) => [option, text.modes[option]] as const)}
            onChange={setMode}
          />
          <p>{text.explained[mode]}</p>
          <Changes preview={stage.preview} mode={mode} />
          {stage.preview.preferences && (
            <Switch
              label={text.preferences}
              hint={text.preferencesHint}
              checked={withPreferences}
              onChange={setWithPreferences}
            />
          )}
          <div className="data-actions">
            <button className="button primary" disabled={busy} onClick={() => void restore()}>
              {text.go}
            </button>
            <button className="button" disabled={busy} onClick={() => setStage(null)}>
              {t.common.cancel}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

function Changes({ preview, mode }: { preview: BackupPreview; mode: RestoreMode }) {
  const { networks } = preview[mode];
  const lines = changesOf(preview[mode], mode);
  const text = t.settings.backup;
  return (
    <>
      {lines.length === 0 ? (
        <p>
          <strong>{text.nothing}</strong> {text.nothingWhy}
        </p>
      ) : (
        <ul className="backup-changes">
          {lines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )}
      {networks.length > 0 && (
        <p className="notice error">{text.networks(networks.join(", "))}</p>
      )}
    </>
  );
}

function applyPreferences(saved: Preferences) {
  writePreferences(localStorage, saved);
  reloadSettings();
}
