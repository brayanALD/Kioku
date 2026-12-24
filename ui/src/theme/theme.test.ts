import { describe, expect, it } from "vitest";
import { contrast, MIN_CONTRAST, mix, parseHex, readable, toHex, type Rgb } from "./color";
import { defaultMesh, meshBackground, meshContrast, parseMesh, PRESETS } from "./mesh";
import { ACCENTS, accentShades, THEMES, toneOf, withTone } from "./themes";
import { themeInUse } from "./apply";
import { defaultSettings } from "../settings/settings";

const WHITE: Rgb = [255, 255, 255];

describe("color", () => {
  it("mide el contraste como la norma", () => {
    expect(contrast(WHITE, [0, 0, 0])).toBeCloseTo(21);
    expect(contrast(WHITE, WHITE)).toBe(1);
    expect(toHex(mix(WHITE, [0, 0, 0], 0.5))).toBe("#808080");
  });

  it("ajusta un color lo justo para que se lea", () => {
    const fine = parseHex("#101010");
    expect(readable(fine, [0, 0, 0], [WHITE])).toEqual(fine);
    expect(contrast(readable(parseHex("#ffee00"), [0, 0, 0], [WHITE]), WHITE)).toBeGreaterThanOrEqual(MIN_CONTRAST);
  });
});

describe("acentos", () => {
  // Los incluidos y algunos difíciles que alguien podría elegir.
  const colors = [...ACCENTS.map(({ color }) => color), "#ffff00", "#ffffff", "#000000", "#00ff88", "#808080"];
  for (const theme of THEMES) {
    it(`se leen siempre en ${theme}`, () => {
      for (const color of colors) {
        const { solid, deep, text } = accentShades(color, theme);
        expect(contrast(WHITE, parseHex(solid)), color).toBeGreaterThanOrEqual(MIN_CONTRAST - 0.05);
        expect(contrast(WHITE, parseHex(deep)), color).toBeGreaterThanOrEqual(MIN_CONTRAST);
        const surface: Rgb = toneOf(theme) === "dark" ? [28, 28, 31] : [220, 218, 224];
        expect(contrast(parseHex(text), surface), color).toBeGreaterThanOrEqual(4);
      }
    });
  }
});

describe("malla", () => {
  for (const tone of ["dark", "light"] as const) {
    it.each(PRESETS[tone])(`la combinación $name (${tone}) se lee bien`, ({ mesh }) => {
      expect(meshContrast(mesh, tone)).toBeGreaterThanOrEqual(MIN_CONTRAST);
    });
  }

  it("avisa de un cristal demasiado transparente", () => {
    const mesh = { ...defaultMesh("dark"), glass: 20, points: [{ x: 0, y: 0, color: "#ffffff" }] };
    expect(meshContrast(mesh, "dark")).toBeLessThan(MIN_CONTRAST);
  });

  it("sobrevive a datos dañados y respeta los límites", () => {
    expect(parseMesh("nada", "dark")).toEqual(defaultMesh("dark"));
    const mesh = parseMesh(
      { points: [{ x: -5, y: 900, color: "#ABCDEF" }, { x: 1, y: 2, color: "url(x)" }, { x: 3, y: 4, color: "#000000" }], blur: 999, glass: "x" },
      "light",
    );
    expect(mesh.points).toEqual([
      { x: 0, y: 100, color: "#abcdef" },
      { x: 3, y: 4, color: "#000000" },
    ]);
    expect([mesh.blur, mesh.glass]).toEqual([48, 60]);
    expect(meshBackground(mesh)).not.toContain("url");
  });
});

describe("tema en uso", () => {
  it("sigue a Windows sin perder el estilo elegido", () => {
    expect(withTone("glass-dark", "light")).toBe("glass-light");
    const settings = { ...defaultSettings(), theme: "glass-light" as const };
    expect(themeInUse(settings, { dark: true })).toBe("glass-dark");
    expect(themeInUse({ ...settings, followSystem: false }, { dark: true })).toBe("glass-light");
  });
});
