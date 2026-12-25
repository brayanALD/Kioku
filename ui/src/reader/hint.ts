import { useCallback, useEffect, useState } from "react";

const SHOWN_MS = 1400;

/** Aviso breve de lo que acaba de cambiar un atajo o un gesto. */
export function useHint() {
  const [hint, setHint] = useState<{ text: string } | null>(null);
  useEffect(() => {
    if (!hint) return;
    const timer = window.setTimeout(() => setHint(null), SHOWN_MS);
    return () => window.clearTimeout(timer);
  }, [hint]);
  // Un objeto nuevo cada vez: repetir el mismo aviso vuelve a contar el tiempo.
  const say = useCallback((text: string) => setHint({ text }), []);
  return [hint?.text ?? null, say] as const;
}
