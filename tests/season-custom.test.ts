import { expect, it } from 'vitest';
import { findStateProblems } from '../src/database/validate';
import { createEngine } from '../src/simulation/create-engine';
import { game } from './helpers';
import { play } from './season';

it('üç sezon tutarlı ilerler', () => {
  const e = createEngine(game('principal', 'season-1'));
  play(e, 3);
  expect(findStateProblems(e.state)).toEqual([]);
});
