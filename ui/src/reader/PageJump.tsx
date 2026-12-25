import { useState } from "react";

interface Props {
  page: number;
  pageCount: number;
  onPage: (page: number) => void;
  onClose: () => void;
}

/** Va a una página escribiendo su número. */
export function PageJump({ page, pageCount, onPage, onClose }: Props) {
  const [text, setText] = useState("");
  const number = Number(text);
  const valid = Number.isInteger(number) && number >= 1 && number <= pageCount;
  return (
    <form
      className="page-jump surface"
      role="dialog"
      aria-label="Ir a una página"
      onSubmit={(event) => {
        event.preventDefault();
        if (!valid) return;
        onPage(number - 1);
        onClose();
      }}
      onBlur={(event) => !event.currentTarget.contains(event.relatedTarget) && onClose()}
      onKeyDown={(event) => {
        // Lo que se escribe aquí no son atajos del lector.
        event.stopPropagation();
        if (event.key === "Escape") onClose();
      }}
    >
      <label>
        Ir a la página
        <input
          className="field"
          inputMode="numeric"
          autoFocus
          placeholder={String(page + 1)}
          value={text}
          onChange={(event) => setText(event.target.value.replace(/\D/g, "").slice(0, 6))}
        />
        de {pageCount}
      </label>
      <button className="button primary" disabled={!valid}>
        Ir
      </button>
    </form>
  );
}
