import { expect, test } from "vitest";
import { prepareWelcome } from "./newcomer";

function storage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  return {
    get length() {
      return values.size;
    },
    key: (index: number) => [...values.keys()][index] ?? null,
    getItem: (name: string) => values.get(name) ?? null,
    setItem: (name: string, value: string) => void values.set(name, value),
  };
}

test("el tutorial sale solo la primera vez que se abre Kioku", () => {
  const first = storage();
  prepareWelcome(first);
  expect(first.getItem("kioku.welcome")).toBe("pending");
  // Si se cierra sin terminarlo ni omitirlo, sigue pendiente aunque ya haya preferencias.
  first.setItem("kioku.view", "grid");
  prepareWelcome(first);
  expect(first.getItem("kioku.welcome")).toBe("pending");
  first.setItem("kioku.welcome", "seen");
  prepareWelcome(first);
  expect(first.getItem("kioku.welcome")).toBe("seen");
});

test("quien actualiza no lo ve", () => {
  const old = storage({ "kioku.place": "{}" });
  prepareWelcome(old);
  expect(old.getItem("kioku.welcome")).toBe("seen");
});
