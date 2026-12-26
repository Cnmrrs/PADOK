import { yearOf } from '../core/date';
import type { GameState } from '../model/game-state';
import type { CarKnowledge } from '../model/testing';

/** Testler başlamadan, test olmayan sezonlarda ve eski kayıtlarda bilgi yoktur; etkiler o zaman nötrdür. */
export const knowledgeOf = (s: GameState, teamId: string): CarKnowledge | null => {
  const k = s.teams[teamId]!.car.knowledge;
  return k && k.year === yearOf(s.date) ? k : null;
};

export interface KnowledgeEffects {
  /** Geliştirme kazancının çarpanı */
  gain: number;
  /** Geliştirme belirsizliğinin çarpanı */
  spread: number;
  /** Hafta sonuna getirilen ayarın en iyi ayardan ortalama sapması */
  setupSpread: number;
  /** Antrenmanda daralan ayar aralığının çarpanı */
  window: number;
  /** Yarış hazırlığının başlangıcı, 0-1 */
  racePrep: number;
}
/** Etkiler ortalama bir test için nötrdür: teste gelmeyen kaybeder, iyi çalışan kazanır. */
export function knowledgeEffects(k: CarKnowledge | null): KnowledgeEffects {
  if (!k) return { gain: 1, spread: 1, setupSpread: 26, window: 1, racePrep: 0 };
  return { gain: 0.96 + 0.08 * k.aero, spread: 1.1 - 0.2 * k.aero, setupSpread: 30 - 10 * k.setup, window: 1.08 - 0.2 * k.setup, racePrep: 0.35 * k.race };
}
