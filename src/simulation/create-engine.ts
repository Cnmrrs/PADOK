import { yearOf } from '../core/date';
import { GameEngine } from '../core/engine';
import type { GameState } from '../model/game-state';
import { currentSeason } from './queries';
import { SYSTEMS } from './systems';

/** Sıradaki hafta sonunun ilk günü; sezon bittiyse yeni yılın ilk günü. */
export function nextWeekendTarget(state: GameState): string {
  const next = currentSeason(state).weekends.find((w) => w.start > state.date);
  return next?.start ?? `${yearOf(state.date) + 1}-01-01`;
}

export const createEngine = (state: GameState): GameEngine =>
  new GameEngine(state, SYSTEMS, nextWeekendTarget, (s) => (s.over ? { key: 'error.over' } : s.jobOffers ? { key: 'error.chooseJob' } : null));
