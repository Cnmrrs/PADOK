export type SaveErrorCode =
  | 'unavailable'
  | 'quota'
  | 'notFound'
  | 'corrupt'
  | 'newerVersion'
  | 'notABackup'
  | 'fileTooLarge'
  | 'unknown';

export class SaveError extends Error {
  readonly code: SaveErrorCode;

  constructor(code: SaveErrorCode, detail?: string, options?: ErrorOptions) {
    super(detail ?? code, options);
    this.name = 'SaveError';
    this.code = code;
  }
}

export function toSaveError(error: unknown): SaveError {
  if (error instanceof SaveError) return error;
  const name = (error as { name?: string } | null)?.name;
  if (name === 'QuotaExceededError') return new SaveError('quota', undefined, { cause: error });
  return new SaveError('unknown', error instanceof Error ? error.message : String(error), {
    cause: error,
  });
}
