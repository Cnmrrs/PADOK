import type { IsoDate } from '../core/date';
import type { Localized, Message, MessageParam } from './message';

export const PRESS_TONES = ['calm', 'bold', 'blame', 'dodge'] as const;
export type PressTone = (typeof PRESS_TONES)[number];
export const PRESS_TOPICS = ['win', 'podium', 'good', 'bad', 'dnf', 'crash', 'kept', 'broken', 'teammates', 'rival', 'pressure', 'future', 'money', 'next'] as const;
export type PressTopic = (typeof PRESS_TOPICS)[number];

export interface PressQuestion {
  topic: PressTopic;
  /** Soruyu soran kurgu yayın */
  outlet: string;
  params: Record<string, MessageParam>;
  /** Sorunun ilgilendirdiği pilotlar ya da rakip takım */
  a?: string;
  b?: string;
  /** İddialı cevabın verdiği söz: gelecek yarışta en az bu sıra. 0 ise söz yoktur. */
  promise: number;
  tone?: PressTone;
  /** Oyuncunun kendi cümlesi */
  said?: string;
  effects?: Message[];
}

export interface PressConference {
  gp: Localized;
  expires: IsoDate;
  status: 'waiting' | 'open' | 'done';
  questions: PressQuestion[];
}

export interface PressPromise { year: number; round: number; position: number }
