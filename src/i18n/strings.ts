import { rulesStrings } from './strings-rules';
import { pressStrings } from './strings-press';
import { uiStrings } from './strings-ui';
import { worldStrings } from './strings-world';

export const strings = { ...worldStrings, ...uiStrings, ...pressStrings, ...rulesStrings } as const;
