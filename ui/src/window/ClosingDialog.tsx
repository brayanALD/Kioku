import { useEffect, useEffectEvent, useRef, useState } from "react";
import { engine } from "../engine";
import { t } from "../i18n";
import { currentDoubts, finishTasks, type Doubt } from "./closing";

type Answer = "stay" | "leave";
interface Question {
  doubt: Doubt;
  answer: (answer: Answer) => void;
}

/** Atiende a quien cierra la ventana: pregunta si algo se perdería, guarda lo pendiente y termina. */
export function ClosingDialog() {
  const [question, setQuestion] = useState<Question | null>(null);
  const [leaving, setLeaving] = useState(false);

  const onRequest = useEffectEvent(async () => {
    void engine.closingHeard();
    for (const doubt of currentDoubts()) {
      const chosen = await new Promise<Answer>((answer) => setQuestion({ doubt, answer }));
      setQuestion(null);
      if (chosen === "stay") return void engine.stayOpen();
    }
    setLeaving(true);
    await finishTasks();
    await engine.closeApp();
  });
  useEffect(() => engine.onCloseRequested(() => void onRequest()), []);

  if (leaving) {
    return (
      <p className="opening" role="status">
        {t.library.closing.closing}
      </p>
    );
  }
  return question && <Ask key={question.doubt.text} {...question} />;
}

function Ask({ doubt, answer }: Question) {
  const { text, leave, keep } = doubt;
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => dialog.current?.showModal(), []);

  return (
    <dialog
      ref={dialog}
      className="name-dialog"
      aria-label={t.library.closing.title}
      onCancel={(event) => {
        event.preventDefault();
        answer("stay");
      }}
    >
      <form onSubmit={(event) => event.preventDefault()}>
        <h2>{t.library.closing.title}</h2>
        <p>{text}</p>
        {error && <p role="alert">{error}</p>}
        <div className="dialog-actions">
          <button type="button" className="button" autoFocus onClick={() => answer("stay")}>
            {t.common.stayHere}
          </button>
          <button type="button" className={keep ? "button" : "button primary"} onClick={() => answer("leave")}>
            {leave}
          </button>
          {keep && (
            <button
              type="button"
              className="button primary"
              onClick={() =>
                keep.run().then(
                  () => answer("leave"),
                  (reason) => setError(String(reason)),
                )
              }
            >
              {keep.name}
            </button>
          )}
        </div>
      </form>
    </dialog>
  );
}
