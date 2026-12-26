import { LANGUAGES, type Language } from '../i18n/i18n';

export const THEMES = ['system', 'dark', 'light'] as const;
export type Theme = (typeof THEMES)[number];
export const AUTOSAVE_MODES = ['always', 'monthly', 'off'] as const;
export type AutosaveMode = (typeof AUTOSAVE_MODES)[number];

export interface Settings {
  language: Language;
  theme: Theme;
  autosave: AutosaveMode;
}

const KEY = 'padok-settings';
const DEFAULTS: Settings = { language: 'tr', theme: 'system', autosave: 'always' };

/** Yalnızca arayüz tercihleri localStorage'dadır; oyun durumu asla burada tutulmaz. */
export function loadSettings(): Settings {
  let raw: Partial<Settings> = {};
  try {
    raw = (JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings> | null) ?? {};
  } catch {
    // Bozuk ya da erişilemeyen tercihler varsayılana döner.
  }
  return {
    language: raw.language && Object.hasOwn(LANGUAGES, raw.language) ? raw.language : DEFAULTS.language,
    theme: THEMES.includes(raw.theme as Theme) ? raw.theme! : DEFAULTS.theme,
    autosave: AUTOSAVE_MODES.includes(raw.autosave as AutosaveMode) ? raw.autosave! : DEFAULTS.autosave,
  };
}

export function storeSettings(settings: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // Tercih bu oturumda geçerli kalır.
  }
}
