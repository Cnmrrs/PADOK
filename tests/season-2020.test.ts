import { it } from 'vitest';
import { seasonWorld } from '../src/data/seasons';
import { createEngine } from '../src/simulation/create-engine';
import { createGame } from '../src/simulation/new-game';
import { input } from './helpers';
import { play } from './season';

it('2020 sezonundan başlayan kariyer 3 sezon boyunca tutarlı ilerler', () => {
  const team = seasonWorld(2020).teams[4]!.id;
  play(createEngine(createGame({ ...input({ mode: 'principal', seasonYear: 2020 }), existingTeamId: team }, 'long-2020')), 3);
}, 90_000);
