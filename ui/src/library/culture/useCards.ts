import { useEffect, useMemo, useState } from "react";
import type { Language } from "../../i18n";
import { useLanguage } from "../../i18n/language";
import { cardsFor, dayNumber, type Card } from "./choose";
import type { FigureTexts } from "./figures";

/** Los textos van en su propio archivo: solo se leen si la función está activa. */
const TEXTS: Record<Language, () => Promise<{ texts: FigureTexts }>> = {
  es: () => import("./es"),
  en: () => import("./en"),
};
const NONE: readonly Card[] = [];

/** Fichas de hoy, o ninguna si están apagadas o no se pudieron leer: nunca una tarjeta vacía. */
export function useCards(enabled: boolean): readonly Card[] {
  const language = useLanguage();
  const [loaded, setLoaded] = useState<{ language: Language; texts: FigureTexts } | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let wanted = true;
    TEXTS[language]().then(({ texts }) => wanted && setLoaded({ language, texts }), console.error);
    return () => {
      wanted = false;
    };
  }, [enabled, language]);
  const day = dayNumber();
  return useMemo(
    () => (enabled && loaded?.language === language ? cardsFor(day, loaded.texts) : NONE),
    [enabled, loaded, language, day],
  );
}
