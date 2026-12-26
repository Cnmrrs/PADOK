import { cleanRules, type CustomRules } from '../model/rules';

const KEY = 'padok-rules';
export const RULE_SETS_MAX = 20;

/** Kural setleri kariyerden bağımsız bir tercihtir; oynanan kariyerin kuralları kendi kaydındadır. */
export function loadRuleSets(): Record<string, CustomRules> {
  const out: Record<string, CustomRules> = {};
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    if (typeof raw !== 'object' || raw === null) return out;
    for (const [name, value] of Object.entries(raw)) {
      const rules = cleanRules(value);
      if (rules) out[name] = rules;
    }
  } catch {
    // Bozuk ya da erişilemeyen kitaplık boş sayılır.
  }
  return out;
}
/** Kaydedilemezse false: depolama kapalı ya da dolu olabilir. */
export function storeRuleSets(sets: Record<string, CustomRules>): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(sets));
    return true;
  } catch {
    return false;
  }
}
