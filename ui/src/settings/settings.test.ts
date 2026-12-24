import { describe, expect, it } from "vitest";
import { defaultSettings, parseSettings, saveMesh, serializeSettings } from "./settings";

describe("ajustes", () => {
  it("se guardan y se recuperan iguales", () => {
    const settings = saveMesh({ ...defaultSettings(), theme: "glass-dark", accent: "#0f6f8c" }, "dark", " Mi mar ");
    expect(settings.savedMeshes[0]?.name).toBe("Mi mar");
    expect(parseSettings(serializeSettings(settings))).toEqual(settings);
  });

  it("conservan el tema de la versión anterior", () => {
    expect(parseSettings(null, "light")).toMatchObject({ theme: "light", followSystem: false });
    expect(parseSettings(null, "system")).toMatchObject({ followSystem: true });
    expect(parseSettings(null)).toEqual(defaultSettings());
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
