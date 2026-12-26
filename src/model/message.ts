import type { IsoDate } from '../core/date';
import type { MsgKey } from '../i18n/keys';

export interface Localized {
  tr: string;
  en: string;
}

export type MessageParam =
  | string
  | number
  | { money: number }
  | { date: IsoDate }
  | { text: Localized }
  | { key: MsgKey };

/**
 * Oyun mantığı hazır cümle değil, anahtar + değer üretir.
 * Böylece dil değişince eski iletiler de yeni dilde görünür.
 */
export interface Message {
  key: MsgKey;
  params?: Record<string, MessageParam>;
}
