import type { GameState } from '../model/game-state';
import { checksum } from './checksum';
import { SaveError } from './errors';
import { migrate, type RawState } from './migrations';
import { assertValidState } from './validate';

export interface Encoded {
  payload: string;
  checksum: string;
}

export function encodeState(state: GameState): Encoded {
  const payload = JSON.stringify(state);
  return { payload, checksum: checksum(payload) };
}

/** Özet denetimi → ayrıştırma → sürüm taşıma → yapı denetimi. */
export function decodeState({ payload, checksum: expected }: Encoded): GameState {
  if (typeof payload !== 'string' || checksum(payload) !== expected) {
    throw new SaveError('corrupt', 'checksum');
  }
  try {
    const parsed: unknown = JSON.parse(payload);
    if (typeof parsed !== 'object' || parsed === null) throw new SaveError('corrupt', 'json');
    const state: unknown = migrate(parsed as RawState);
    assertValidState(state);
    return state;
  } catch (error) {
    if (error instanceof SaveError) throw error;
    throw new SaveError('corrupt', error instanceof Error ? error.message : 'json', { cause: error });
  }
}
