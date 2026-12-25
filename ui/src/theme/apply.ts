import { PACE, TEXT_SCALE, type Settings } from "../settings/settings";
import { meshBackground } from "./mesh";
import { accentShades, isGlass, toneOf, withTone, type Theme } from "./themes";

/** Preferencias de Windows. */
export interface System {
  dark: boolean;
  /** Pide reducir el movimiento. */
  calm: boolean;
}

export const themeInUse = ({ theme, followSystem }: Settings, system: Pick<System, "dark">): Theme =>
  followSystem ? withTone(theme, system.dark ? "dark" : "light") : theme;

/** Traduce los ajustes a atributos y variables CSS de toda la ventana. */
export function applyAppearance(settings: Settings, system: System) {
  const root = document.documentElement;
  const theme = themeInUse(settings, system);
  const calm = settings.motion === "off" || (settings.motion === "system" && system.calm);
  root.dataset.theme = theme;
  root.dataset.relief = settings.relief;
  // Los textos se miden respecto a este tamaño.
  root.style.fontSize = `${TEXT_SCALE[settings.textSize] * 100}%`;
  root.dataset.motion = calm ? "off" : "on";
  root.dataset.meshMotion = settings.meshMotion && !calm ? "on" : "off";

  const shades = accentShades(settings.accent, theme);
  const variables: Record<string, string> = {
    "--pace": String(PACE[settings.speed]),
    "--accent-solid": shades.solid,
    "--accent-deep": shades.deep,
    "--accent": shades.text,
    // El lector es oscuro con cualquier tema.
    "--accent-on-dark": accentShades(settings.accent, "glass-dark").text,
  };
  if (isGlass(theme)) {
    const mesh = settings.mesh[toneOf(theme)];
    variables["--mesh"] = meshBackground(mesh);
    variables["--mesh-opacity"] = String(mesh.opacity / 100);
    variables["--glass-blur"] = `${mesh.blur}px`;
    variables["--glass-alpha"] = `${mesh.glass}%`;
  }
  for (const [name, value] of Object.entries(variables)) root.style.setProperty(name, value);
}
