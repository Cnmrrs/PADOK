import { SCHEMA_VERSION } from '../model/game-state';
import { SaveError } from './errors';
import { migrateV1 } from './migrate-v1';

export type RawState = Record<string, unknown> & { schemaVersion?: unknown };

/**
 * MIGRATIONS[n], n sürümündeki kaydı n+1 sürümüne taşır.
 * Yayımlanmış bir adım asla değiştirilmez; yalnızca yenisi eklenir.
 */
export type Migrations = Readonly<Record<number, (state: RawState) => RawState>>;

export const MIGRATIONS: Migrations = { 1: migrateV1 };

export function migrate(
  raw: RawState,
  migrations: Migrations = MIGRATIONS,
  target: number = SCHEMA_VERSION,
): RawState {
  let version = raw.schemaVersion;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    throw new SaveError('corrupt', 'schemaVersion');
  }
  if (version > target) throw new SaveError('newerVersion', `v${version} > v${target}`);
  let state = raw;
  while ((version as number) < target) {
    const step = migrations[version as number];
    if (!step) throw new SaveError('corrupt', `v${version} için taşıma adımı yok`);
    state = { ...step(state), schemaVersion: (version as number) + 1 };
    version = (version as number) + 1;
  }
  return state;
}
