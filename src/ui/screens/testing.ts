import type { AppContext } from '../../app/context';
import { yearOf } from '../../core/date';
import * as i18n from '../../i18n/i18n';
import { say, t } from '../../i18n/i18n';
import type { GameState } from '../../model/game-state';
import { EFFORTS, PROGRAMMES, TEST_DAY_COST, type Effort, type PreSeason, type Programme, type TestPlan } from '../../model/testing';
import { COMPONENTS } from '../../model/world';
import { teamRating } from '../../race/performance';
import { knowledgeEffects, knowledgeOf } from '../../simulation/knowledge';
import { available, teamDrivers } from '../../simulation/people';
import { circuitName, crewPlan, faultRisk, openTestDay, targetLaps, TEST_REPAIR, testQuality, testStart } from '../../simulation/testing';
import { button, facts, panel } from '../components';
import { h, type Child } from '../dom';
import { act, decimal, labelled, lapText, select, signedNumber, statList, table, teamName } from '../parts';
import { confirmAction } from './management';

/** Seçilen plan yalnızca o günün taslağıdır; koşulunca kayda geçer. */
let draft: { key: string; plan: TestPlan[] } | null = null;
let shownDay: number | null = null;
export function resetTestingViews(): void {
  draft = null;
  shownDay = null;
}

const ABOUT: Record<Programme, () => string> = {
  mileage: () => say('En zayıf parçalar bulunur ve sağlamlaştırılır.', 'Finds and strengthens the weakest parts.'),
  aero: () => say('Bu sezonki geliştirme projeleri daha çok kazandırır ve daha az şaşırtır.', 'This season’s development projects gain more and surprise less.'),
  setup: () => say('Hafta sonlarına daha iyi bir ayarla gelirsin.', 'You arrive at race weekends with a better setup.'),
  race: () => say('Pilotlar yarışlara lastiği tanıyarak başlar, güvenleri daha çok artar.', 'Drivers start races knowing the tyres and gain more confidence.'),
};
const pct = (n: number): string => `%${Math.round(n * 100)}`;
const percent = (n: number): string => (i18n.getLanguage() === 'tr' ? pct(n) : `${Math.round(n * 100)}%`);

export function testingScreen(app: AppContext, s: GameState): HTMLElement {
  const year = yearOf(s.date);
  const head = h('h1', null, t('nav.testing'));
  const test = s.testing?.year === year ? s.testing : null;
  if (!test) {
    const plan = testStart(s, year);
    return h('div', { class: 'stack narrow' }, head, h('p', { class: 'notice' }, !plan
      ? say('Bu sezonun kurallarında test yok.', 'This season’s rules do not allow testing.')
      : plan.start > s.date
        ? say(`Testler ${i18n.date(plan.start)} günü başlar ve ${plan.days} gün sürer. Zamanı ilerletince oyun o gün durur.`, `Testing starts on ${i18n.date(plan.start)} and lasts ${plan.days} days. The game stops there when you advance time.`)
        : say('Bu sezonun testleri geride kaldı. Sonraki testler gelecek sezondan önce.', 'This season’s tests are over. The next ones come before next season.')));
  }
  const day = openTestDay(s);
  const place = i18n.tm(circuitName(s));
  return h('div', { class: 'stack' }, head,
    h('p', { class: 'muted' }, say(
      `${place}, ${test.days} gün. Araç her gün sabah ve öğleden sonra birer kez çıkar. Test yeri ve gün sayısı oyunun kendi düzenidir.`,
      `${place}, ${test.days} days. The car runs once in the morning and once in the afternoon. The venue and number of days are the game’s own format.`)),
    test.skipped && h('p', { class: 'notice' }, say('Takım bu yıl testlere katılmadı.', 'The team is not attending the tests this year.')),
    day !== null && planPanel(app, s, test, day),
    day === null && !test.skipped && test.reports.length < test.days && h('div', { class: 'notice row' },
      h('span', null, say(`${test.reports.length}. gün tamamlandı.`, `Day ${test.reports.length} is complete.`)),
      button(say('Sonraki test gününe geç', 'Go to the next test day'), () => { shownDay = null; act(app, 'time/advance', { days: 1 }); }, { tone: 'primary', key: 'test-next' })),
    !test.skipped && test.reports.length > 0 && learned(s),
    test.reports.length > 0 && reports(app, s, test));
}

function planPanel(app: AppContext, s: GameState, test: PreSeason, day: number): HTMLElement {
  const key = `${s.careerId}|${test.year}|${day}`;
  const crew = crewPlan(s, s.playerTeamId, day);
  const drivers = teamDrivers(s, s.playerTeamId).filter((x) => available(x.person, s.date)).map((x) => x.person);
  if (drivers.length === 0) return panel(say(`${day + 1}. gün`, `Day ${day + 1}`), h('p', null, say('Uygun pilotun yok. Araç bugün garajda kalır.', 'You have no available driver. The car stays in the garage today.')));
  if (draft?.key !== key || !draft.plan.every((p) => drivers.some((d) => d.id === p.driverId))) draft = { key, plan: crew };
  const plan = draft.plan;
  const refresh = (): void => app.session.onStateChange();
  const reliability = teamRating(s, s.playerTeamId).reliability;
  const slot = (i: number): HTMLElement => {
    const p = plan[i]!;
    const name = i === 0 ? say('Sabah', 'Morning') : say('Öğleden sonra', 'Afternoon');
    return h('fieldset', { class: 'choices test-slot' }, h('legend', null, name),
      h('div', { class: 'form-grid' },
        labelled(t('role.driver'), select(drivers.map((d) => [d.id, d.name] as [string, string]), p.driverId, (v) => { p.driverId = v; refresh(); }, `test-driver-${i}`), say(`Geri bildirim verimi ${percent(testQuality(s, s.playerTeamId, p.driverId))}`, `Feedback quality ${percent(testQuality(s, s.playerTeamId, p.driverId))}`)),
        labelled(say('Program', 'Programme'), select(PROGRAMMES.map((x) => [x, t(`programme.${x}`)] as [Programme, string]), p.programme, (v) => { p.programme = v; refresh(); }, `test-programme-${i}`), ABOUT[p.programme]()),
        labelled(say('Tempo', 'Effort'), select(EFFORTS.map((x) => [x, t(`effort.${x}`)] as [Effort, string]), p.effort, (v) => { p.effort = v; refresh(); }, `test-effort-${i}`),
          say(`Hedef ${targetLaps(test.circuit, p.effort)} tur, arıza riski ${percent(faultRisk(reliability, p.effort))}`, `Target ${targetLaps(test.circuit, p.effort)} laps, breakdown risk ${percent(faultRisk(reliability, p.effort))}`))));
  };
  return panel(say(`${day + 1}. gün programı`, `Day ${day + 1} programme`), [slot(0), slot(1),
    h('p', { class: 'muted' }, say(
      `Günlük gider ${i18n.money(TEST_DAY_COST)}, her arızanın tamiri ${i18n.money(TEST_REPAIR)}. Arıza turları keser ama kusuru ortaya çıkarır; sabah bozulan araç öğleden sonra daha az tur atar. Zorlamak pilotu daha çok yorar.`,
      `Each day costs ${i18n.money(TEST_DAY_COST)} and each breakdown ${i18n.money(TEST_REPAIR)} to repair. A breakdown cuts the running short but exposes the flaw; a car that fails in the morning does fewer laps in the afternoon. Pushing tires the driver more.`)),
    h('div', { class: 'actions' },
      button(say('Günü koş', 'Run the day'), () => { shownDay = null; if (act(app, 'testing/run', { plan: structuredClone(plan) })) draft = null; }, { tone: 'primary', key: 'test-run' }),
      button(say('Mühendislerin planı', 'Engineers’ plan'), () => { draft = { key, plan: crew }; refresh(); }, { key: 'test-crew' }),
      day === 0 && button(say('Testlere katılma', 'Skip testing'), async () => {
        if (await confirmAction(say('Testler atlansın mı?', 'Skip testing?'), say(`${i18n.money(TEST_DAY_COST * test.days)} cebinde kalır. Karşılığında geliştirme ve hafta sonu ayarları bütün sezon biraz kötüleşir, rakiplerin araçları ise sağlamlaşır.`, `You save ${i18n.money(TEST_DAY_COST * test.days)}. In return, development and weekend setups are slightly worse all season while rival cars become more reliable.`), say('Testleri atla', 'Skip testing'))) act(app, 'testing/skip', {});
      }, { key: 'test-skip' }))]);
}

function learned(s: GameState): HTMLElement {
  const k = knowledgeOf(s, s.playerTeamId);
  if (!k) return h('div');
  const e = knowledgeEffects(k);
  const base = knowledgeEffects(null);
  const parts = s.teams[s.playerTeamId]!.car.parts;
  const reliability = COMPONENTS.reduce((n, c) => n + parts[c].reliability, 0) / COMPONENTS.length;
  const change = (now: number, before: number): string => { const n = Math.round((now / before - 1) * 100); return n === 0 ? say('değişmedi', 'unchanged') : `${n > 0 ? '+' : '−'}${percent(Math.abs(n) / 100)}`; };
  return h('div', { class: 'two' },
    panel(say('Araç hakkında bilinenler', 'What you know about the car'), statList([
      [t('programme.aero'), k.aero * 100, percent(k.aero)], [t('programme.setup'), k.setup * 100, percent(k.setup)], [t('programme.race'), k.race * 100, percent(k.race)],
      [say('Parça dayanıklılığı', 'Part reliability'), reliability, decimal(reliability)],
    ])),
    panel(say('Bu sezona etkisi', 'Effect this season'), [facts([
      [say('Geliştirme kazancı', 'Development gain'), change(e.gain, base.gain)], [say('Geliştirme belirsizliği', 'Development uncertainty'), change(e.spread, base.spread)],
      [say('Hafta sonuna gelen ayarın hatası', 'Error of the arrival setup'), change(e.setupSpread, base.setupSpread)], [say('Yarış hazırlığının başlangıcı', 'Starting race preparation'), percent(e.racePrep)],
    ]), h('p', { class: 'muted' }, say('Test yapılmayan bir sezona göre.', 'Compared with a season without testing.'))]));
}

function reports(app: AppContext, s: GameState, test: PreSeason): HTMLElement {
  const index = Math.min(shownDay ?? test.reports.length - 1, test.reports.length - 1);
  const r = test.reports[index]!;
  const name = (id: string): Child => s.people[id]?.name ?? '–';
  return panel(say(`${index + 1}. günün sonuçları`, `Day ${index + 1} results`), [
    test.reports.length > 1 && h('div', { class: 'tabs', role: 'group', 'aria-label': say('Test günü', 'Test day') }, test.reports.map((_, i) =>
      h('button', { type: 'button', class: 'tab', 'aria-pressed': i === index ? 'true' : 'false', 'data-k': `test-day-${i}`, onclick: () => { shownDay = i; app.session.onStateChange(); } }, say(`${i + 1}. gün`, `Day ${i + 1}`)))),
    r.wet && h('p', { class: 'muted' }, say('Pist gün boyu ıslaktı: daha az tur atıldı, aero ve ayar çalışması yarı verimli geçti.', 'The track was wet all day: fewer laps, and aero and setup work were half as useful.')),
    r.runs.length > 0 && h('ul', { class: 'plain' }, r.runs.map((x) => h('li', { class: 'row' }, h('div', null, h('strong', null, name(x.driverId)), h('span', { class: 'cell-note' },
      `${t(`programme.${x.programme}`)}, ${t(`effort.${x.effort}`).toLocaleLowerCase(i18n.getLanguage())}. `, say(`${x.laps} / ${x.planned} tur, parçaların toplam dayanıklılığı ${signedNumber(x.reliability)}.`, `${x.laps} of ${x.planned} laps, total part reliability ${signedNumber(x.reliability)}.`),
      x.fault && ` ${say(`Arıza: ${t(`part.${x.fault}`)}.`, `Breakdown: ${t(`part.${x.fault}`)}.`)}`))))),
    table([['', 'num'], [say('Takım', 'Team')], [t('role.driver')], [say('En iyi tur', 'Best lap'), 'num'], [say('Tur', 'Laps'), 'num']], r.times.filter((x) => s.teams[x.teamId]).map((x, i) =>
      h('tr', { class: x.teamId === s.playerTeamId ? 'is-mine' : '' }, h('td', { class: 'num' }, i + 1), h('td', null, teamName(s, x.teamId)), h('td', null, name(x.driverId)), h('td', { class: 'num' }, x.lap === null ? '–' : lapText(x.lap)), h('td', { class: 'num' }, x.laps)))),
    h('p', { class: 'muted' }, say('Süreler yanıltabilir: yarış denemesi yapan araç dolu depoyla, ayar çalışan neredeyse boş depoyla döner. Rakiplerin yakıtını bilemezsin.', 'Times can mislead: a race simulation runs on a full tank, setup work on a nearly empty one. You cannot see rivals’ fuel.')),
  ]);
}
