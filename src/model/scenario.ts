import type { IsoDate } from '../core/date';

export const SCENARIO_IDS = ['rescue', 'rebuild', 'leadLeaves', 'disaster', 'budget', 'scratch'] as const;
export type ScenarioId = (typeof SCENARIO_IDS)[number];

export type GoalState = 'open' | 'done' | 'failed';
/**
 * position: `by` yılına kadar bir sezonu en az `max`. sırada bitir.
 * finish: `by` yılı bitmeden bir yarışı en az `max`. bitir.
 * cash: `by` yılının son günü kasada en az `min` olsun.
 * solvent: `by` yılının sonuna kadar kasa hiç eksiye düşmesin.
 */
export type ScenarioGoal = { by: number; state: GoalState } & (
  | { kind: 'position' | 'finish'; max: number }
  | { kind: 'cash'; min: number }
  | { kind: 'solvent' }
);

/** Hedefler kayda kopyalanır: oyun güncellense de süren senaryonun şartları değişmez. */
export interface ScenarioState {
  id: ScenarioId;
  goals: ScenarioGoal[];
  status: 'active' | 'won' | 'lost';
  endedOn?: IsoDate;
}
