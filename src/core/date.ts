/** Oyun içi tarih: saat dilimi içermeyen 'YYYY-AA-GG' metni. */
export type IsoDate = string;

const DAY_MS = 86_400_000;

const toMs = (d: IsoDate): number => Date.parse(`${d}T00:00:00Z`);

export function isIsoDate(value: unknown): value is IsoDate {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const ms = toMs(value);
  return !Number.isNaN(ms) && new Date(ms).toISOString().slice(0, 10) === value;
}

export const addDays = (d: IsoDate, days: number): IsoDate =>
  new Date(toMs(d) + days * DAY_MS).toISOString().slice(0, 10);

/** b - a (gün) */
export const daysBetween = (a: IsoDate, b: IsoDate): number =>
  Math.round((toMs(b) - toMs(a)) / DAY_MS);

export const yearOf = (d: IsoDate): number => Number(d.slice(0, 4));
export const monthOf = (d: IsoDate): number => Number(d.slice(5, 7));
export const dayOf = (d: IsoDate): number => Number(d.slice(8, 10));
export const monthKey = (d: IsoDate): string => d.slice(0, 7);
