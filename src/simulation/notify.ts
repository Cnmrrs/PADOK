import type { IsoDate } from '../core/date';
import type { SystemContext } from '../core/engine';
import type { MsgKey } from '../i18n/keys';
import type { InboxItem } from '../model/game-state';
import type { MessageParam } from '../model/message';

export function notify(
  ctx: SystemContext, topic: InboxItem['topic'], subject: MsgKey, body: MsgKey, params: Record<string, MessageParam> = {}, event?: InboxItem['event'],
): InboxItem {
  const item: InboxItem = {
    id: ctx.newId('i'), date: ctx.state.date, topic, subject: { key: subject, params }, body: { key: body, params }, read: false, ...(event ? { event } : {}),
  };
  ctx.state.inbox.push(item);
  return item;
}
export const pendingDecisions = (inbox: readonly InboxItem[], date: IsoDate): InboxItem[] =>
  inbox.filter((i) => i.event && !i.event.chosen && (!i.event.expires || i.event.expires >= date));
