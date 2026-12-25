import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";

interface Props {
  title: string;
  hint?: string;
  /** Desplegado al aparecer. */
  open?: boolean;
  className?: string;
  children: ReactNode;
}

/** Lo que se usa poco, plegado hasta que haga falta. */
export function Fold({ title, hint, open = false, className = "", children }: Props) {
  return (
    <details className={`fold ${className}`} open={open}>
      <summary>
        <ChevronRight />
        <span>
          {title}
          {hint && <small>{hint}</small>}
        </span>
      </summary>
      <div className="fold-body">{children}</div>
    </details>
  );
}
