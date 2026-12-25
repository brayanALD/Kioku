import { ArchiveRestore, Save, Undo2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Choice } from "../../controls/Choice";
import { Switch } from "../../controls/Switch";
import { engine, type BackupPreview, type Preferences, type RestoreMode } from "../../engine";
import { motionAllowed, reloadSettings } from "../store";
import { changesOf, formatBytes } from "./describe";
import { readPreferences, writePreferences } from "./preferences";

const MODES = [
  ["merge", "Sumarla a lo que hay"],
  ["replace", "Volver a la copia"],
] as const satisfies readonly (readonly [RestoreMode, string])[];

const EXPLAINED: Record<RestoreMode, string> = {
  merge: "No se pierde nada. De cada cómic queda la lectura más reciente, y los marcadores y las colecciones se juntan.",
  replace:
    "Los cómics de la copia, las colecciones y el Bento quedan como estaban entonces. Los cómics añadidos después no se tocan.",
};

type Stage =
  | { kind: "saved"; text: string }
  | { kind: "preview"; preview: BackupPreview }
  /** `before` son los ajustes que había, si se cambiaron. */
  | { kind: "restored"; before: Preferences | null }
  | { kind: "undone" }
  | null;

const dateFormat = new Intl.DateTimeFormat("es", { dateStyle: "long", timeStyle: "short" });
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
      const comics = saved.comics === 1 ? "1 cómic" : `${saved.comics} cómics`;
      setStage({ kind: "saved", text: `Guardada en «${saved.name}»: ${comics}, ${formatBytes(saved.bytes)}.` });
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
    <section ref={card} className="surface settings-card" aria-label="Copia de seguridad">
      <div>
        <h2>Copia de seguridad</h2>
        <p>
          Guarda en un archivo tu progreso, marcadores, colecciones, datos corregidos, el Bento y los ajustes. Los cómics
          no van dentro: siguen en sus carpetas.
        </p>
      </div>
      <div className="data-actions">
        <button className="button primary" disabled={busy} onClick={() => void save()}>
          <Save />
          Guardar una copia…
        </button>
        <button className="button" disabled={busy} onClick={() => void choose()}>
          <ArchiveRestore />
          Recuperar una copia…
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
          Tu biblioteca vuelve a estar como antes de recuperar la copia.
        </p>
      )}
      {stage?.kind === "restored" && (
        <div className="notice" role="status">
          <p>Copia recuperada.</p>
          <button className="button" disabled={busy} onClick={() => void undo(stage.before)}>
            <Undo2 />
            Deshacer
          </button>
          <button className="button" onClick={() => setStage(null)}>
            Cerrar
          </button>
        </div>
      )}
      {stage?.kind === "preview" && (
        <div className="backup-preview">
          <div>
            <h3>{stage.preview.name}</h3>
            <p>
              {stage.preview.merge.total === 1 ? "1 cómic" : `${stage.preview.merge.total} cómics`}, del{" "}
              {dateFormat.format(stage.preview.created * 1000)}.
            </p>
          </div>
          <Choice label="Cómo recuperarla" value={mode} options={MODES} onChange={setMode} />
          <p>{EXPLAINED[mode]}</p>
          <Changes preview={stage.preview} mode={mode} />
          {stage.preview.preferences && (
            <Switch
              label="Recuperar también los ajustes de Kioku"
              hint="Apariencia, lectura, libro y atajos."
              checked={withPreferences}
              onChange={setWithPreferences}
            />
          )}
          <div className="data-actions">
            <button className="button primary" disabled={busy} onClick={() => void restore()}>
              Recuperar
            </button>
            <button className="button" disabled={busy} onClick={() => setStage(null)}>
              Cancelar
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
  return (
    <>
      {lines.length === 0 ? (
        <p>
          <strong>En la biblioteca no cambia nada:</strong> ya está todo.
        </p>
      ) : (
        <ul className="backup-changes">
          {lines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )}
      {networks.length > 0 && (
        <p className="notice error">
          Esta copia añade carpetas de red a las que Kioku se conectará: {networks.join(", ")}. Sigue solo si las
          reconoces.
        </p>
      )}
    </>
  );
}

function applyPreferences(saved: Preferences) {
  writePreferences(localStorage, saved);
  reloadSettings();
}
