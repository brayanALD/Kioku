import { useEffect, useState, type ReactNode } from "react";
import { saveSettings, useSettings } from "../settings/store";
import { store, useStored } from "../stored";
import { EXTRA_MINUTES, extendTimer, setTimer, type useTimer } from "./timer";

/** Ya se explicó por qué las hojas del libro no giran solas. */
const STILL_LEAVES_KEY = "kioku.stillLeaves";
/** Ya se explicó, al abrir el primer cómic, cómo se pasa página. */
const GESTURES_KEY = "kioku.gestures";

const GESTURES = {
  pages: "Pulsa a los lados para pasar página, y en el centro para mostrar u ocultar los controles.",
  strip: "Baja con la rueda o arrastrando. Un clic en el centro muestra u oculta los controles.",
};

interface Props {
  /** El libro está a la vista y Windows ha pedido que nada se mueva. */
  stillLeaves: boolean;
  /** Este equipo no puede dibujar el libro. */
  noBook: boolean;
  /** Cómo se avanza en la vista actual. */
  gestures: keyof typeof GESTURES;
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

  if (error) {
    return (
      <p className="notice error reader-message" role="alert">
        {error}
      </p>
    );
  }
  if (timer.finished) {
    return (
      <Notice text={`Han pasado ${timer.minutes} minutos.`}>
        <button className="button" onClick={extendTimer}>
          {EXTRA_MINUTES} minutos más
        </button>
        <button className="button" onClick={() => setTimer(0)}>
          Seguir leyendo
        </button>
        <button
          className="button primary"
          onClick={() => {
            setTimer(0);
            onFinish();
          }}
        >
          Terminar
        </button>
      </Notice>
    );
  }
  if (guest && !seen.guest) {
    return (
      <Notice text={guest.stays ? "Se ha añadido a tu biblioteca." : "Al cerrarlo no quedará en tu biblioteca."}>
        <button className="button" onClick={() => onGuest(!guest.stays)}>
          {guest.stays ? "No guardarlo" : "Guardarlo"}
        </button>
        <button className="button primary" onClick={() => setSeen({ ...seen, guest: true })}>
          Entendido
        </button>
      </Notice>
    );
  }
  if (noBook && !seen.book) {
    return (
      <Notice text="Este equipo no puede mostrar el modo libro. Se ven dos páginas a la vez.">
        <button className="button" onClick={() => setSeen({ ...seen, book: true })}>
          Entendido
        </button>
      </Notice>
    );
  }
  if (!knowsGestures && !moved) {
    return (
      <Notice text={GESTURES[gestures]}>
        <button
          className="button"
          onClick={() => {
            store(GESTURES_KEY, "1");
            onShortcuts();
          }}
        >
          Ver los atajos
        </button>
        <button className="button primary" onClick={() => store(GESTURES_KEY, "1")}>
          Entendido
        </button>
      </Notice>
    );
  }
  if (stillLeaves && !explained) {
    return (
      <Notice text="Windows tiene las animaciones reducidas, así que las hojas no giran solas. Puedes arrastrarlas.">
        <button
          className="button primary"
          onClick={() => saveSettings({ ...settings, book: { ...settings.book, turning: "on" } })}
        >
          Girar las hojas
        </button>
        <button
          className="button"
          onClick={() => {
            store(STILL_LEAVES_KEY, "1");
          }}
        >
          Así está bien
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
