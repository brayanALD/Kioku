import { describe, expect, it } from "vitest";
import { defaultSettings, parseSettings, saveMesh, serializeSettings, type Settings } from "./settings";

describe("ajustes", () => {
  it("se guardan y se recuperan iguales", () => {
    const settings = saveMesh({ ...defaultSettings(), theme: "glass-dark", accent: "#0f6f8c" }, "dark", " Mi mar ");
    expect(settings.savedMeshes[0]?.name).toBe("Mi mar");
    expect(parseSettings(serializeSettings(settings))).toEqual(settings);
  });

  it("ninguno se queda sin guardar", () => {
    const initial = defaultSettings();
    // Todos distintos de su valor inicial. Al añadir un ajuste, TypeScript obliga a ponerlo aquí.
    const other: Settings = {
      theme: "glass-light",
      followSystem: false,
      accent: "#2f7a43",
      textSize: "huge",
      relief: "none",
      motion: "off",
      speed: "slow",
      meshMotion: true,
      mesh: { dark: { ...initial.mesh.dark, blur: 9 }, light: { ...initial.mesh.light, glass: 80 } },
      savedMeshes: [{ name: "Mar", tone: "light", mesh: initial.mesh.light }],
      checkOnStart: true,
    culture: false,
      reader: {
        view: "book",
        rightToLeft: true,
        dim: 30,
        fullscreen: true,
        screen: "Pantalla",
        controls: "edges",
        hideAfter: 5,
        stripGap: 24,
        keepOpened: false,
      },
      book: {
        light: "day",
        table: "oak",
        strength: 90,
        angle: 20,
        shadow: 10,
        keepColor: 5,
        paper: 0,
        gloss: 50,
        through: 80,
        curve: 40,
        thickness: false,
        flicker: false,
        tilt: 0,
        duration: 500,
        turning: "off",
        opening: "on",
      },
    };
    const differ = (a: object, b: object) => {
      for (const [key, value] of Object.entries(a)) expect(value, key).not.toEqual(b[key as keyof typeof b]);
    };
    differ(other, initial);
    differ(other.reader, initial.reader);
    differ(other.book, initial.book);
    expect(parseSettings(serializeSettings(other))).toEqual(other);
  });

  it("conservan el tema de la versión anterior", () => {
    expect(parseSettings(null, { theme: "light" })).toMatchObject({ theme: "light", followSystem: false });
    expect(parseSettings(null, { theme: "system" })).toMatchObject({ followSystem: true });
    expect(parseSettings(null)).toEqual(defaultSettings());
  });

  it("al actualizar, los controles dejan de tapar la página y la hoja gira como antes", () => {
    const saved = (controls: string) => JSON.stringify({ version: 1, reader: { controls }, book: {} });
    expect(parseSettings(saved("move"), { transition: "on" })).toMatchObject({
      reader: { controls: "docked" },
      book: { turning: "on" },
    });
    // Leer sin distracciones sí fue una elección.
    expect(parseSettings(saved("edges"), { transition: "off" })).toMatchObject({
      reader: { controls: "edges" },
      book: { turning: "off" },
    });
    const floating = JSON.stringify({ version: 2, reader: { controls: "move" } });
    expect(parseSettings(floating, { transition: "on" })).toMatchObject({
      reader: { controls: "move" },
      book: { turning: "system" },
    });
  });

  it("un dato dañado no arrastra a los demás", () => {
    expect(parseSettings("{")).toEqual(defaultSettings());
    expect(parseSettings("null")).toEqual(defaultSettings());
    expect(parseSettings('"texto"')).toEqual(defaultSettings());
    const settings = parseSettings(
      JSON.stringify({ theme: "neón", accent: "red", relief: "strong", mesh: 3, savedMeshes: [{ name: "" }, null, { name: "a", mesh: {} }] }),
    );
    expect(settings).toMatchObject({ theme: "dark", accent: "#d4371f", relief: "strong" });
    expect(settings.savedMeshes).toHaveLength(1);
  });

  it("guardar con un nombre repetido sustituye solo la del mismo tono", () => {
    let settings = saveMesh(defaultSettings(), "dark", "Mar");
    settings = saveMesh(settings, "light", "Mar");
    settings = saveMesh({ ...settings, mesh: { ...settings.mesh, dark: { ...settings.mesh.dark, blur: 3 } } }, "dark", "Mar");
    expect(settings.savedMeshes.map(({ tone, mesh }) => [tone, mesh.blur])).toEqual([["light", 26], ["dark", 3]]);
    expect(saveMesh(settings, "dark", "  ")).toBe(settings);
  });
});
