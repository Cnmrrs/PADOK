import { expect, it } from 'vitest';
import { findStateProblems } from '../src/database/validate';
import { createEngine } from '../src/simulation/create-engine';
import { createGame } from '../src/simulation/new-game';
import { input } from './helpers';
import { play } from './season';

it('üç sezon tutarlı ilerler', () => {
  const e = createEngine(createGame({ ...input({ mode: 'owner' }), existingTeamId: 'fer', difficulty: 2 }, 'season-2'));
  play(e, 3);
  expect(findStateProblems(e.state)).toEqual([]);
});
