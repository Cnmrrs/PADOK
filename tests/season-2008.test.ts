import { it } from 'vitest';
import { seasonWorld } from '../src/data/seasons';
import { createEngine } from '../src/simulation/create-engine';
import { createGame } from '../src/simulation/new-game';
import { input } from './helpers';
import { play } from './season';

it('2008 sezonundan başlayan kariyer 2 sezon boyunca tutarlı ilerler', () => {
  const team = seasonWorld(2008).teams[4]!.id;
  play(createEngine(createGame({ ...input({ mode: 'principal', seasonYear: 2008 }), existingTeamId: team }, 'long-2008')), 2);
}, 90_000);
