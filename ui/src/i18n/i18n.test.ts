import { afterEach, describe, expect, it, vi } from "vitest";
import { readingStatus } from "../library/collection";
import { describe as summary } from "../library/ImportStatus";
import { keyName } from "../reader/shortcuts";
import { changesOf, formatBytes } from "../settings/data/describe";
import { comic } from "../testing";
import { collator, detect, inUse, LANGUAGES, languageFor, speak, t, type Language } from ".";
import { es } from "./es";

// La puerta hacia Rust necesita una ventana.
vi.mock("../engine", () => ({ engine: {} }));

afterEach(() => speak("es"));

describe("elección del idioma", () => {
  it("sigue al equipo si Kioku lo habla, y si no usa inglés", () => {
    for (const system of ["es", "es-MX", "es-419", "ES-co", "es_ES"]) expect(detect(system), system).toBe("es");
    for (const system of ["en", "en-GB", "fr-FR", "ja", "pt-BR", "est", "", undefined]) expect(detect(system), system).toBe("en");
  });

  it("respeta lo elegido, y lo que no conoce equivale a no haber elegido", () => {
    expect(languageFor("en", "es-MX")).toBe("en");
    expect(languageFor("es", "en-US")).toBe("es");
    expect(languageFor(null, "es-MX")).toBe("es");
    expect(languageFor("klingon", "de-DE")).toBe("en");
  });

  it("cambia los textos, las teclas, las medidas y el orden de una vez", () => {
    const half = comic(1, "Akira", { readOrder: 1, page: 4 });
    expect([readingStatus(half), keyName("Shift+ "), formatBytes(1.5 * 1024 ** 3)]).toEqual(["Página 5 de 20", "Mayús + Espacio", "1,5 GB"]);
    speak("en");
    expect(inUse()).toBe("en");
    expect([readingStatus(half), keyName("Shift+ "), formatBytes(1.5 * 1024 ** 3)]).toEqual(["Page 5 of 20", "Shift + Space", "1.5 GB"]);
    expect(["tomo 10", "tomo 2"].sort(collator.compare)).toEqual(["tomo 2", "tomo 10"]);
  });

  it("concuerda en singular y en plural", () => {
    const none = { known: 0, moved: 0, cancelled: false, failed: [], review: null };
    const changes = { total: 9, updated: 1, added: 3, absent: 1, collections: 2, dropped: 1, layouts: 0, networks: [] };
    speak("en");
    expect(summary({ ...none, added: 1 })).toBe("1 comic added");
    expect(summary({ ...none, added: 2, known: 1 })).toBe("2 comics added · 1 already in the library");
    expect(changesOf(changes, "replace")).toEqual([
      "1 comic goes back to how it was in the backup.",
      "3 comics are added. 1 is not on this computer: import its folder to recover its progress.",
      "2 new or changed collections.",
      "1 collection goes away, because it is not in the backup.",
    ]);
  });
});

/** Todos los textos de un catálogo, por su ruta. Los que son funciones se prueban con datos. */
function texts(value: unknown, path = ""): [string, string][] {
  if (typeof value === "string") return [[path, value]];
  if (typeof value === "function") {
    const samples = [
      [1, 1, 1],
      [3, 7, 9],
      ["Akira", "Tokio", "2 GB"],
    ];
    return samples.map((sample, index) => {
      // Las que esperan una lista reciben una; con texto fallarían.
      const text = path.endsWith("damaged") ? value([1, 2]) : value(...sample);
      return [`${path}(${index})`, String(text)];
    });
  }
  return Object.entries(value as object).flatMap(([key, inner]) => texts(inner, `${path}.${key}`));
}

/** Iguales en los dos idiomas a propósito. */
const SAME = /^((← )?manga|series|\d+ series|vertical|tutorial|color|argentina|colombia|china|bento|general|normal|zoom|insert|neutral|home|end|[\d\s×.,%←→↑↓+()/]*|ctrl \+ [a-z]|alt \+ [←→]|esc|f11|\d+ min|color \d+)$/i;

describe("catálogos", () => {
  const reference = new Map(texts(es));
  for (const language of Object.keys(LANGUAGES).filter((name) => name !== "es") as Language[]) {
    it(`${language}: tiene todos los textos y ninguno sin traducir`, () => {
      const own = new Map(texts(LANGUAGES[language].messages));
      expect([...own.keys()]).toEqual([...reference.keys()]);
      const untranslated = [...own].filter(([path, text]) => text === reference.get(path) && !SAME.test(text.trim()) && !/Akira|Tokio/.test(text));
      expect(untranslated).toEqual([]);
      const empty = [...own].filter(([path, text]) => (text.trim() === "") !== (reference.get(path)?.trim() === ""));
      expect(empty).toEqual([]);
    });

    it(`${language}: no se le ha colado español`, () => {
      const spanish = [...texts(LANGUAGES[language].messages)].filter(([, text]) => /[áéíóúñ¿¡«»]|\b(el|los|las|una|para|con|cómic)\b/i.test(text));
      expect(spanish).toEqual([]);
    });
  }
});

describe("componentes", () => {
  const sources = import.meta.glob("../**/*.{ts,tsx}", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
  const code = Object.entries(sources).filter(([path]) => !/\.test\.|\/testing\.ts|\.\/(es|en)\//.test(path));

  it("no llevan textos escritos dentro", () => {
    const loose = code.flatMap(([path, source]) => {
      const clean = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "");
      const attributes = [...clean.matchAll(/(?:aria-label|title|label|hint|placeholder|alt|text|name|action|unit)="([^"]*\p{L}{3}[^"]*)"/gu)];
      const between = [...clean.matchAll(/(?<!=)>\s*(\p{Lu}[^<>{}=;|&()]*\p{L}{2}[^<>{}=;|&()]*)</gu)];
      return [...attributes, ...between].map((match) => `${path}: ${match[1]?.trim()}`);
    });
    // El nombre de la aplicación y el de esas teclas son los mismos en todas partes.
    expect(loose.filter((line) => !/: (Kioku|Ctrl \+ F|PDF)$/.test(line))).toEqual([]);
    expect(t).toBe(es);
  });
});
