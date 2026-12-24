import { beforeAll, describe, expect, test, vi } from "vitest";
import type { ScreenMode } from "./fullscreen";

const setFullscreen = vi.fn<(on: boolean, screen: string | null) => Promise<void>>(() => Promise.resolve());
vi.mock("../engine", () => ({ engine: { setFullscreen } }));

let screen: typeof import("./fullscreen");
beforeAll(async () => {
  vi.stubGlobal("window", { innerWidth: 1200, innerHeight: 800, screen: { width: 1536, height: 864 } });
  screen = await import("./fullscreen");
});

describe("tres estados de pantalla", () => {
  test("el lector devuelve la ventana a como estaba", () => {
    const { toggled, whenOpened, whenClosed } = screen;
    const read = (mode: ScreenMode, always: boolean) => whenOpened(mode, always);
    expect(whenClosed(read("window", true))).toBe("window");
    expect(whenClosed(read("app", true))).toBe("app");
    expect(whenClosed(toggled(read("window", false), true))).toBe("window");
    expect(toggled("app", true)).toBe("window");
    expect(toggled("window", false)).toBe("app");
  });

  test("solo llama a la ventana si cambia de verdad", async () => {
    const { changeScreen, whenClosed } = screen;
    await changeScreen(() => "reader", "B");
    await changeScreen(() => "app");
    await changeScreen(whenClosed);
    await changeScreen(() => "window");
    expect(setFullscreen.mock.calls).toEqual([
      [true, "B"],
      [false, null],
    ]);
  });

  test("si falla, sigue como estaba y admite otro intento", async () => {
    const { changeScreen } = screen;
    setFullscreen.mockRejectedValueOnce("no se pudo");
    await expect(changeScreen(() => "app")).rejects.toBe("no se pudo");
    let seen: ScreenMode | undefined;
    await changeScreen((mode) => ((seen = mode), "window"));
    expect(seen).toBe("window");
  });
});
