import type { AppContext } from '../../app/context';
import { go, routeParam } from '../../app/router';
import { yearOf } from '../../core/date';
import * as i18n from '../../i18n/i18n';
import { say, t } from '../../i18n/i18n';
import { helmetOf, lookOf } from '../../model/design';
import type { GameState } from '../../model/game-state';
import { DRIVER_JOBS, DRIVER_SKILLS, STAFF_ROLES, STAFF_SLOTS, type DriverJob, type OfferTerms, type Person, type StaffRole } from '../../model/world';
import { acquisition, severance, talkBlockedUntil, TALK_INTENTS } from '../../simulation/market';
import { ageOn, available, contractOf, freeAgents, futureContractOf, isRaceJob, marketSalary, marketValue, overall, relation, teamDrivers, teamStaff, VACANT_SKILL } from '../../simulation/people';
import { driverStandings } from '../../simulation/standings';
import { button, facts, link, panel } from '../components';
import { helmetSvg, suitSvg } from '../design-art';
import { openDialog, toast } from '../dialog';
import { h, type Child } from '../dom';
import { act, labelled, meter, moneyInput, moraleWord, personLink, readNumber, select, statList, table, tabs, teamName, traits } from '../parts';

const outText = (p: Person): string => say(`${i18n.dateShort(p.unavailableUntil!)} tarihine kadar yok`, `Out until ${i18n.dateShort(p.unavailableUntil!)}`);

export function driversScreen(app: AppContext, s: GameState): HTMLElement {
  const mine = teamDrivers(s, s.playerTeamId);
  const next = Object.values(s.contracts).filter((c) => c.teamId === s.playerTeamId && c.start > s.date && s.people[c.personId]!.driver);
  const table_ = driverStandings(s, yearOf(s.date));
  const racers = mine.filter((x) => isRaceJob(x.contract.job));
  const bond = racers.length === 2 ? relation(s, racers[0]!.person.id, racers[1]!.person.id) : null;
  return h('div', { class: 'stack' },
    h('div', { class: 'page-head' }, h('h1', null, t('nav.drivers')), link('career/market', say('Pilot ara', 'Find drivers'))),
    racers.length < 2 && h('p', { class: 'notice' }, say('Yarış koltuklarından biri boş. Bir yedeği yarış pilotu yapabilir ya da piyasadan pilot alabilirsin.', 'A race seat is empty. Promote a reserve or sign a driver.')),
    h('div', { class: 'cards' }, mine.map(({ person: p, contract: c }) => {
      const row = table_.find((r) => r.id === p.id);
      return h('section', { class: 'panel' },
        h('header', { class: 'panel-head' }, h('h2', null, personLink(p)), h('span', { class: 'tag' }, t(`job.${c.job}`))),
        h('div', { class: 'big-row' }, h('span', { class: 'big' }, overall(p)), h('span', { class: 'muted' }, say(`${ageOn(p, s.date)} yaş, ${i18n.country(p.nationality)}`, `Age ${ageOn(p, s.date)}, ${i18n.country(p.nationality)}`), p.number ? `, #${p.number}` : '')),
        !available(p, s.date) && h('p', { class: 'notice' }, outText(p)),
        statList([[say('Moral', 'Morale'), p.morale, moraleWord(p.morale)], [say('Güven', 'Confidence'), p.confidence, moraleWord(p.confidence)], [say('Yorgunluk', 'Fatigue'), p.fatigue]]),
        facts([
          [say('Puan durumu', 'Standing'), row && row.points + row.wins > 0 ? say(`${row.position}. (${row.points} puan)`, `P${row.position} (${row.points} pts)`) : row ? say('Puanı yok', 'No points') : '–'],
          [say('Maaş', 'Salary'), i18n.money(c.annualSalary)], [say('Sözleşme sonu', 'Contract ends'), i18n.date(c.end)],
        ]),
        labelled(say('Rol', 'Role'), select(DRIVER_JOBS.map((j) => [j, t(`job.${j}`)] as [DriverJob, string]), c.job as DriverJob, (job) => {
          if (!act(app, 'contract/job', { personId: p.id, job }, say('Rol değişti.', 'Role changed.'))) app.session.onStateChange();
        }, `job-${p.id}`)));
    })),
    bond !== null && h('p', null, say('Yarış pilotlarının ilişkisi: ', 'Race drivers’ relationship: '), h('strong', null, bond > 25 ? say('iyi', 'good') : bond > -8 ? say('nötr', 'neutral') : bond > -35 ? say('gergin', 'tense') : say('kopma noktasında', 'breaking down'))),
    next.length > 0 && panel(say('Gelecek yıl', 'Next year'), h('ul', { class: 'plain' }, next.map((c) => h('li', null, personLink(s.people[c.personId]!), ` ${t(`job.${c.job}`)}, ${i18n.date(c.start)}`)))),
    h('p', { class: 'muted' }, say('Pilot puanları ve kişilikler oyunun tahminidir; resmî değerlendirme değildir. Maaşlar kurgudur.', 'Driver ratings and personalities are game estimates, not official figures. Salaries are fictional.')),
  );
}

const ROLE_EFFECT: Record<StaffRole, [string, string]> = {
  technicalDirector: ['Bütün parça projeleri ve gelecek yılın aracı', 'All part projects and next year’s car'], aerodynamicist: ['Kanat, taban ve gövde projeleri', 'Wing, floor and bodywork projects'],
  vehiclePerformance: ['Mekanik parça projeleri', 'Mechanical part projects'], raceEngineer: ['Antrenmanda doğru ayarı bulma', 'Finding the setup in practice'], strategist: ['Yarış stratejisi ve hava tahmini', 'Race strategy and weather forecasts'],
  sportingDirector: ['Hakem kararlarına itiraz ve denetim', 'Stewards and compliance'], pitChief: ['Pit stop hızı ve hata oranı', 'Pit stop speed and errors'], commercialDirector: ['Sponsor teklifleri ve ürün satışı', 'Sponsor offers and merchandise'],
  communications: ['Sponsor memnuniyeti ve basın', 'Sponsor mood and press'], academyHead: ['Akademiden gelen gençler', 'Academy intake'], doctor: ['Pilotların hastalık riski', 'Driver illness risk'],
};

export function staffScreen(_app: AppContext, s: GameState): HTMLElement {
  const rows = STAFF_ROLES.flatMap((role) => {
    const list = teamStaff(s, s.playerTeamId, role);
    const cells = (p: Person | null) => {
      const c = p && contractOf(s, p.id);
      return h('tr', null,
        h('td', null, h('strong', null, t(`role.${role}`)), h('span', { class: 'cell-note' }, say(...ROLE_EFFECT[role]))),
        h('td', null, p ? personLink(p) : h('span', { class: 'is-out' }, say('Boş', 'Vacant'))), h('td', null, meter(p ? p.skill : VACANT_SKILL)), h('td', null, p ? moraleWord(p.morale) : '–'),
        h('td', { class: 'num' }, c ? i18n.money(c.annualSalary) : '–'), h('td', { class: 'nowrap' }, c ? i18n.date(c.end) : '–'),
        h('td', null, button(say('Aday ara', 'Find candidates'), () => { marketRole = role; go('career/market'); }, { small: true, key: `find-${role}-${p?.id ?? 'x'}` })));
    };
    const out = list.map((p) => cells(p));
    for (let i = list.length; i < STAFF_SLOTS[role]; i++) out.push(cells(null));
    return out;
  });
  const boss = teamStaff(s, s.playerTeamId, 'principal').filter((p) => !p.isPlayer)[0];
  return h('div', { class: 'stack' }, h('h1', null, t('nav.staff')),
    h('p', { class: 'muted' }, say('Her görev oyunda bir hesabı değiştirir. Boş görev zayıf bir geçici ekiple doldurulmuş sayılır.', 'Every position changes a calculation in the game. A vacancy counts as a weak temporary team.')),
    boss && h('p', null, say('Takım patronun: ', 'Your team principal: '), personLink(boss)),
    table([[say('Görev ve etkisi', 'Position and effect')], [say('Kişi', 'Person')], [say('Seviye', 'Skill')], [say('Moral', 'Morale')], [say('Maaş', 'Salary'), 'num'], [say('Bitiş', 'Ends')], ['']], rows));
}

let marketRole: 'driver' | StaffRole = 'driver';
let marketScope: 'all' | 'free' | 'ending' = 'all';
let marketSort: 'skill' | 'potential' | 'salary' | 'age' = 'skill';
let search = '';

export function marketScreen(app: AppContext, s: GameState): HTMLElement {
  const free = new Set(freeAgents(s).map((p) => p.id));
  const year = yearOf(s.date);
  const query = search.toLocaleLowerCase(i18n.getLanguage());
  const people = Object.values(s.people).filter((p) => {
    if (p.role !== marketRole || p.retired || p.isPlayer) return false;
    const c = contractOf(s, p.id);
    if (c?.teamId === s.playerTeamId) return false;
    if (query && !p.name.toLocaleLowerCase(i18n.getLanguage()).includes(query)) return false;
    if (marketScope === 'free') return free.has(p.id);
    if (marketScope === 'ending') return free.has(p.id) || (c !== undefined && yearOf(c.end) === year && !futureContractOf(s, p.id));
    return true;
  });
  const value = { skill: overall, potential: (p: Person) => p.potential, salary: (p: Person) => marketSalary(p, s.date), age: (p: Person) => -ageOn(p, s.date) }[marketSort];
  people.sort((a, b) => value(b) - value(a));
  const refresh = () => app.session.onStateChange();
  const box = h('input', { type: 'search', value: search, placeholder: say('Ada göre ara', 'Search by name'), 'aria-label': say('Ada göre ara', 'Search by name'), 'data-k': 'market-search', onchange: () => { search = box.value; refresh(); } });
  return h('div', { class: 'stack' }, h('h1', null, t('nav.market')),
    h('div', { class: 'filters' },
      labelled(say('Görev', 'Position'), select([['driver', t('role.driver')], ...STAFF_ROLES.map((r) => [r, t(`role.${r}`)] as [StaffRole, string])], marketRole, (v) => { marketRole = v; refresh(); }, 'market-role')),
      labelled(say('Kapsam', 'Scope'), select([['all', say('Herkes', 'Everyone')], ['free', say('Serbest', 'Free agents')], ['ending', say('Bu yıl biten', 'Ending this year')]], marketScope, (v) => { marketScope = v; refresh(); }, 'market-scope')),
      labelled(say('Sıralama', 'Sort'), select([['skill', say('Seviye', 'Skill')], ['potential', say('Potansiyel', 'Potential')], ['salary', say('Beklenen maaş', 'Expected salary')], ['age', say('En genç', 'Youngest')]], marketSort, (v) => { marketSort = v; refresh(); }, 'market-sort')),
      labelled(say('Ad', 'Name'), box)),
    people.length === 0 ? h('p', { class: 'muted' }, say('Bu ölçütlere uyan kimse yok.', 'Nobody matches these filters.')) :
      table([[say('Ad', 'Name')], [say('Yaş', 'Age'), 'num'], [say('Seviye', 'Skill')], [say('Potansiyel', 'Potential')], [say('Takım', 'Team')], [say('Sözleşme', 'Contract')], [say('Beklenen maaş', 'Expected salary'), 'num'], ['']],
        people.slice(0, 80).map((p) => {
          const c = contractOf(s, p.id);
          const future = futureContractOf(s, p.id);
          return h('tr', null, h('td', null, personLink(p), h('span', { class: 'cell-note' }, i18n.country(p.nationality))), h('td', { class: 'num' }, ageOn(p, s.date)), h('td', null, meter(overall(p))),
            h('td', null, potentialWord(p)), h('td', null, c ? teamName(s, c.teamId) : say('Serbest', 'Free')),
            h('td', null, c ? i18n.dateShort(c.end) + ` ${yearOf(c.end)}` : '–', future && h('span', { class: 'cell-note' }, say('Sonra: ', 'Then: '), s.teams[future.teamId]!.name)), h('td', { class: 'num' }, i18n.money(marketSalary(p, s.date))),
            h('td', null, button(say('Görüş', 'Talk'), () => startTalk(app, p), { small: true, key: `talk-${p.id}` })));
        })));
}
/** Potansiyel kesin sayı olarak bilinmez; gözlemci izlenimi verilir. */
const potentialWord = (p: Person): string => {
  const room = p.potential - overall(p);
  return p.potential >= 93 ? say('Şampiyon adayı', 'Title calibre') : p.potential >= 87 ? say('Çok yüksek', 'Very high') : room > 8 ? say('Gelişime açık', 'Room to grow') : room > 3 ? say('Biraz gelişir', 'Some growth') : say('Seviyesinde', 'At level');
};

function startTalk(app: AppContext, p: Person, job?: DriverJob): void {
  if (act(app, 'talk/open', { personId: p.id, ...(job ? { job } : {}) })) go('career/talk', p.id);
}

/** Pilotun kaskı ve tulumu; tasarım stüdyosundaki görünümle aynı. */
function kitRow(s: GameState, p: Person, teamId: string): HTMLElement {
  const look = lookOf(s.teams[teamId]!);
  return h('div', { class: 'kit-row' }, helmetSvg(helmetOf(look.kit!, p.id), say('Kask', 'Helmet'), 96), suitSvg(look.kit!.suit, look, say('Tulum', 'Race suit'), 130));
}

export function personScreen(app: AppContext, s: GameState): HTMLElement {
  const p = s.people[routeParam()];
  if (!p) return h('p', { class: 'notice' }, say('Bu kişi artık listede yok.', 'This person is no longer listed.'));
  const c = contractOf(s, p.id);
  const future = futureContractOf(s, p.id);
  const mine = c?.teamId === s.playerTeamId;
  const blocked = talkBlockedUntil(s, p.id);
  const buy = c && !mine && !future ? acquisition(s, p, true) : null;
  const canTalk = !p.isPlayer && !p.retired && !(p.role === 'principal' && s.mode === 'principal') && !(future && future.teamId !== s.playerTeamId);
  const bonus = async (): Promise<void> => {
    const input = moneyInput(Math.max(50_000, Math.round((c?.annualSalary ?? 500_000) * 0.1)), 10_000, 10_000);
    if ((await openDialog({ title: say('Prim ver', 'Pay a bonus'), body: labelled(say('Tutar (dolar)', 'Amount (USD)'), input), actions: [{ id: 'ok', label: say('Öde', 'Pay'), tone: 'primary' }] })) === 'ok') act(app, 'contract/bonus', { personId: p.id, amount: readNumber(input) }, say('Prim ödendi.', 'Bonus paid.'));
  };
  const end = async (): Promise<void> => {
    const answer = await openDialog({ title: say(`${p.name} ile yollar ayrılsın mı?`, `Part ways with ${p.name}?`), body: h('p', null, say(`${i18n.money(severance(s, c!))} tazminat ödenir, ilişkiniz bozulur ve ekibin morali biraz düşer.`, `You pay ${i18n.money(severance(s, c!))} in severance, the relationship suffers and team morale dips.`)), actions: [{ id: 'ok', label: say('Sözleşmeyi feshet', 'Terminate contract'), tone: 'danger' }] });
    if (answer === 'ok') act(app, 'contract/terminate', { personId: p.id });
  };
  return h('div', { class: 'stack' },
    h('div', { class: 'page-head' }, h('h1', null, p.name), p.real ? h('span', { class: 'prov prov-current' }, say('Gerçek kişi, puanlar tahmin', 'Real person, estimated ratings')) : h('span', { class: 'prov prov-fictional' }, say('Kurgu kişi', 'Fictional person'))),
    !available(p, s.date) && h('p', { class: 'notice' }, outText(p)), p.retired && h('p', { class: 'notice' }, say('Emekli oldu.', 'Retired.')),
    p.driver && c && kitRow(s, p, c.teamId),
    h('div', { class: 'two' },
      panel(say('Profil', 'Profile'), facts([
        [say('Görev', 'Role'), t(`role.${p.role}`)], [say('Yaş', 'Age'), ageOn(p, s.date)], [say('Uyruk', 'Nationality'), i18n.country(p.nationality)], [say('Kişilik', 'Personality'), traits(p)],
        [say('Genel seviye', 'Overall'), overall(p)], [say('Potansiyel', 'Potential'), potentialWord(p)], [say('İtibar', 'Reputation'), Math.round(p.reputation)],
        ...(p.driver ? [[say('Piyasa değeri', 'Market value'), i18n.money(marketValue(p, s.date))] as [string, Child]] : []),
      ])),
      panel(say('Sözleşme', 'Contract'), [
        c ? facts([[say('Takım', 'Team'), teamName(s, c.teamId)], [say('Rol', 'Role'), t(`job.${c.job}`)], [say('Yıllık maaş', 'Annual salary'), i18n.money(c.annualSalary)], [say('Bitiş', 'Ends'), i18n.date(c.end)],
          ...(c.winBonus ? [[say('Galibiyet primi', 'Win bonus'), i18n.money(c.winBonus)] as [string, Child]] : []), ...(c.titleBonus ? [[say('Şampiyonluk primi', 'Title bonus'), i18n.money(c.titleBonus)] as [string, Child]] : []),
          [say('Serbest kalma maddesi', 'Release clause'), c.releaseClause ? i18n.money(c.releaseClause) : say('Yok', 'None')]]) : h('p', null, say('Sözleşmesi yok.', 'No contract.')),
        future && h('p', null, say('Gelecek yıl: ', 'Next year: '), h('strong', null, s.teams[future.teamId]!.name)),
        buy && buy.cost > 0 && h('p', { class: 'muted' }, say(`Sözleşmesi sürerken almak için eski takımına ${i18n.money(buy.cost)} ödenir.`, `Signing now means paying ${i18n.money(buy.cost)} to the current team.`)),
        blocked && h('p', { class: 'muted' }, say(`${i18n.date(blocked)} tarihine kadar görüşmüyor.`, `Not talking until ${i18n.date(blocked)}.`)),
        h('div', { class: 'actions' }, canTalk && !blocked && button(mine ? say('Sözleşme yenile', 'Renew contract') : say('Görüşme başlat', 'Open talks'), () => startTalk(app, p, mine && p.driver ? (c!.job as DriverJob) : undefined), { tone: 'primary', key: 'talk' }),
          mine && !p.isPlayer && button(say('Prim ver', 'Pay bonus'), () => void bonus(), { key: 'bonus' }), mine && !p.isPlayer && button(say('Feshet', 'Terminate'), () => void end(), { tone: 'danger', key: 'fire' })),
      ])),
    h('div', { class: 'two' },
      p.driver && panel(say('Yetenekler', 'Skills'), statList(DRIVER_SKILLS.map((k) => [t(`skill.${k}`), p.driver![k]]))),
      panel(say('Durum', 'Condition'), statList([[say('Moral', 'Morale'), p.morale, moraleWord(p.morale)], ...(p.driver ? ([[say('Güven', 'Confidence'), p.confidence, moraleWord(p.confidence)], [say('Kondisyon', 'Fitness'), p.fitness], [say('Yorgunluk', 'Fatigue'), p.fatigue]] as [string, number, string?][]) : []), [say('Sadakat', 'Loyalty'), p.loyalty], [say('Hırs', 'Ambition'), p.ambition]]))),
    p.history.length > 0 && panel(say('Sezonlar', 'Seasons'), table([[say('Yıl', 'Year')], [say('Takım', 'Team')], [say('Sıra', 'Position'), 'num'], [say('Puan', 'Points'), 'num'], [say('Galibiyet', 'Wins'), 'num']], p.history.toReversed().map((r) => h('tr', null, h('td', null, r.year), h('td', null, s.teams[r.teamId]?.name ?? '–'), h('td', { class: 'num' }, r.position), h('td', { class: 'num' }, r.points), h('td', { class: 'num' }, r.wins))))));
}

const INTENT_LABEL: Record<(typeof TALK_INTENTS)[number], [string, string]> = {
  project: ['Projeyi anlat', 'Describe the project'], praise: ['Yeteneğini öv', 'Praise their talent'], loyalty: ['Aile ruhundan söz et', 'Talk about the team spirit'], budget: ['Bütçe sınırını açıkla', 'Explain the budget'],
  pressure: ['Acele ettir', 'Apply pressure'], respect: ['Ne istediğini sor', 'Ask what matters'], role: ['Öncelikli rol öner', 'Offer a priority role'],
};
let draft: { id: string; askSalary: number; terms: OfferTerms } | null = null;

export function talkScreen(app: AppContext, s: GameState): HTMLElement {
  const personId = routeParam();
  const p = s.people[personId];
  const n = Object.values(s.negotiations).filter((x) => x.personId === personId).at(-1);
  if (!p || !n) return h('div', { class: 'stack' }, h('p', { class: 'notice' }, say('Açık bir görüşme yok.', 'There are no open talks.')), link('career/market', t('nav.market')));
  if (draft?.id !== n.id) draft = { id: n.id, askSalary: n.ask.salary, terms: { ...n.ask } };
  const d = draft.terms;
  const c = contractOf(s, p.id);
  const mineNow = c?.teamId === s.playerTeamId;
  const cost = acquisition(s, p, d.startNow);
  const open = n.status === 'open';
  const text = h('input', { type: 'text', maxlength: 240, autocomplete: 'off', placeholder: say('Kendi cümleni yaz', 'Write in your own words'), 'aria-label': say('Mesajın', 'Your message'), 'data-k': 'talk-text' });
  const num = (key: 'salary' | 'signingBonus' | 'winBonus' | 'titleBonus', step: number) => {
    const el = h('input', { type: 'number', min: 0, step, value: d[key], inputmode: 'numeric', 'data-money': true, 'data-k': `t-${key}`, oninput: () => { d[key] = Number(el.value); } });
    return el;
  };
  const clause = h('input', { type: 'number', min: 0, step: 1_000_000, value: d.releaseClause ?? '', 'data-money': true, placeholder: say('Yok', 'None'), 'data-k': 't-clause', oninput: () => { d.releaseClause = clause.value === '' ? null : Number(clause.value); } });
  const refresh = () => app.session.onStateChange();
  return h('div', { class: 'stack' },
    h('div', { class: 'page-head' }, h('h1', null, say(`${p.name} ile görüşme`, `Talks with ${p.name}`)), h('a', { href: `#/career/person/${p.id}`, class: 'text-link' }, say('Profili aç', 'Open profile'))),
    h('div', { class: 'two talk' },
      h('section', { class: 'panel' }, h('header', { class: 'panel-head' }, h('h2', null, say('Konuşma', 'Conversation')), open && h('span', { class: 'muted' }, say(`Sabrı: ${n.patience} teklif`, `Patience: ${n.patience} offers`))),
        h('ol', { class: 'chat', 'aria-live': 'polite' }, n.lines.map((l) => h('li', { class: l.who === 'me' ? 'is-me' : 'is-them' }, h('span', { class: 'sr' }, l.who === 'me' ? say('Sen: ', 'You: ') : `${p.name}: `), typeof l.text === 'string' ? l.text : i18n.tm(l.text)))),
        open && h('form', { class: 'field-row', onsubmit: (e: Event) => { e.preventDefault(); if (text.value.trim()) act(app, 'talk/say', { id: n.id, text: text.value }); } }, text, h('button', { type: 'submit', class: 'btn' }, say('Söyle', 'Say'))),
        open && h('div', { class: 'actions' }, TALK_INTENTS.filter((i) => !n.usedIntents.includes(i) && (i !== 'role' || p.driver)).map((i) => button(say(...INTENT_LABEL[i]), () => act(app, 'talk/say', { id: n.id, intent: i }), { small: true, key: `i-${i}` }))),
        n.status === 'agreed' && h('p', { class: 'notice is-good' }, say('Anlaşma imzalandı.', 'The deal is signed.')), n.status === 'failed' && h('p', { class: 'notice' }, say('Görüşme sonuçsuz bitti.', 'The talks have failed.'))),
      open && h('form', { class: 'panel', novalidate: true, onsubmit: (e: Event) => {
        e.preventDefault();
        if (act(app, 'talk/offer', { id: n.id, terms: { ...d } }) && app.session.state?.negotiations[n.id]?.status === 'agreed') toast(say('Anlaşma sağlandı.', 'Agreement reached.'));
      } },
        h('h2', null, say('Teklifin', 'Your offer')),
        p.driver && labelled(say('Rol', 'Role'), select(DRIVER_JOBS.map((j) => [j, t(`job.${j}`)] as [DriverJob, string]), d.job as DriverJob, (v) => { d.job = v; }, 't-job')),
        labelled(say('Yıllık maaş (dolar)', 'Annual salary (USD)'), num('salary', 50_000), say(`Son beklentisi: ${i18n.money(n.ask.salary)}`, `Latest ask: ${i18n.money(n.ask.salary)}`)),
        labelled(say('Süre', 'Length'), select(['1', '2', '3', '4', '5'].map((y) => [y, say(`${y} yıl`, `${y} years`)]), String(d.years), (v) => { d.years = Number(v); }, 't-years')),
        labelled(say('İmza parası', 'Signing fee'), num('signingBonus', 50_000)),
        p.driver && [labelled(say('Galibiyet primi', 'Win bonus'), num('winBonus', 10_000)), labelled(say('Şampiyonluk primi', 'Title bonus'), num('titleBonus', 50_000)), labelled(say('Serbest kalma maddesi', 'Release clause'), clause)],
        !mineNow && labelled(say('Başlangıç', 'Start'), select([['now', say('Hemen', 'Immediately')], ['next', say(`1 Ocak ${yearOf(s.date) + 1}`, `1 January ${yearOf(s.date) + 1}`)]], d.startNow ? 'now' : 'next', (v) => { d.startNow = v === 'now'; refresh(); }, 't-start')),
        cost.cost > 0 && h('p', { class: 'notice' }, say(`Eski takımına ${i18n.money(cost.cost)} ödemen gerekir.`, `You must also pay ${i18n.money(cost.cost)} to the current team.`)),
        h('div', { class: 'actions' }, h('button', { type: 'submit', class: 'btn btn-primary', 'data-k': 'offer' }, say('Teklifi sun', 'Make offer')), button(say('Masadan kalk', 'Leave the table'), () => { if (act(app, 'talk/leave', { id: n.id })) go('career/person', p.id); }, { key: 'leave' })))));
}

let rivalTab = '';
export function rivalsScreen(app: AppContext, s: GameState): HTMLElement {
  if (!s.teams[rivalTab]) rivalTab = s.playerTeamId;
  const tm = s.teams[rivalTab]!;
  const boss = teamStaff(s, tm.id, 'principal')[0];
  return h('div', { class: 'stack' }, h('h1', null, t('nav.rivals')),
    tabs(app, say('Takım', 'Team'), Object.values(s.teams).map((x) => [x.id, x.name] as [string, string]), rivalTab, (v) => { rivalTab = v; }),
    h('div', { class: 'two' },
      panel(tm.name, facts([
        [say('Merkez', 'Base'), `${tm.headquarters}, ${i18n.country(tm.nationality)}`], [t('role.principal'), boss ? boss.name : '–'], [say('Motor', 'Power unit'), s.engines[tm.car.engineSupplierId]!.name], [say('İtibar', 'Reputation'), Math.round(tm.reputation)],
        [say('Araç anlayışı', 'Car concept'), t(`concept.${tm.car.concept}`)], [say('Tesis ortalaması', 'Average facility level'), (Object.values(tm.facilities).reduce((n, f) => n + f.level, 0) / 8).toFixed(1)],
      ])),
      panel(t('nav.drivers'), h('ul', { class: 'plain' }, teamDrivers(s, tm.id).map(({ person: p, contract: k }) => h('li', null, personLink(p), ` ${t(`job.${k.job}`)}, ${overall(p)}, ${yearOf(k.end)}`))))),
    panel(t('nav.staff'), h('ul', { class: 'plain cols' }, teamStaff(s, tm.id).filter((p) => p.role !== 'principal').map((p) => h('li', null, h('span', { class: 'muted' }, `${t(`role.${p.role}`)}: `), personLink(p), ` ${Math.round(p.skill)}`)))),
    h('p', { class: 'muted' }, say('Rakiplerin kasası ve projeleri gizlidir. Buradaki seviyeler gözlemci tahminidir.', 'Rivals’ finances and projects are secret. The levels here are scout estimates.')));
}

export function resetPeopleViews(): void {
  draft = null;
  search = '';
  marketRole = 'driver';
  rivalTab = '';
}
