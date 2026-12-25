// Cuándo sale el tutorial por su cuenta: solo a quien abre Kioku por primera vez.
import { store, useStored } from "../stored";

const STORAGE_KEY = "kioku.welcome";
type Store = Pick<globalThis.Storage, "getItem" | "setItem" | "key" | "length">;

/**
 * Lo decide una sola vez, antes de que nada más se guarde. Quien ya usaba Kioku tiene algo
 * guardado y no necesita que se lo expliquen.
 */
export function prepareWelcome(saved: Store = localStorage) {
  if (saved.getItem(STORAGE_KEY) !== null) return;
  const names = Array.from({ length: saved.length }, (_, index) => saved.key(index) ?? "");
  saved.setItem(STORAGE_KEY, names.some((name) => name.startsWith("kioku.")) ? "seen" : "pending");
}

/** Si hay que enseñarlo, y cómo darlo por visto. */
export function useWelcome() {
  return [useStored(STORAGE_KEY) === "pending", () => store(STORAGE_KEY, "seen")] as const;
}
