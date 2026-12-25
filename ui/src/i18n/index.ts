// Textos de la interfaz en el idioma en uso. No conoce React ni las preferencias: eso es `language.ts`.
//
// Para añadir otro idioma: su carpeta, con los mismos textos, y una línea en `LANGUAGES`. En el
// motor, `crates/core/src/messages.rs`.
import { en } from "./en";
import { es } from "./es";

/** Un catálogo completo. El español hace de molde: a los demás no les puede faltar nada. */
export type Messages = typeof es;

/** Idiomas disponibles, con el nombre que les da quien los habla. */
export const LANGUAGES = {
  es: { name: "Español", messages: es },
  en: { name: "English", messages: en },
} as const satisfies Record<string, { name: string; messages: Messages }>;
export type Language = keyof typeof LANGUAGES;

/** El que se usa si el del equipo no está disponible. */
const FALLBACK: Language = "en";

export const isLanguage = (text: string | null | undefined): text is Language => !!text && Object.hasOwn(LANGUAGES, text);

/** El idioma del equipo, como `es-MX`, si Kioku lo habla; si no, inglés. */
export function detect(system: string | undefined): Language {
  const [base] = (system ?? "").toLowerCase().split(/[-_]/);
  return isLanguage(base) ? base : FALLBACK;
}

/** Manda lo elegido; sin haber elegido nada, el equipo. */
export const languageFor = (saved: string | null, system: string | undefined): Language =>
  isLanguage(saved) ? saved : detect(system);

let current: Language = "es";
/**
 * Textos del idioma en uso. Se leen al dibujar: guardarlos en una constante del módulo los
 * dejaría en el idioma con el que se abrió Kioku.
 */
export let t: Messages = es;
/** Ordena como se espera en ese idioma; "tomo 2" va antes que "tomo 10". */
export let collator = collatorFor(current);

function collatorFor(language: Language) {
  return new Intl.Collator(language, { numeric: true, sensitivity: "base" });
}

/** Idioma en uso, para dar formato a fechas y números. */
export const locale = (): string => current;

export function speak(language: Language) {
  current = language;
  t = LANGUAGES[language].messages;
  collator = collatorFor(language);
}

export const inUse = (): Language => current;
