import { useEffect, useState, type ReactNode } from "react";
import { t } from "../i18n";
import { saveSettings, useSettings } from "../settings/store";
import { store, useStored } from "../stored";
import { EXTRA_MINUTES, extendTimer, setTimer, type useTimer } from "./timer";

/** Ya se explicó por qué las hojas del libro no giran solas. */
const STILL_LEAVES_KEY = "kioku.stillLeaves";
/** Ya se explicó, al abrir el primer cómic, cómo se pasa página. */
const GESTURES_KEY = "kioku.gestures";

interface Props {
  /** El libro está a la vista y Windows ha pedido que nada se mueva. */
  stillLeaves: boolean;
  /** Este equipo no puede dibujar el libro. */
  noBook: boolean;
  /** Cómo se avanza en la vista actual. */
  gestures: "pages" | "strip";
  /** Ya se ha cambiado de página. */
  moved: boolean;
  onShortcuts: () => void;
  /** Se abrió desde Windows y no estaba en la biblioteca. */
  guest: { stays: boolean } | null;
  onGuest: (stays: boolean) => void;
  timer: ReturnType<typeof useTimer>;
  onFinish: () => void;
  error: string | null;
}

/** Avisos sobre la página. De uno en uno: el más importante primero. */
export function Notices(props: Props) {
  const { stillLeaves, noBook, gestures, moved, onShortcuts, guest, onGuest, timer, onFinish, error } = props;
  const settings = useSettings();
  const explained = useStored(STILL_LEAVES_KEY) !== null;
  const knowsGestures = useStored(GESTURES_KEY) !== null;
  useEffect(() => {
    if (moved) store(GESTURES_KEY, "1");
  }, [moved]);
  const [seen, setSeen] = useState({ book: false, guest: false });
  const text = t.reader.notices;
  const { gotIt } = t.common;

  if (error) {
    return (
      <p className="notice error reader-message" role="alert">
        {error}
      </p>
    );
  }
  if (timer.finished) {
    return (
      <Notice text={text.timeUp(timer.minutes)}>
        <button className="button" onClick={extendTimer}>
          {t.reader.panel.moreMinutes(EXTRA_MINUTES)}
        </button>
        <button className="button" onClick={() => setTimer(0)}>
          {text.keepReading}
        </button>
        <button
          className="button primary"
          onClick={() => {
            setTimer(0);
            onFinish();
          }}
        >
          {text.finish}
        </button>
      </Notice>
    );
  }
  if (guest && !seen.guest) {
    return (
      <Notice text={guest.stays ? text.guestStays : text.guestLeaves}>
        <button className="button" onClick={() => onGuest(!guest.stays)}>
          {guest.stays ? text.dontKeep : text.keep}
        </button>
        <button className="button primary" onClick={() => setSeen({ ...seen, guest: true })}>
          {gotIt}
        </button>
      </Notice>
    );
  }
  if (noBook && !seen.book) {
    return (
      <Notice text={text.noBook}>
        <button className="button" onClick={() => setSeen({ ...seen, book: true })}>
          {gotIt}
        </button>
      </Notice>
    );
  }
  if (!knowsGestures && !moved) {
    return (
      <Notice text={text.gestures[gestures]}>
        <button
          className="button"
          onClick={() => {
            store(GESTURES_KEY, "1");
            onShortcuts();
          }}
        >
          {text.seeShortcuts}
        </button>
        <button className="button primary" onClick={() => store(GESTURES_KEY, "1")}>
          {gotIt}
        </button>
      </Notice>
    );
  }
  if (stillLeaves && !explained) {
    return (
      <Notice text={text.stillLeaves}>
        <button
          className="button primary"
          onClick={() => saveSettings({ ...settings, book: { ...settings.book, turning: "on" } })}
        >
          {text.turnLeaves}
        </button>
        <button
          className="button"
          onClick={() => {
            store(STILL_LEAVES_KEY, "1");
          }}
        >
          {text.fineAsIs}
        </button>
      </Notice>
    );
  }
  return null;
}

function Notice({ text, children }: { text: string; children: ReactNode }) {
  return (
    <div className="notice reader-message" role="status">
      <p>{text}</p>
      {children}
    </div>
  );
}
