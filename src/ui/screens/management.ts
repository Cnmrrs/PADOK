import type { AppContext } from '../../app/context';
import { go } from '../../app/router';
import { monthOf, yearOf } from '../../core/date';
import * as i18n from '../../i18n/i18n';
import { say, t } from '../../i18n/i18n';
import { kitOf, lookOf } from '../../model/design';
import { LEDGER_CATEGORIES, type GameState, type LedgerCategory } from '../../model/game-state';
import { COMPONENTS, CONCEPTS, FACILITIES, FACILITY_MAX, PROJECT_FOCUS, type CarConcept, type ComponentId, type FacilityId, type ProjectFocus } from '../../model/world';
import { averageRating, CONCEPT_EFFECT, rateCar, teamRating } from '../../race/performance';
import { boardConfidence } from '../../simulation/board';
import { SLOT_LIMIT, sponsorPotential, upgradeCost, upgradeDays } from '../../simulation/commerce';
import { catchUp, isAero, isRegulationYear, maxProjects, previewProject, PROJECT_MAX, PROJECT_MIN, testingShare, workforce } from '../../simulation/development';
import { annualForecast, cappedSpend, capRoom, costCap, loanLimit, LOAN_MONTHS, LOAN_RATE, sponsorIncome, newcomerSupport, newcomerUntil } from '../../simulation/finance';
import { monthlyPayroll, playerFinance, playerTeam } from '../../simulation/queries';
import { driverStandings, teamPosition, teamStandings } from '../../simulation/standings';
import { button, facts, link, panel } from '../components';
import { hqSvg } from '../design-art';
import { openDialog } from '../dialog';
import { h, type Child } from '../dom';
import { act, decimal, labelled, lineChart, meter, moneyInput, moraleWord, personLink, readNumber, select, signedNumber, statList, table, tabs, teamName } from '../parts';

/* ---------- Araç ---------- */

const project: { component: ComponentId; focus: ProjectFocus; budget: number } = { component: 'floor', focus: 'balanced', budget: 3_000_000 };

/** Takımın her alandaki sırası: oyuncu rakiplere göre nerede olduğunu görür. */
function ranks(s: GameState): Record<'aero' | 'power' | 'mechanical' | 'overall', number> {
  const mine = teamRating(s, s.playerTeamId);
  const all = Object.keys(s.teams).map((id) => teamRating(s, id));
  const rank = (f: (r: typeof mine) => number) => all.filter((r) => f(r) > f(mine)).length + 1;
  return { aero: rank((r) => r.aero), power: rank((r) => r.power), mechanical: rank((r) => r.mechanical), overall: rank(averageRating) };
}

export function carScreen(app: AppContext, s: GameState): HTMLElement {
  const tm = playerTeam(s);
  const rating = rateCar(tm.car, s.engines[tm.car.engineSupplierId]!);
  const r = ranks(s);
  const total = Object.keys(s.teams).length;
  const place = (n: number, value: number): string => say(`${Math.round(value)}, sahada ${n}. / ${total}`, `${Math.round(value)}, P${n} of ${total}`);
  const running = tm.projects.filter((p) => !p.result);
  const ready = tm.projects.filter((p) => p.result);
  const year = yearOf(s.date);
  const preview = h('div', { class: 'preview-box', 'aria-live': 'polite' });
  const budget = h('input', { type: 'range', min: PROJECT_MIN, max: PROJECT_MAX, step: 250_000, value: project.budget, 'data-k': 'p-budget', oninput: () => { project.budget = Number(budget.value); show(); } });
  const show = (): void => {
    const p = previewProject(s, tm.id, project.component, project.focus, project.budget);
    preview.replaceChildren(facts([
      [say('Bütçe', 'Budget'), i18n.money(project.budget)], [say('Süre', 'Time'), say(`${p.days} gün`, `${p.days} days`)],
      [say('Beklenen performans', 'Expected performance'), `${signedNumber(p.gain)} (±${decimal(p.spread)})`], [say('Dayanıklılık', 'Reliability'), signedNumber(p.reliability)],
    ]));
  };
  show();
  const invest = moneyInput(2_000_000, 100_000);
  invest.setAttribute('aria-labelledby', 'inv');
  const next = { concept: tm.car.nextConcept, engineSupplierId: tm.car.nextEngineSupplierId };
  const effect = (c: CarConcept): string => {
    const e = CONCEPT_EFFECT[c];
    return ([['aero', say('aero', 'aero')], ['power', say('düzlük hızı', 'straight-line speed')], ['mechanical', say('mekanik', 'mechanical')], ['tyreCare', say('lastik', 'tyres')]] as const).filter(([k]) => e[k] !== 0).map(([k, l]) => `${l} ${signedNumber(e[k], Math.abs(e[k]) < 1 ? 2 : 1)}`).join(', ') || say('Artısı ve eksisi yok', 'No trade-off');
  };
  const field = Object.keys(s.teams).map((id) => averageRating(teamRating(s, id)));
  const boost = catchUp(averageRating(rating) - field.reduce((n, x) => n + x, 0) / field.length);
  const works = Object.values(s.engines).find((e) => e.worksTeamId === tm.id);
  return h('div', { class: 'stack' }, h('h1', null, t('nav.car')),
    h('div', { class: 'two' },
      panel(say('Bugünkü araç', 'Current car'), [statList([
        [say('Genel', 'Overall'), averageRating(rating), place(r.overall, averageRating(rating))], [say('Aerodinamik', 'Aerodynamics'), rating.aero, place(r.aero, rating.aero)],
        [say('Motor', 'Power unit'), rating.power, place(r.power, rating.power)], [say('Mekanik', 'Mechanical'), rating.mechanical, place(r.mechanical, rating.mechanical)], [say('Dayanıklılık', 'Reliability'), rating.reliability],
      ]), h('p', { class: 'muted' }, say(`Motor: ${s.engines[tm.car.engineSupplierId]!.name}. Anlayış: ${t(`concept.${tm.car.concept}`)}.`, `Power unit: ${s.engines[tm.car.engineSupplierId]!.name}. Concept: ${t(`concept.${tm.car.concept}`)}.`))]),
      panel(say('Kapasite', 'Capacity'), facts([
        [say('Rüzgâr tüneli hakkı', 'Wind tunnel allowance'), `%${Math.round(testingShare(s, tm.id) * 100)}`], [say('Fabrika verimi', 'Factory output'), `%${Math.round(workforce(s, tm.id) * 100)}`],
        [say('Süren proje', 'Active projects'), `${running.length} / ${maxProjects(tm)}`], ...(Number.isFinite(costCap(s, yearOf(s.date))) ? [[say('Bütçe sınırında geliştirme payı', 'Cap room for development'), i18n.money(capRoom(s, tm.id))] as [string, string]] : []),
      ]))),
    ready.length > 0 && panel(say('Hazır parçalar', 'Finished parts'), h('ul', { class: 'plain' }, ready.map((p) => {
      const now = tm.car.parts[p.component];
      return h('li', { class: 'row' }, h('div', null, h('strong', null, t(`part.${p.component}`)), h('span', { class: 'cell-note' }, say(`Performans ${decimal(now.performance)} → ${decimal(p.result!.performance)}, dayanıklılık ${decimal(now.reliability)} → ${decimal(p.result!.reliability)}`, `Performance ${decimal(now.performance)} → ${decimal(p.result!.performance)}, reliability ${decimal(now.reliability)} → ${decimal(p.result!.reliability)}`))),
        h('div', { class: 'actions' }, button(say('Araca tak', 'Fit to car'), () => act(app, 'car/finishPart', { id: p.id, fit: true }, say('Parça takıldı.', 'Part fitted.')), { tone: 'primary', small: true, key: `fit-${p.id}` }), button(say('Vazgeç', 'Discard'), () => act(app, 'car/finishPart', { id: p.id, fit: false }), { small: true, key: `drop-${p.id}` })));
    }))),
    h('div', { class: 'two' },
      panel(say('Yeni proje', 'New project'), [
        h('div', { class: 'form-grid' }, labelled(say('Parça', 'Part'), select(COMPONENTS.map((c) => [c, t(`part.${c}`)] as [ComponentId, string]), project.component, (v) => { project.component = v; show(); }, 'p-comp')),
          labelled(say('Öncelik', 'Focus'), select(PROJECT_FOCUS.map((c) => [c, t(`focus.${c}`)] as [ProjectFocus, string]), project.focus, (v) => { project.focus = v; show(); }, 'p-focus'))),
        labelled(say('Bütçe', 'Budget'), budget), preview, h('div', { class: 'actions' }, button(say('Projeyi başlat', 'Start project'), () => act(app, 'car/startProject', { ...project }, say('Proje başladı.', 'Project started.')), { tone: 'primary', key: 'p-start' })),
      ]),
      panel(say('Süren projeler', 'Active projects'), running.length ? h('ul', { class: 'plain' }, running.map((p) => h('li', null, h('strong', null, t(`part.${p.component}`)), ` ${i18n.money(p.budget)}, ${t(`focus.${p.focus}`)}`, h('span', { class: 'cell-note' }, say(`Bitiş: ${i18n.date(p.end)}`, `Done: ${i18n.date(p.end)}`))))) : h('p', { class: 'muted' }, say('Süren proje yok.', 'No active projects.')))),
    panel(say('Parçalar', 'Parts'), table([[say('Parça', 'Part')], [say('Tür', 'Type')], [say('Performans', 'Performance')], [say('Dayanıklılık', 'Reliability')], [say('Sürüm', 'Version'), 'num']],
      COMPONENTS.map((c) => { const p = tm.car.parts[c]; return h('tr', null, h('td', null, t(`part.${c}`)), h('td', null, isAero(c) ? say('Aerodinamik', 'Aero') : say('Mekanik', 'Mechanical')), h('td', null, meter(p.performance, decimal(p.performance))), h('td', null, meter(p.reliability, decimal(p.reliability))), h('td', { class: 'num' }, p.version)); }))),
    panel(say(`${year + 1} aracı`, `${year + 1} car`), [
      isRegulationYear(year + 1) && h('p', { class: 'notice' }, say(`${year + 1} yılında kurallar değişiyor. Bugünkü parçaların avantajı büyük ölçüde sıfırlanır, gelecek yıla yapılan yatırım daha değerlidir. Bu tarih oyunun varsayımıdır.`, `Regulations change in ${year + 1}. Most of today’s advantage resets, so next year’s investment matters more. The date is a game assumption.`)),
      h('p', null, say('Bugüne kadar ayrılan: ', 'Invested so far: '), h('strong', null, i18n.money(tm.car.nextYearInvestment))),
      boost > 1.05 && h('p', { class: 'muted' }, say(`Araç sahanın gerisinde olduğu için rakiplerin çözümlerinden öğrenilecek çok şey var: bugünkü farkla gelecek yıla ayrılan para ${decimal(boost)} kat etkili.`, `The car is behind the field, so there is more to learn from rival designs: at today’s gap, money put into next year works ${decimal(boost)} times as well.`)),
      h('form', { class: 'field-row', novalidate: true, onsubmit: (e: Event) => { e.preventDefault(); act(app, 'car/invest', { amount: readNumber(invest) }, say('Kaynak ayrıldı.', 'Resources allocated.')); } }, h('span', { class: 'sr', id: 'inv' }, say('Tutar', 'Amount')), invest, h('button', { type: 'submit', class: 'btn', 'data-k': 'invest' }, say('Kaynak ayır', 'Invest'))),
      h('div', { class: 'form-grid' },
        labelled(say('Araç anlayışı', 'Concept'), select(CONCEPTS.map((c) => [c, t(`concept.${c}`)] as [CarConcept, string]), next.concept, (v) => { act(app, 'car/next', { ...next, concept: v }, say('Seçim kaydedildi.', 'Choice saved.')); }, 'n-concept'), effect(next.concept)),
        labelled(say('Motor', 'Power unit'), select((works ? [works] : Object.values(s.engines)).map((e) => [e.id, `${e.name} (${Math.round(e.power)} / ${Math.round(e.reliability)}, ${i18n.money(e.annualCost)})`] as [string, string]), next.engineSupplierId, (v) => { act(app, 'car/next', { ...next, engineSupplierId: v }, say('Seçim kaydedildi.', 'Choice saved.')); }, 'n-engine'), works ? say('Kendi motorunu üretiyorsun.', 'You build your own power unit.') : say('Güç / dayanıklılık, yıllık bedel', 'Power / reliability, annual cost'))),
    ]));
}

/* ---------- Tesisler ---------- */

const FACILITY_EFFECT: Record<FacilityId, [string, string]> = {
  factory: ['Mekanik parçaların kazancı, proje süresi ve aynı anda yürüyen proje sayısı', 'Mechanical gains, project time and number of parallel projects'], windTunnel: ['Aerodinamik projelerin kazancı', 'Aero project gains'], cfd: ['Aerodinamik projelerin kazancı', 'Aero project gains'],
  simulator: ['Antrenmanda ayar bulma, projelerin tutarlılığı ve pilot gelişimi', 'Finding the setup, project accuracy and driver growth'], pitCentre: ['Pit stop süresi ve hataları', 'Pit stop time and errors'], fitnessCentre: ['Pilotların kondisyonu ve hastalık riski', 'Driver fitness and illness risk'],
  marketing: ['Sponsor değeri ve ürün satışı', 'Sponsor value and merchandise'], academy: ['Akademiden gelen gençlerin seviyesi', 'Quality of academy intake'],
};
export function facilitiesScreen(app: AppContext, s: GameState): HTMLElement {
  const tm = playerTeam(s);
  const avg = (f: FacilityId) => Object.values(s.teams).reduce((n, x) => n + x.facilities[f].level, 0) / Object.keys(s.teams).length;
  return h('div', { class: 'stack' }, h('h1', null, t('nav.facilities')), hqSvg(kitOf(tm).hq, lookOf(tm), say(`${tm.name} merkezi`, `${tm.name} headquarters`)), h('p', null, say('Kasa: ', 'Cash: '), h('strong', null, i18n.money(playerFinance(s).cash))),
    table([[say('Tesis ve etkisi', 'Facility and effect')], [say('Seviye', 'Level')], [say('Saha ortalaması', 'Field average'), 'num'], [say('Yükseltme', 'Upgrade')], ['']], FACILITIES.map((f) => {
      const x = tm.facilities[f];
      return h('tr', null, h('td', null, h('strong', null, t(`facility.${f}`)), h('span', { class: 'cell-note' }, say(...FACILITY_EFFECT[f]))), h('td', null, meter(x.level, `${x.level} / ${FACILITY_MAX}`, FACILITY_MAX)), h('td', { class: 'num' }, decimal(avg(f))),
        h('td', { class: 'nowrap' }, x.upgradeDone ? say(`Sürüyor, ${i18n.date(x.upgradeDone)}`, `In progress, ${i18n.date(x.upgradeDone)}`) : x.level >= FACILITY_MAX ? say('En üst seviyede', 'At maximum') : say(`${i18n.money(upgradeCost(x.level))}, ${upgradeDays(x.level)} gün`, `${i18n.money(upgradeCost(x.level))}, ${upgradeDays(x.level)} days`)),
        h('td', null, !x.upgradeDone && x.level < FACILITY_MAX && button(say('Yükselt', 'Upgrade'), () => act(app, 'facility/upgrade', { facility: f }, say('İnşaat başladı.', 'Construction started.')), { small: true, key: `up-${f}` })));
    })),
    h('p', { class: 'muted' }, say('Tesis yatırımı oyunda bütçe sınırına girmez ama her seviye yıllık bakım giderini artırır.', 'Facility investment is outside the cost cap in this game, but every level raises annual maintenance.')));
}

/* ---------- Sponsorlar ---------- */

export function sponsorsScreen(app: AppContext, s: GameState): HTMLElement {
  const tm = playerTeam(s);
  const answer = (id: string, a: 'accept' | 'push' | 'reject') => () => act(app, 'sponsor/answer', { id, answer: a });
  return h('div', { class: 'stack' }, h('h1', null, t('nav.sponsors')),
    panel(say('Özet', 'Summary'), facts([[say('Yıllık sponsor geliri', 'Annual sponsor income'), i18n.money(sponsorIncome(s, tm.id))], [say('Takımın pazar potansiyeli', 'Market potential'), i18n.money(sponsorPotential(s, tm.id))],
      ...(['title', 'major', 'minor'] as const).map((k) => [t(`slot.${k}`), `${tm.sponsors.filter((x) => x.slot === k).length} / ${SLOT_LIMIT[k]}`] as [string, Child])])),
    tm.sponsorOffers.length > 0 && panel(say('Masadaki teklifler', 'Offers on the table'), h('ul', { class: 'plain' }, tm.sponsorOffers.map((o) => h('li', { class: 'row' },
      h('div', null, h('strong', null, o.name), ` ${t(`slot.${o.slot}`)}`, h('span', { class: 'cell-note' }, say(`Yılda ${i18n.money(o.annual)}, imzada ${i18n.money(o.signingBonus)}, bitiş ${i18n.date(o.end)}. Beklenti: en az ${o.targetPosition}. sıra. Son gün ${i18n.date(o.expires)}.`, `${i18n.money(o.annual)} a year, ${i18n.money(o.signingBonus)} on signing, ends ${i18n.date(o.end)}. Expects P${o.targetPosition} or better. Expires ${i18n.date(o.expires)}.`))),
      h('div', { class: 'actions' }, button(say('Kabul et', 'Accept'), answer(o.id, 'accept'), { tone: 'primary', small: true, key: `sa-${o.id}` }), button(say('Daha fazla iste', 'Ask for more'), answer(o.id, 'push'), { small: true, key: `sp-${o.id}` }), button(say('Reddet', 'Decline'), answer(o.id, 'reject'), { small: true, key: `sr-${o.id}` })))))),
    tm.sponsors.length === 0 ? h('p', { class: 'muted' }, say('Sponsorun yok. Boş yerler için teklifler zamanla gelir.', 'No sponsors. Offers for open slots arrive over time.')) :
      table([[say('Sponsor', 'Sponsor')], [say('Tür', 'Type')], [say('Yıllık', 'Annual'), 'num'], [say('Beklenti', 'Target')], [say('Memnuniyet', 'Satisfaction')], [say('Bitiş', 'Ends')]], tm.sponsors.map((x) => h('tr', null, h('td', null, h('strong', null, x.name)), h('td', null, t(`slot.${x.slot}`)), h('td', { class: 'num' }, i18n.money(x.annual)), h('td', null, say(`${x.targetPosition}. sıra`, `P${x.targetPosition}`)), h('td', null, meter(x.satisfaction, moraleWord(x.satisfaction))), h('td', { class: 'nowrap' }, i18n.date(x.end))))),
    h('p', { class: 'muted' }, say('Sponsor adları kurgudur.', 'Sponsor names are fictional.')));
}

/* ---------- Kurul ---------- */

export function boardScreen(app: AppContext, s: GameState): HTMLElement {
  const b = s.board;
  if (!b) return h('div', { class: 'stack' }, h('h1', null, t('nav.board')), h('p', null, say('Bu kariyerde yönetim kurulu yok.', 'This career has no board.')));
  const conf = boardConfidence(s);
  const now = teamPosition(s, s.playerTeamId, yearOf(s.date));
  const ask = (topic: 'funds' | 'target' | 'support', label: string) => button(label, () => { if (act(app, 'board/meeting', { topic }, say('Toplantı yapıldı, yanıt gelen kutunda.', 'Meeting held; the answer is in your inbox.'))) go('career/inbox'); }, { key: `b-${topic}` });
  return h('div', { class: 'stack' }, h('h1', null, t('nav.board')),
    s.mode === 'principal' ? h('p', { class: conf < 35 ? 'notice' : 'muted' }, say('Kurulun güveni çok düşerse görevden alınırsın.', 'If confidence falls too low, you are dismissed.')) : h('p', { class: 'muted' }, say('Takım senin, kurul danışma organıdır ve seni görevden alamaz.', 'You own the team; the board advises and cannot dismiss you.')),
    h('div', { class: 'two' },
      panel(say('Beklenti', 'Expectations'), facts([[say('Güven', 'Confidence'), meter(conf, `%${conf}`)], [say('Sezon hedefi', 'Season target'), say(`En az ${b.targetPosition}. sıra`, `P${b.targetPosition} or better`)], [say('Şu anki sıra', 'Current position'), (s.results[yearOf(s.date)] ?? []).length ? `${now}.` : say('Sezon başlamadı', 'Season not started')], [say('İstenen en az kasa', 'Minimum cash'), i18n.money(b.minimumCash)], [say('Uyarı', 'Warnings'), b.warnings]])),
      panel(say('Üyeler', 'Members'), h('ul', { class: 'plain' }, b.members.map((m) => h('li', null, h('strong', null, m.name), h('span', { class: 'cell-note' }, say(`Önceliği: ${t(`priority.${m.priority}`)}`, `Priority: ${t(`priority.${m.priority}`)}`)), meter(m.confidence, `%${Math.round(m.confidence)}`)))))),
    panel(say('Toplantı iste', 'Request a meeting'), [h('div', { class: 'actions' }, ask('funds', say('Ek kaynak iste', 'Ask for funds')), ask('target', say('Hedefi düşürmesini iste', 'Ask for a lower target')), ask('support', say('Destek iste', 'Ask for support'))), h('p', { class: 'muted' }, say('Her istek güvene ve sonuçlara göre değerlendirilir. Sık istemek güveni azaltır.', 'Requests are judged on confidence and results. Asking too often costs confidence.'))]));
}

/* ---------- Finans ---------- */

const LEDGER_LIMIT = 100;
let ledgerFilter: LedgerCategory | 'all' = 'all';

export function financeScreen(app: AppContext, s: GameState): HTMLElement {
  const f = playerFinance(s);
  const id = s.playerTeamId;
  const year = yearOf(s.date);
  const forecast = annualForecast(s, id);
  const entries = f.ledger.filter((e) => ledgerFilter === 'all' || e.category === ledgerFilter);
  const shown = entries.slice(-LEDGER_LIMIT).reverse();
  const present = LEDGER_CATEGORIES.filter((c) => f.ledger.some((e) => e.category === c));
  const spent = cappedSpend(s, id, year);
  const cap = costCap(s, year);
  const loan = moneyInput(10_000_000, 1_000_000, 1_000_000);
  const factory = moneyInput(f.monthlyFixedCost, 0, 100_000);
  const totals = f.totals[year] ?? {};
  const list = (rows: [LedgerCategory, number][]) => facts(rows.filter(([, v]) => v !== 0).map(([k, v]) => [t(`ledger.${k}`), i18n.money(v)]));
  const balances: { label: string; value: number }[] = [];
  for (const e of f.ledger) {
    const label = i18n.date(e.date);
    if (balances.at(-1)?.label === label) balances.at(-1)!.value = e.balanceAfter;
    else balances.push({ label, value: e.balanceAfter });
  }
  return h('div', { class: 'stack' }, h('h1', null, t('finance.title')),
    f.cash < 0 && h('p', { class: 'notice' }, say('Kasa ekside. Uzun süre böyle kalırsa takım batar ya da görevden alınırsın.', 'Cash is negative. If this lasts, the team goes under or you are dismissed.')),
    h('div', { class: 'two' },
      panel(say('Durum', 'Position'), facts([[t('finance.cash'), i18n.moneyFull(f.cash)], [say('Yıllık beklenen fark', 'Expected annual balance'), i18n.money(forecast.net)], [t('finance.payroll'), i18n.moneyFull(monthlyPayroll(s, id))], [say('Kalan kredi', 'Outstanding loans'), i18n.money(f.loans.reduce((n, l) => n + l.remaining, 0))]])),
      panel(say(`${year} bütçe sınırı`, `${year} cost cap`), !Number.isFinite(cap) ? [facts([[say('Bu yılki harcama', 'Spending this year'), i18n.money(spent)]]), h('p', { class: 'muted' }, say('Bu sezonda bütçe sınırı yok. İlk sınır 2021’de geldi; harcamanı yalnızca kasan belirler.', 'There is no cost cap this season. The first cap came in 2021; only your cash limits spending.'))] : [meter(spent, `${i18n.money(spent)} / ${i18n.money(cap)}`, cap), facts([[say('Zorunlu giderlerden sonra kalan', 'Left after committed costs'), i18n.money(capRoom(s, id))]]), h('p', { class: 'muted' }, say('Pilot maaşları, en yüksek üç personel maaşı ve tanıtım sınıra girmez. Aşım denetimde ceza getirir.', 'Driver salaries, the top three staff salaries and marketing are excluded. Overspending is penalised in the audit.'))])),
    panel(say('Kasa', 'Cash'), lineChart(say('Kasa bakiyesi', 'Cash balance'), balances, i18n.money)),
    h('div', { class: 'two' }, panel(say('Yıllık gelir tahmini', 'Annual income forecast'), list(forecast.income), newcomerSupport(s, id) > 0 && h('p', { class: 'muted' }, say(`Yeni takım desteği yıllar geçtikçe azalır ve ${newcomerUntil(s)} sonunda biter.`, `New team support shrinks over the years and ends after ${newcomerUntil(s)}.`))), panel(say('Yıllık gider tahmini', 'Annual cost forecast'), list(forecast.costs))),
    panel(say(`${year} gerçekleşen`, `${year} actual`), Object.keys(totals).length ? list((Object.entries(totals) as [LedgerCategory, number][]).sort((a, b) => b[1] - a[1])) : h('p', { class: 'muted' }, say('Henüz hareket yok.', 'No entries yet.'))),
    h('div', { class: 'two' },
      panel(say('Kredi', 'Loan'), h('form', { class: 'stack', novalidate: true, onsubmit: (e: Event) => { e.preventDefault(); act(app, 'finance/loan', { amount: readNumber(loan) }, say('Kredi kasaya geçti.', 'Loan received.')); } },
        labelled(say('Tutar (dolar)', 'Amount (USD)'), loan, say(`Üst sınır ${i18n.money(loanLimit(s, id))}. Yıllık faiz %${LOAN_RATE * 100}, ${LOAN_MONTHS} ay.`, `Limit ${i18n.money(loanLimit(s, id))}. ${LOAN_RATE * 100}% a year over ${LOAN_MONTHS} months.`)), h('div', { class: 'actions' }, h('button', { type: 'submit', class: 'btn', 'data-k': 'loan' }, say('Kredi al', 'Take loan'))))),
      panel(say('Fabrika bütçesi', 'Factory budget'), h('form', { class: 'stack', novalidate: true, onsubmit: (e: Event) => { e.preventDefault(); act(app, 'finance/setFactory', { monthly: readNumber(factory) }, say('Fabrika bütçesi değişti.', 'Factory budget changed.')); } },
        labelled(say('Aylık tutar (dolar)', 'Monthly amount (USD)'), factory, say(`Bugünkü verim %${Math.round(workforce(s, id) * 100)}. Bütçe düşerse projeler daha az kazandırır.`, `Current output ${Math.round(workforce(s, id) * 100)}%. A lower budget means weaker projects.`)), h('div', { class: 'actions' }, h('button', { type: 'submit', class: 'btn', 'data-k': 'factory' }, t('common.apply')))))),
    h('div', { class: 'page-head' }, h('h2', null, t('finance.ledger')), select([['all', t('finance.all')], ...present.map((c) => [c, t(`ledger.${c}`)] as [LedgerCategory, string])], ledgerFilter, (v) => { ledgerFilter = v; app.session.onStateChange(); }, 'ledger-filter')),
    table([[t('finance.col.date')], [t('finance.col.item')], [t('finance.col.amount'), 'num'], [t('finance.col.balance'), 'num']], shown.map((e) => h('tr', null, h('td', { class: 'nowrap' }, i18n.date(e.date)), h('td', null, t(`ledger.${e.category}`)), h('td', { class: `num ${e.amount < 0 ? 'is-out' : 'is-in'}` }, `${e.amount > 0 ? '+' : ''}${i18n.moneyFull(e.amount)}`), h('td', { class: 'num' }, i18n.moneyFull(e.balanceAfter))))),
    entries.length > LEDGER_LIMIT && h('p', { class: 'muted' }, t('finance.showing', { n: LEDGER_LIMIT, total: entries.length })));
}

/* ---------- Puan durumu ---------- */

let standingsTab: 'drivers' | 'teams' | 'races' | 'history' = 'drivers';
let standingsYear = 0;
export function standingsScreen(app: AppContext, s: GameState): HTMLElement {
  const years = Object.keys(s.results).filter((y) => s.results[y]!.length).map(Number).sort((a, b) => b - a);
  const current = yearOf(s.date);
  if (!years.includes(current)) years.unshift(current);
  if (!years.includes(standingsYear)) standingsYear = monthOf(s.date) === 1 && years[1] ? years[1] : current;
  const y = standingsYear;
  const races = s.results[y] ?? [];
  const body = (): Child => {
    if (standingsTab === 'drivers') return table([['', 'num'], [t('role.driver')], [say('Takım', 'Team')], [say('Galibiyet', 'Wins'), 'num'], [say('Podyum', 'Podiums'), 'num'], [say('Puan', 'Points'), 'num']], driverStandings(s, y).map((r) => h('tr', { class: r.teamId === s.playerTeamId ? 'is-mine' : '' }, h('td', { class: 'num' }, r.position), h('td', null, personLink(s.people[r.id]!)), h('td', null, teamName(s, r.teamId)), h('td', { class: 'num' }, r.wins), h('td', { class: 'num' }, r.podiums), h('td', { class: 'num' }, h('strong', null, r.points)))));
    if (standingsTab === 'teams') return table([['', 'num'], [say('Takım', 'Team')], [say('Galibiyet', 'Wins'), 'num'], [say('Podyum', 'Podiums'), 'num'], [say('Puan', 'Points'), 'num']], teamStandings(s, y).map((r) => h('tr', { class: r.id === s.playerTeamId ? 'is-mine' : '' }, h('td', { class: 'num' }, r.position), h('td', null, teamName(s, r.id)), h('td', { class: 'num' }, r.wins), h('td', { class: 'num' }, r.podiums), h('td', { class: 'num' }, h('strong', null, r.points)))));
    if (standingsTab === 'races') return races.length === 0 ? h('p', { class: 'muted' }, say('Bu sezon henüz yarış yapılmadı.', 'No races yet this season.')) : table([['', 'num'], [say('Yarış', 'Race')], [say('Kazanan', 'Winner')], [say('Sıralama birincisi', 'Pole')], [say('Senin pilotların', 'Your drivers')]], races.toReversed().map((r) => h('tr', null, h('td', { class: 'num' }, r.round), h('td', null, i18n.loc(r.name), r.wet && h('span', { class: 'tag' }, say('Yağmurlu', 'Wet'))), h('td', null, personLink(s.people[r.rows[0]!.driverId]!)), h('td', null, s.people[r.qualifying.find((q) => q.position === 1)?.driverId ?? '']?.name ?? '–'), h('td', null, r.rows.filter((x) => x.teamId === s.playerTeamId).map((x) => `${s.people[x.driverId]!.name.split(' ').at(-1)} ${x.status === 'finished' ? `${x.position}.` : t(`status.${x.status}`)}`).join(', ')))));
    return s.awards.length === 0 ? h('p', { class: 'muted' }, say('Tamamlanan sezon yok.', 'No completed seasons.')) : table([[say('Yıl', 'Year')], [say('Pilotlar şampiyonu', 'Drivers’ champion')], [say('Takımlar şampiyonu', 'Constructors’ champion')], [say('Sen', 'You')]], s.awards.toReversed().map((a) => h('tr', null, h('td', null, a.year), h('td', null, `${a.driverName} (${a.driverTeam})`), h('td', null, a.teamName), h('td', null, `${a.playerTeamName}, ${a.playerPosition}.`))));
  };
  return h('div', { class: 'stack' }, h('div', { class: 'page-head' }, h('h1', null, t('nav.standings')), years.length > 1 && select(years.map((v) => [String(v), String(v)] as [string, string]), String(y), (v) => { standingsYear = Number(v); app.session.onStateChange(); }, 'st-year')),
    tabs(app, t('nav.standings'), [['drivers', t('nav.drivers')], ['teams', t('nav.rivals')], ['races', say('Yarışlar', 'Races')], ['history', say('Şampiyonlar', 'Champions')]], standingsTab, (v) => { standingsTab = v; }), body());
}

/* ---------- Kovulma ve iflas ---------- */

export function jobOffersScreen(app: AppContext, s: GameState): HTMLElement {
  const why = s.inbox.findLast((i) => i.body.key.startsWith('msg.dismissed'));
  return h('div', { class: 'stack narrow' }, h('h1', null, say('Görevine son verildi', 'You have been dismissed')), why && h('p', null, i18n.tm(why.body)), h('p', null, say('Seni isteyen takımlar var. Kariyerin seçtiğin takımda sürer.', 'Some teams want you. Your career continues with the team you choose.')),
    h('ul', { class: 'plain' }, s.jobOffers!.map((o) => h('li', { class: 'row panel' }, h('div', null, teamName(s, o.teamId), h('span', { class: 'cell-note' }, say(`Yıllık maaş ${i18n.money(o.salary)}. Kasa ${i18n.money(s.finances[o.teamId]!.cash)}.`, `Salary ${i18n.money(o.salary)}. Cash ${i18n.money(s.finances[o.teamId]!.cash)}.`))), button(say('Kabul et', 'Accept'), () => { if (act(app, 'career/takeJob', { teamId: o.teamId })) go('career/hq'); }, { tone: 'primary', key: `job-${o.teamId}` })))));
}
export function overScreen(_app: AppContext, s: GameState): HTMLElement {
  return h('div', { class: 'stack narrow' }, h('h1', null, say('Takım iflas etti', 'The team went bankrupt')), h('p', null, say(`${playerTeam(s).name} ${i18n.date(s.date)} tarihinde faaliyetini durdurdu. Kasada ${i18n.money(playerFinance(s).cash)} vardı.`, `${playerTeam(s).name} ceased operations on ${i18n.date(s.date)} with ${i18n.money(playerFinance(s).cash)} in the bank.`)), h('p', null, say('Daha eski bir kaydı açabilir ya da yeni bir kariyere başlayabilirsin.', 'You can open an older save or start a new career.')), h('div', { class: 'actions' }, link('career/saves', t('nav.saves'), 'btn btn-primary'), link('career/standings', t('nav.standings'), 'btn')));
}

export const confirmAction = async (title: string, body: string, label: string): Promise<boolean> =>
  (await openDialog({ title, body: h('p', null, body), actions: [{ id: 'ok', label, tone: 'primary' }] })) === 'ok';

export function resetManagementViews(): void {
  ledgerFilter = 'all';
  standingsTab = 'drivers';
  standingsYear = 0;
}
