import { CIRCUITS } from '../data/circuits';
import type { EraRules, SeasonRules } from './season';
import { TEST_DAYS_MAX } from './testing';

export interface CustomRound { layout: string; sprint: boolean }

/**
 * Oyuncunun değiştirdiği kurallar. Yazılmayan alan sezonun kendi kuralında kalır.
 * Buradaki her alanın yarış motorunda ya da yönetim tarafında gerçek bir karşılığı vardır.
 */
export interface CustomRules {
  name?: string;
  racePoints?: number[];
  sprintPoints?: number[];
  fastestLapPoint?: boolean;
  finalRaceMultiplier?: number;
  qualifying?: EraRules['qualifying'];
  sprintSetsGrid?: boolean;
  tyres?: EraRules['tyres'];
  refuelling?: boolean;
  vsc?: boolean;
  battery?: boolean;
  aid?: SeasonRules['overtakingAid']['value'];
  /** Bugüne göre arıza oranı */
  failure?: number;
  /** Bugüne göre lastik ömrü */
  tyreLife?: number;
  /** 0: sınır yok. Oyunun 2026 para ölçeğinde. */
  costCapUsd?: number;
  tunnel?: 'ranked' | 'equal';
  testDays?: number;
  rounds?: CustomRound[];
}

export const RULE_NAME_MAX = 40;
export const ROUNDS_MIN = 3;
export const ROUNDS_MAX = 30;
export const POINTS_MAX = 26;
export const CAP_MIN = 50_000_000;
export const CAP_MAX = 1_000_000_000;

const QUALIFYING: readonly EraRules['qualifying'][] = ['knockout', 'single-lap', 'hour'];
const TYRE_RULES: readonly EraRules['tyres'][] = ['two', 'free', 'one-set'];
const AIDS: readonly SeasonRules['overtakingAid']['value'][] = ['drs', 'overtake-mode', 'none'];
const isRec = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const pointList = (v: unknown, min: number): v is number[] => Array.isArray(v) && v.length >= min && v.length <= POINTS_MAX && v.every((n) => Number.isInteger(n) && n >= 0 && n <= 1000);
const between = (v: unknown, a: number, b: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= a && v <= b;

/** Dosyadan ya da kayıttan gelen kural setine güvenilmez: tek bir alan bile bozuksa null döner, tanınmayan alanlar atılır. */
export function cleanRules(raw: unknown): CustomRules | null {
  if (!isRec(raw)) return null;
  const out: Record<string, unknown> = {};
  let ok = true;
  const take = (key: keyof CustomRules, valid: (v: unknown) => boolean, map: (v: never) => unknown = (v) => v): void => {
    if (raw[key] === undefined) return;
    if (valid(raw[key])) out[key] = map(raw[key] as never);
    else ok = false;
  };
  const bool = (v: unknown): boolean => typeof v === 'boolean';
  take('name', (v) => typeof v === 'string' && v.length <= 200, (v: string) => v.trim().replace(/\s+/g, ' ').slice(0, RULE_NAME_MAX));
  if (out.name === '') delete out.name;
  take('racePoints', (v) => pointList(v, 1) && v.some((n) => n > 0), (v: number[]) => [...v]);
  take('sprintPoints', (v) => pointList(v, 0), (v: number[]) => [...v]);
  for (const k of ['fastestLapPoint', 'sprintSetsGrid', 'refuelling', 'vsc', 'battery'] as const) take(k, bool);
  take('finalRaceMultiplier', (v) => Number.isInteger(v) && between(v, 1, 5));
  take('qualifying', (v) => QUALIFYING.includes(v as never));
  take('tyres', (v) => TYRE_RULES.includes(v as never));
  take('aid', (v) => AIDS.includes(v as never));
  take('failure', (v) => between(v, 0, 4));
  take('tyreLife', (v) => between(v, 0.5, 2));
  take('costCapUsd', (v) => Number.isSafeInteger(v) && (v === 0 || between(v, CAP_MIN, CAP_MAX)));
  take('tunnel', (v) => v === 'ranked' || v === 'equal');
  take('testDays', (v) => Number.isInteger(v) && between(v, 0, TEST_DAYS_MAX));
  take('rounds', (v) => Array.isArray(v) && v.length >= ROUNDS_MIN && v.length <= ROUNDS_MAX && v.every((r) => isRec(r) && typeof r.layout === 'string' && Object.hasOwn(CIRCUITS, r.layout) && bool(r.sprint)),
    (v: CustomRound[]) => v.map(({ layout, sprint }) => ({ layout, sprint })));
  return ok ? (out as CustomRules) : null;
}

/** "25, 18 15" → [25, 18, 15]; sayı olmayan bir şey varsa null */
export function parsePoints(text: string): number[] | null {
  const parts = text.split(/[\s,;]+/).filter(Boolean);
  const list = parts.map(Number);
  return pointList(list, 0) ? list : null;
}

export const ruleFile = (rules: CustomRules): string => JSON.stringify({ app: 'padok-rules', version: 1, rules });
export function parseRuleFile(text: string): CustomRules | null {
  try {
    const raw: unknown = JSON.parse(text);
    return isRec(raw) && raw.app === 'padok-rules' && raw.version === 1 ? cleanRules(raw.rules) : null;
  } catch {
    return null;
  }
}
