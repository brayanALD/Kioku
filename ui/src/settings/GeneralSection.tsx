import { GraduationCap } from "lucide-react";
import { Choice } from "../controls/Choice";
import { Switch } from "../controls/Switch";
import { LANGUAGES, t, type Language } from "../i18n";
import { systemLanguage, useChosenLanguage } from "../i18n/language";
import type { Settings } from "./settings";

const AUTOMATIC = "system";

interface Props {
  settings: Settings;
  onChange: (change: Partial<Settings>) => void;
  /** Enseña el tutorial otra vez. */
  onTour: () => void;
}

/** Lo que no es de ningún otro apartado: el idioma, las tarjetas de cultura y el tutorial. */
export function GeneralSection({ settings, onChange, onTour }: Props) {
  const [chosen, choose] = useChosenLanguage();
  const text = t.settings.general;
  const names = (Object.keys(LANGUAGES) as Language[]).map((language) => [language, LANGUAGES[language].name] as const);
  return (
    <section className="surface settings-card" aria-label={t.settings.sections.general}>
      <h2>{t.settings.sections.general}</h2>
      <div className="settings-field">
        <h3>{text.language}</h3>
        <Choice
          label={text.language}
          value={chosen ?? AUTOMATIC}
          options={[[AUTOMATIC, text.automatic(LANGUAGES[systemLanguage()].name)] as const, ...names]}
          onChange={(value) => choose(value === AUTOMATIC ? null : value)}
        />
        <p>{text.languageHint}</p>
      </div>
      <Switch
        label={text.culture}
        hint={text.cultureHint}
        checked={settings.culture}
        onChange={(culture) => onChange({ culture })}
      />
      <div className="settings-field">
        <h3>{t.welcome.again}</h3>
        <p>{t.welcome.againHint}</p>
        <div className="data-actions">
          <button className="button" onClick={onTour}>
            <GraduationCap />
            {t.welcome.againOpen}
          </button>
        </div>
      </div>
    </section>
  );
}
