import type { AppContext } from '../../app/context';
import * as i18n from '../../i18n/i18n';
import { say, t } from '../../i18n/i18n';
import type { GameState } from '../../model/game-state';
import { PRESS_TONES, type PressQuestion, type PressTone } from '../../model/press';
import { answerKey } from '../../simulation/press';
import { link } from '../components';
import { h } from '../dom';
import { act } from '../parts';

const TONE: Record<PressTone, () => string> = {
  calm: () => say('Sakin', 'Calm'), bold: () => say('İddialı', 'Bold'), blame: () => say('Sert', 'Harsh'), dodge: () => say('Geçiştir', 'Dodge'),
};
const answerText = (q: PressQuestion, tone: PressTone): string => i18n.tm({ key: answerKey(q, tone), params: q.params });

export function pressScreen(app: AppContext, s: GameState): HTMLElement {
  const press = s.press;
  const head = h('h1', null, t('nav.press'));
  if (!press || press.status === 'waiting') {
    return h('div', { class: 'stack narrow' }, head, h('p', { class: 'notice' }, press
      ? say('Gazeteciler seni bekliyor. Daveti gelen kutusundan cevaplayabilirsin.', 'Reporters are waiting. Answer the invitation in your inbox.')
      : say('Şu an basın toplantısı yok. Davetler yarışlardan sonra gelen kutusuna düşer.', 'There is no press conference right now. Invitations arrive in your inbox after races.')), link('career/inbox', t('nav.inbox')));
  }
  const index = press.questions.findIndex((q) => !q.tone);
  const current = press.questions[index];
  const text = h('input', { type: 'text', maxlength: 240, autocomplete: 'off', placeholder: say('Kendi cümleni yaz', 'Write in your own words'), 'aria-label': say('Cevabın', 'Your answer'), 'data-k': 'press-text' });
  const asked = current ? press.questions.slice(0, index + 1) : press.questions;
  return h('div', { class: 'stack narrow' },
    h('div', { class: 'page-head' }, head, h('span', { class: 'muted' }, current ? say(`${i18n.loc(press.gp)}, soru ${index + 1}/${press.questions.length}`, `${i18n.loc(press.gp)}, question ${index + 1}/${press.questions.length}`) : i18n.loc(press.gp))),
    h('section', { class: 'panel' },
      h('ol', { class: 'chat', 'aria-live': 'polite' }, asked.flatMap((q) => [
        h('li', { class: 'is-them' }, h('strong', { class: 'chat-who' }, q.outlet), i18n.tm({ key: `press.q.${q.topic}`, params: q.params })),
        q.tone && h('li', { class: 'is-me' }, h('span', { class: 'sr' }, say('Sen: ', 'You: ')), q.said ?? answerText(q, q.tone)),
        q.effects && h('li', { class: 'chat-note' }, q.effects.map((e) => i18n.tm(e)).join('. ')),
      ])),
      current && [
        h('div', { class: 'press-answers' }, PRESS_TONES.map((tone) => h('button', { type: 'button', class: 'btn press-answer', 'data-k': `press-${tone}`, onclick: () => act(app, 'press/answer', { tone }) },
          h('span', { class: 'press-tone' }, TONE[tone](), tone === 'bold' && current.promise > 0 && say(`, söz: gelecek yarışta ilk ${current.promise}`, `, promise: top ${current.promise} next race`)), answerText(current, tone)))),
        h('form', { class: 'field-row', onsubmit: (e: Event) => { e.preventDefault(); if (text.value.trim()) act(app, 'press/answer', { text: text.value }); } }, text, h('button', { type: 'submit', class: 'btn' }, say('Söyle', 'Say'))),
      ],
      !current && h('p', { class: 'notice is-good' }, say('Toplantı bitti. Yarının manşeti gelen kutunda.', 'The conference is over. Tomorrow’s headline is in your inbox.')),
      !current && link('career/hq', t('nav.hq'))),
    s.pressPromise && h('p', { class: 'muted' }, say(`Verdiğin söz: gelecek yarışta ilk ${s.pressPromise.position}. Tutarsan itibar ve güven kazanırsın, tutamazsan kaybedersin.`, `Your promise: top ${s.pressPromise.position} at the next race. Keep it to gain reputation and trust, break it and you lose them.`)));
}
