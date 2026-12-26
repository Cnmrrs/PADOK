import type { IsoDate } from '../core/date';
import type { Localized, Message, MessageParam } from '../model/message';
import { en } from './en';
import type { MsgKey } from './keys';
import { strings } from './strings';
import { tr } from './tr';

export type Language = 'tr' | 'en';
export const LANGUAGES: Record<Language, string> = { tr: 'Türkçe', en: 'English' };

const pick = (i: 0 | 1): Record<string, string> =>
  Object.fromEntries(Object.entries(strings).map(([k, v]) => [k, v[i]]));
const DICTS: Record<Language, Record<string, string>> = { tr: { ...tr, ...pick(0) }, en: { ...en, ...pick(1) } };
const LOCALES: Record<Language, string> = { tr: 'tr-TR', en: 'en-GB' };

let language: Language = 'tr';

export function setLanguage(next: Language): void {
  language = next;
}
export const getLanguage = (): Language => language;
const locale = (): string => LOCALES[language];

export function t(key: MsgKey, params?: Record<string, MessageParam>): string {
  // Eski bir kayıtta artık bulunmayan bir anahtar olabilir; anahtarı göstermek boş ekrandan iyidir.
  const template: string = DICTS[language][key] ?? key;
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (whole, name: string) =>
    Object.hasOwn(params, name) ? formatParam(params[name]!) : whole,
  );
}

export const tm = (m: Message): string => t(m.key, m.params);
/** Ekrana özgü kısa metinler için: iki dil yan yana, anahtar gerekmez. */
export const say = (tr: string, en: string): string => (language === 'tr' ? tr : en);
export const loc = (text: Localized): string => text[language];

function formatParam(p: MessageParam): string {
  if (typeof p === 'string') return p;
  if (typeof p === 'number') return number(p);
  if ('money' in p) return money(p.money);
  if ('date' in p) return date(p.date);
  if ('key' in p) return t(p.key);
  return loc(p.text);
}

export const number = (n: number): string => new Intl.NumberFormat(locale()).format(n);

const signed = (n: number, body: string): string => (n < 0 ? `−${body}` : body);

/** Tam tutar: $1.250.000 */
export const moneyFull = (n: number): string => signed(n, `$${number(Math.abs(n))}`);

/** Kısa tutar: $1,3 mn */
export function money(n: number): string {
  const abs = Math.abs(n);
  if (abs < 10_000) return moneyFull(n);
  const units: [number, string][] =
    language === 'tr' ? [[1e9, 'mr'], [1e6, 'mn'], [1e3, 'bin']] : [[1e9, 'bn'], [1e6, 'm'], [1e3, 'k']];
  // 999.950 gibi değerler yuvarlanınca bir üst birime geçsin.
  const [size, unit] = units.find(([u]) => abs >= u * 0.99995) ?? units[2]!;
  const text = new Intl.NumberFormat(locale(), { maximumFractionDigits: 1 }).format(abs / size);
  return signed(n, `$${text}${language === 'tr' ? '\u00a0' : ''}${unit}`);
}

const asDate = (d: IsoDate): Date => new Date(`${d}T00:00:00Z`);
const fmt = (o: Intl.DateTimeFormatOptions, d: IsoDate): string =>
  new Intl.DateTimeFormat(locale(), { ...o, timeZone: 'UTC' }).format(asDate(d));

export const date = (d: IsoDate): string => fmt({ day: 'numeric', month: 'long', year: 'numeric' }, d);
export const dateShort = (d: IsoDate): string => fmt({ day: 'numeric', month: 'short' }, d);
export const dateWeekday = (d: IsoDate): string =>
  fmt({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }, d);
export const monthShort = (month: number): string =>
  fmt({ month: 'short' }, `2026-${String(month).padStart(2, '0')}-01`);
export const dateRange = (a: IsoDate, b: IsoDate): string =>
  new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'short', timeZone: 'UTC' }).formatRange(asDate(a), asDate(b));

export const timestamp = (ms: number): string =>
  new Intl.DateTimeFormat(locale(), { dateStyle: 'medium', timeStyle: 'short' }).format(ms);

export function country(code: string): string {
  try {
    return new Intl.DisplayNames([locale()], { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
}

export function fileSize(bytes: number): string {
  const [value, unit] = bytes >= 1024 * 1024 ? [bytes / (1024 * 1024), 'MB'] : [bytes / 1024, 'KB'];
  return `${new Intl.NumberFormat(locale(), { maximumFractionDigits: 1 }).format(value)} ${unit}`;
}

/** Yazım yardımı: aramalarda ve sıralamada dile uygun karşılaştırma. */
export const compare = (a: string, b: string): number => a.localeCompare(b, locale());
