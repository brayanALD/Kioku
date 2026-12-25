import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Choice } from "../controls/Choice";
import { inUse, LANGUAGES, t, type Language } from "../i18n";
import { useChosenLanguage } from "../i18n/language";
import { Logo } from "../Logo";
import { SCENES } from "./scenes";
import "../styles/welcome.css";

const STEPS = Object.keys(SCENES) as (keyof typeof SCENES)[];

interface Props {
  /** Se ha terminado, omitido o cerrado: en los tres casos, no vuelve a salir solo. */
  onClose: () => void;
  /** Con la biblioteca vacía, lo siguiente es traer los cómics. */
  onImport: (() => void) | null;
}

/** Tutorial de bienvenida: una portada y ocho pasos. */
export default function Welcome({ onClose, onImport }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const main = useRef<HTMLButtonElement>(null);
  /** -1 es la portada. */
  const [step, setStep] = useState(-1);
  const [, chooseLanguage] = useChosenLanguage();
  useEffect(() => dialog.current?.showModal(), []);
  // Al pasar de paso, Intro sigue sirviendo para continuar.
  useEffect(() => main.current?.focus(), [step]);

  const text = t.welcome;
  const id = STEPS[step];
  const last = step === STEPS.length - 1;
  const go = (by: number) => setStep((current) => Math.min(Math.max(current + by, -1), STEPS.length - 1));

  function onKeyDown(event: KeyboardEvent) {
    const by = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    // En la portada, las flechas eligen el idioma.
    if (!by || (event.target instanceof Element && event.target.closest('[role="radiogroup"]'))) return;
    event.preventDefault();
    go(by);
  }

  const Scene = id && SCENES[id];
  return (
    <dialog ref={dialog} className="welcome" aria-labelledby="welcome-title" onClose={onClose} onKeyDown={onKeyDown}>
      <div className="welcome-scene" aria-hidden="true">
        {Scene ? <Scene key={id} /> : <Logo size={132} />}
      </div>
      <div className="welcome-text" aria-live="polite">
        <h2 id="welcome-title">{id ? text.steps[id].title : text.hello}</h2>
        <p>{id ? text.steps[id].text : text.helloText}</p>
        {!id && (
          <Choice
            label={t.settings.general.language}
            value={inUse()}
            options={(Object.keys(LANGUAGES) as Language[]).map((language) => [language, LANGUAGES[language].name] as const)}
            onChange={chooseLanguage}
          />
        )}
      </div>
      <footer>
        <button type="button" className="link" onClick={() => dialog.current?.close()}>
          {text.skip}
        </button>
        {id && (
          <div className="welcome-dots" role="group" aria-label={text.step(step + 1, STEPS.length)}>
            {STEPS.map((name, index) => (
              <button
                key={name}
                type="button"
                aria-label={text.steps[name].title}
                title={text.steps[name].title}
                aria-current={index === step ? "step" : undefined}
                onClick={() => setStep(index)}
              />
            ))}
          </div>
        )}
        <div className="welcome-actions">
          {id && (
            <button type="button" className="button" onClick={() => go(-1)}>
              {text.previous}
            </button>
          )}
          {last && onImport && (
            <button
              type="button"
              className="button"
              onClick={() => {
                dialog.current?.close();
                onImport();
              }}
            >
              {t.common.importFolder}
            </button>
          )}
          <button
            ref={main}
            type="button"
            className="button primary"
            onClick={() => (last ? dialog.current?.close() : go(1))}
          >
            {!id ? text.start : last ? text.finish : text.next}
          </button>
        </div>
      </footer>
    </dialog>
  );
}
