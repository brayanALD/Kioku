import { describe, expect, test } from "vitest";
import type { BackupChanges } from "../../engine";
import { changesOf, formatBytes } from "./describe";
import { readPreferences, writePreferences } from "./preferences";

const store = (values: Record<string, string>) => {
  const map = new Map(Object.entries(values));
  return {
    map,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
  };
};

test("con la copia viajan los ajustes, no lo que solo vale en este equipo", () => {
  const here = store({ "kioku.settings": "{}", "kioku.view": "shelf", "kioku.place": "x", "kioku.cloths": "y", otro: "z" });
  const saved = readPreferences(here);
  expect(saved).toEqual({ "kioku.settings": "{}", "kioku.view": "shelf" });

  const there = store({ "kioku.view": "grid", "kioku.sort": "read", "kioku.place": "aquí" });
  writePreferences(there, { ...saved, "kioku.place": "malo", "raro": "1" });
  expect(Object.fromEntries(there.map)).toEqual({
    "kioku.settings": "{}",
    "kioku.view": "shelf",
    "kioku.place": "aquí",
  });
});

describe("qué cambiará", () => {
  const nothing: BackupChanges = { total: 5, updated: 0, added: 0, absent: 0, collections: 0, dropped: 0, layouts: 0, networks: [] };

  test("si ya está todo, nada", () => {
    expect(changesOf(nothing, "merge")).toEqual([]);
  });

  test("concuerda en singular y plural", () => {
    expect(changesOf({ ...nothing, updated: 1, added: 1, absent: 1, dropped: 1 }, "merge")).toEqual([
      "1 cómic recibe progreso, marcadores o datos que ahora no tiene.",
      "1 cómic se añade. No está en este equipo: al importar su carpeta recuperará su progreso.",
      "1 colección desaparece, porque no está en la copia.",
    ]);
    expect(changesOf({ ...nothing, updated: 3, added: 9, absent: 4, collections: 2, layouts: 1 }, "replace")).toEqual([
      "3 cómics vuelven a estar como en la copia.",
      "9 cómics se añaden. 4 no están en este equipo: al importar su carpeta recuperarán su progreso.",
      "2 colecciones nuevas o con cambios.",
      "1 distribución del Bento.",
    ]);
  });
});

test("los tamaños se leen de un vistazo", () => {
  const plain = (bytes: number) => formatBytes(bytes).replace(/\s/g, " ");
  expect(plain(0)).toMatch(/^0 B/);
  expect(plain(140 * 1024)).toBe("140 kB");
  expect(plain(12.34 * 1024 ** 2)).toBe("12,3 MB");
  expect(plain(340 * 1024 ** 2)).toBe("340 MB");
  expect(plain(24.6 * 1024 ** 3)).toBe("24,6 GB");
});
