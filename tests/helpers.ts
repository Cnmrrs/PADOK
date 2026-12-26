import type { GameMode, GameState } from '../src/model/game-state';
import { createGame, type NewGameInput } from '../src/simulation/new-game';

export const input = (over: Partial<NewGameInput> = {}): NewGameInput => ({
  mode: 'owner',
  playerName: 'Deniz Işık',
  team: { name: 'Forece Turkiye', code: 'for', nationality: 'TR', headquarters: 'İstanbul', primaryColor: '#C8102E', secondaryColor: '#f4f4f2' },
  seasonYear: 2026,
  capital: 120_000_000,
  monthlyFixedCost: 4_500_000,
  ...over,
});

export const game = (mode: GameMode = 'owner', careerId = 'career-1', over: Partial<NewGameInput> = {}): GameState =>
  createGame(input({ mode, ...over }), careerId);
