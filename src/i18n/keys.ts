import type { strings } from './strings';
import type { tr } from './tr';

export type MsgKey = keyof typeof tr | keyof typeof strings;
