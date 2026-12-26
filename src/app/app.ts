import { SaveError, toSaveError } from '../database/errors';
import { SaveRepository, type SaveMeta } from '../database/save-repository';
import * as i18n from '../i18n/i18n';
import { say, t } from '../i18n/i18n';
import type { MsgKey } from '../i18n/keys';
import type { GameState } from '../model/game-state';
import { currentSeason, playerFinance, playerTeam, unreadCount } from '../simulation/queries';
import { readable, textOn } from '../ui/color';
import { button, link, liveryStripe, seasonStrip } from '../ui/components';
import { openDialog, toast } from '../ui/dialog';
import { h } from '../ui/dom';
import { aboutScreen } from '../ui/screens/about';
import { calendarScreen, hqScreen, inboxScreen, resetCareerViews, rulesScreen, sandboxScreen, teamScreen } from '../ui/screens/career';
import { designScreen } from '../ui/screens/design';
import { boardScreen, carScreen, facilitiesScreen, financeScreen, jobOffersScreen, overScreen, resetManagementViews, sponsorsScreen, standingsScreen } from '../ui/screens/management';
import { menuScreen } from '../ui/screens/menu';
import { newCareerScreen } from '../ui/screens/new-career';
import { driversScreen, marketScreen, personScreen, resetPeopleViews, rivalsScreen, staffScreen, talkScreen } from '../ui/screens/people';
import { pressScreen } from '../ui/screens/press';
import { raceStarted } from '../ui/race/live';
import { raceScreen, resetRace, saveRace } from '../ui/screens/race';
import { scenariosScreen } from '../ui/screens/scenarios';
import { savesScreen } from '../ui/screens/saves';
import { settingsScreen } from '../ui/screens/settings';
import { resetWeekendViews, weekendScreen } from '../ui/screens/weekend';
import { resetTestingViews, testingScreen } from '../ui/screens/testing';
import { BRAND } from './brand';
import type { AppContext } from './context';
import { setupOffline } from './offline';
import { currentRoute, go, hrefOf, isCareerRoute, routeParam, type Route } from './router';
import { Session, type SaveStatus } from './session';
import { loadSettings, storeSettings, type Settings } from './settings';

type CareerScreen = (app: AppContext, s: GameState) => HTMLElement | Promise<HTMLElement>;

const CAREER_SCREENS: Partial<Record<Route, { nav: MsgKey; screen: CareerScreen }>> = {
  'career/hq': { nav: 'nav.hq', screen: hqScreen },
  'career/inbox': { nav: 'nav.inbox', screen: inboxScreen },
  'career/testing': { nav: 'nav.testing', screen: testingScreen },
  'career/weekend': { nav: 'nav.weekend', screen: weekendScreen },
  'career/race': { nav: 'nav.race', screen: raceScreen },
  'career/press': { nav: 'nav.press', screen: pressScreen },
  'career/standings': { nav: 'nav.standings', screen: standingsScreen },
  'career/calendar': { nav: 'nav.calendar', screen: calendarScreen },
  'career/drivers': { nav: 'nav.drivers', screen: driversScreen },
  'career/staff': { nav: 'nav.staff', screen: staffScreen },
  'career/market': { nav: 'nav.market', screen: marketScreen },
  'career/person': { nav: 'nav.person', screen: personScreen },
  'career/talk': { nav: 'nav.talk', screen: talkScreen },
  'career/rivals': { nav: 'nav.rivals', screen: rivalsScreen },
  'career/car': { nav: 'nav.car', screen: carScreen },
  'career/facilities': { nav: 'nav.facilities', screen: facilitiesScreen },
  'career/finance': { nav: 'nav.finance', screen: financeScreen },
  'career/sponsors': { nav: 'nav.sponsors', screen: sponsorsScreen },
  'career/board': { nav: 'nav.board', screen: boardScreen },
  'career/team': { nav: 'nav.team', screen: teamScreen },
  'career/design': { nav: 'nav.design', screen: designScreen },
  'career/rules': { nav: 'nav.rules', screen: rulesScreen },
  'career/sandbox': { nav: 'nav.sandbox', screen: sandboxScreen },
  'career/saves': { nav: 'nav.saves', screen: savesScreen },
  'career/settings': { nav: 'nav.settings', screen: settingsScreen },
};

/** Yan menünün bölümleri. Kişi ve görüşme sayfaları listelerden açılır. */
const NAV: { title: () => string; routes: Route[] }[] = [
  { title: () => say('Genel', 'Overview'), routes: ['career/hq', 'career/inbox', 'career/board'] },
  { title: () => say('Yarış', 'Racing'), routes: ['career/testing', 'career/weekend', 'career/race', 'career/standings', 'career/calendar', 'career/rivals'] },
  { title: () => say('Kadro', 'People'), routes: ['career/drivers', 'career/staff', 'career/market'] },
  { title: () => say('Takım', 'Team'), routes: ['career/car', 'career/facilities', 'career/finance', 'career/sponsors', 'career/team', 'career/design'] },
  { title: () => say('Oyun', 'Game'), routes: ['career/rules', 'career/sandbox', 'career/saves', 'career/settings'] },
];
/** Kovulunca ya da iflasta yalnızca bunlar açık kalır. */
const ALWAYS: readonly Route[] = ['career/saves', 'career/settings', 'career/standings', 'career/inbox'];

function resetViews(): void {
  resetCareerViews();
  resetPeopleViews();
  resetManagementViews();
  resetWeekendViews();
  resetRace();
  resetTestingViews();
}

/** Vurgu rengi her zeminde okunsun diye en zor zemine göre ayarlanır (main.css: --raised ve --bg). */
const SURFACE = { dark: '#1d272c', light: '#e7ecee' } as const;
const BRAND_COLOR = '#17a398';

const STATUS_TEXT: Record<SaveStatus, MsgKey> = {
  saved: 'shell.saved',
  unsaved: 'shell.unsaved',
  saving: 'shell.saving',
  failed: 'shell.saveFailed',
};

export class App implements AppContext {
  readonly repo = new SaveRepository();
  readonly session: Session;
  readonly #root: HTMLElement;
  readonly #systemDark = matchMedia('(prefers-color-scheme: dark)');
  #settings: Settings = loadSettings();
  #renderId = 0;
  #shownRoute: string | null = null;
  #statusEl: HTMLElement | null = null;

  constructor(root: HTMLElement) {
    this.#root = root;
    this.session = new Session(this.repo, () => this.#settings.autosave);
    this.session.onStateChange = () => void this.#render();
    this.session.beforeSave = () => saveRace(this);
    this.session.onStatusChange = (status) => this.#showStatus(status);
    this.session.onAutosaveError = (error) => this.showError(error);
  }

  get settings(): Readonly<Settings> {
    return this.#settings;
  }

  async start(): Promise<void> {
    i18n.setLanguage(this.#settings.language);
    window.addEventListener('hashchange', () => void this.#render());
    this.#systemDark.addEventListener('change', () => this.#applyTheme());
    window.addEventListener('beforeunload', (e) => {
      if (this.session.dirty) e.preventDefault();
    });
    window.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (this.session.state && !document.querySelector('dialog[open]')) void this.#quickSave();
      }
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') saveRace(this);
    });
    await this.#restoreAfterReload();
    await this.#render();
    void navigator.storage?.persist?.().catch(() => false);
    void setupOffline(() => this.confirmLeave()).catch((error: unknown) => console.warn('Çevrimdışı kurulum:', error));
  }

  updateSettings(patch: Partial<Settings>): void {
    this.#settings = { ...this.#settings, ...patch };
    storeSettings(this.#settings);
    i18n.setLanguage(this.#settings.language);
    void this.#render();
  }

  showError(error: unknown): void {
    const e = toSaveError(error);
    console.error(error);
    toast(t(`save.${e.code}`), { tone: 'error' });
  }

  async openSave(meta: SaveMeta): Promise<boolean> {
    try {
      const { state, recovered } = await this.repo.load(meta.id);
      this.#enter(state);
      if (recovered) toast(t('saves.recovered'));
      return true;
    } catch (error) {
      const alternative =
        error instanceof SaveError && error.code === 'corrupt' ? await this.repo.findAlternative(meta.id).catch(() => null) : null;
      if (!alternative) {
        this.showError(error);
        return false;
      }
      const answer = await openDialog({
        title: t('saves.altTitle'),
        body: h('p', null, t('saves.altBody', { date: { date: alternative.summary.date } })),
        actions: [{ id: 'open', label: t('saves.altOpen'), tone: 'primary' }],
      });
      return answer === 'open' ? this.openSave(alternative) : false;
    }
  }

  async confirmLeave(): Promise<boolean> {
    saveRace(this);
    if (!this.session.dirty) return true;
    const answer = await openDialog({
      title: t('exit.title'),
      body: h('p', null, t('exit.body')),
      actions: [
        { id: 'save', label: t('exit.save'), tone: 'primary' },
        { id: 'discard', label: t('exit.discard') },
      ],
    });
    if (answer === null) return false;
    if (answer === 'save') {
      try {
        await this.session.saveQuick();
      } catch (error) {
        this.showError(error);
        return false;
      }
    }
    this.session.close();
    return true;
  }

  #enter(state: GameState): void {
    resetViews();
    this.session.resume(state);
  }

  /** Kariyer içindeyken sayfa yenilenirse en son kayıttan devam eder. */
  async #restoreAfterReload(): Promise<void> {
    const route = currentRoute();
    if (!route || !isCareerRoute(route)) return;
    try {
      const latest = (await this.repo.list())[0];
      if (latest) await this.openSave(latest);
    } catch (error) {
      this.showError(error);
    }
  }

  async #quickSave(): Promise<void> {
    try {
      await this.session.saveQuick();
      toast(t('saves.quickDone'));
    } catch (error) {
      this.showError(error);
    }
  }

  async #exit(): Promise<void> {
    if (!(await this.confirmLeave())) return;
    this.session.close();
    resetViews();
    go('menu');
  }

  #applyTheme(): void {
    const { theme, language } = this.#settings;
    const mode = theme === 'system' ? (this.#systemDark.matches ? 'dark' : 'light') : theme;
    const el = document.documentElement;
    el.lang = language;
    el.dataset.theme = mode;
    const route = currentRoute();
    const state = this.session.state;
    const color = state && route && isCareerRoute(route) ? playerTeam(state).primaryColor : BRAND_COLOR;
    el.style.setProperty('--fill', color);
    el.style.setProperty('--on-fill', textOn(color));
    el.style.setProperty('--accent', readable(color, SURFACE[mode]));
  }

  async #render(): Promise<void> {
    const id = ++this.#renderId;
    const route = currentRoute();
    if (route === null) {
      go('menu');
      return;
    }
    const state = this.session.state as GameState | null;
    if (isCareerRoute(route) && (!state || (route === 'career/sandbox' && state.mode !== 'sandbox'))) {
      go(state ? 'career/hq' : 'menu');
      return;
    }
    this.#applyTheme();

    let view: HTMLElement;
    try {
      const pending = this.#build(route, state);
      // Eşzamanlı ekranlar aynı anda çizilsin; beklemek titremeye yol açar.
      view = pending instanceof Promise ? await pending : pending;
    } catch (error) {
      console.error(error);
      view = h('main', { id: 'main', class: 'page' }, h('p', { class: 'notice' }, t('app.crash')), link('menu', t('common.menu')));
    }
    if (id !== this.#renderId) return;

    // Başka bir kişinin sayfası da yeni sayfadır.
    const shown = `${route}/${routeParam()}`;
    const changedRoute = this.#shownRoute !== shown;
    const focusKey = (document.activeElement as HTMLElement | null)?.dataset.k;
    const scroll = window.scrollY;
    const navScroll = document.querySelector('.side')?.scrollLeft ?? 0;
    const navTop = document.querySelector('.side')?.scrollTop ?? 0;
    this.#root.replaceChildren(view);
    this.#statusEl = this.#root.querySelector('[data-save-status]');
    this.#showStatus(this.session.status);
    document.title = BRAND.name;
    const side = document.querySelector<HTMLElement>('.side');
    side?.scrollTo({ left: navScroll, top: navTop });
    // Yatay menüde açık sayfanın sekmesi görünür kalsın.
    const tab = side?.querySelector<HTMLElement>('[aria-current]');
    if (changedRoute && side && tab && side.scrollWidth > side.clientWidth) side.scrollLeft = tab.offsetLeft - side.offsetLeft - (side.clientWidth - tab.offsetWidth) / 2;

    if (changedRoute) {
      window.scrollTo(0, 0);
      if (this.#shownRoute !== null) document.getElementById('main')?.focus({ preventScroll: true });
    } else {
      window.scrollTo(0, scroll);
      if (focusKey) this.#root.querySelector<HTMLElement>(`[data-k="${CSS.escape(focusKey)}"]`)?.focus({ preventScroll: true });
    }
    this.#shownRoute = shown;
  }

  #build(route: Route, state: GameState | null): HTMLElement | Promise<HTMLElement> {
    const career = CAREER_SCREENS[route];
    if (career && state) {
      const screen = ALWAYS.includes(route) ? career.screen : state.over ? overScreen : state.jobOffers ? jobOffersScreen : career.screen;
      const content = screen(this, state);
      return content instanceof Promise ? content.then((c) => this.#careerShell(route, state, c)) : this.#careerShell(route, state, content);
    }
    const page = (content: HTMLElement): HTMLElement =>
      h('div', { class: 'page' }, h('header', { class: 'page-top' }, link('menu', t('common.menu')), h('span', { class: 'page-brand' }, BRAND.name)), h('main', { id: 'main', tabindex: -1 }, content));
    switch (route) {
      case 'new':
        return page(newCareerScreen(this));
      case 'scenarios':
        return page(scenariosScreen(this));
      case 'saves':
        return savesScreen(this).then(page);
      case 'settings':
        return settingsScreen(this).then(page);
      case 'about':
        return page(aboutScreen());
      default:
        return menuScreen(this);
    }
  }

  #careerShell(route: Route, state: GameState, content: HTMLElement): HTMLElement {
    const team = playerTeam(state);
    const pack = currentSeason(state);
    const unread = unreadCount(state);
    const seasonOver = !pack.weekends.some((w) => w.start > state.date);
    const cash = playerFinance(state).cash;
    const racing = state.weekend?.stage === 'race' || state.weekend?.stage === 'sprint';
    const advance = (payload: { days: number } | { until: 'nextWeekend' }) => async () => {
      if (raceStarted(state) && (await openDialog({ title: say('Yarış yarıda', 'Race in progress'), body: h('p', null, say('Canlı yarış bitmedi ya da sonucu onaylanmadı. Zamanı ilerletirsen yarışı ekip baştan koşar ve verdiğin emirler geçersiz olur.', 'The live race is not over or its result is not confirmed. If you advance time the crew reruns it and your orders are lost.')), actions: [{ id: 'ok', label: say('Yine de ilerlet', 'Advance anyway'), tone: 'danger' }] })) !== 'ok') return;
      const result = this.session.dispatch('time/advance', payload);
      if (!result.ok) toast(i18n.tm(result.reason), { tone: 'error' });
    };
    const run = (p: { days: number } | { until: 'nextWeekend' }) => () => void advance(p)();
    const navLink = (r: Route): HTMLElement | null => {
      if ((r === 'career/sandbox' && state.mode !== 'sandbox') || (r === 'career/race' && !racing)) return null;
      const active = r === route || (route === 'career/person' || route === 'career/talk' ? r === 'career/market' : route === 'career/press' ? r === 'career/inbox' : false);
      return h('a', { href: hrefOf(r), 'aria-current': active ? 'page' : undefined, 'data-k': r }, t(CAREER_SCREENS[r]!.nav), r === 'career/inbox' && unread > 0 && h('span', { class: 'badge' }, unread, h('span', { class: 'sr' }, ` ${t('inbox.unread')}`)));
    };
    return h(
      'div',
      { class: `shell ${route === 'career/race' ? 'is-race' : ''}` },
      h('a', { class: 'skip', href: '#main', onclick: (e: Event) => { e.preventDefault(); document.getElementById('main')?.focus(); } }, t('common.skip')),
      h(
        'header',
        { class: 'topbar' },
        liveryStripe(team.primaryColor, team.secondaryColor),
        h(
          'div',
          { class: 'topbar-row' },
          h('div', { class: 'topbar-team' }, h('strong', null, team.name), h('span', { class: 'muted' }, t(`mode.${state.mode}`))),
          h('div', { class: 'topbar-stat' }, h('span', { class: 'muted' }, t('shell.date')), h('strong', { 'aria-live': 'polite' }, i18n.dateWeekday(state.date))),
          h('div', { class: 'topbar-stat' }, h('span', { class: 'muted' }, t('shell.cash')), h('strong', { class: cash < 0 ? 'is-out' : '' }, i18n.money(cash))),
          h('div', { class: 'topbar-save' }, h('span', { class: 'save-status', 'data-save-status': true }), button(t('shell.quickSave'), () => void this.#quickSave(), { small: true, key: 'quick-save' })),
        ),
        seasonStrip(pack, state.date),
      ),
      h(
        'nav',
        { class: 'side', 'aria-label': t('nav.label') },
        NAV.map((g) => h('div', { class: 'side-group' }, h('span', { class: 'side-title' }, g.title()), g.routes.map(navLink))),
        button(t('nav.exit'), () => void this.#exit(), { key: 'exit' }),
      ),
      h('main', { id: 'main', class: 'content', tabindex: -1, 'data-k': 'main' }, content),
      h(
        'div',
        { class: 'advance', role: 'group', 'aria-label': t('advance.label') },
        button(t('advance.week'), run({ days: 7 }), { key: 'adv-week' }),
        button(seasonOver ? t('advance.newYear') : t('advance.weekend'), run({ until: 'nextWeekend' }), { key: 'adv-weekend' }),
        button(t('advance.day'), run({ days: 1 }), { tone: 'primary', key: 'adv-day' }),
      ),
    );
  }

  #showStatus(status: SaveStatus): void {
    if (!this.#statusEl) return;
    this.#statusEl.textContent = t(STATUS_TEXT[status]);
    this.#statusEl.dataset.status = status;
  }
}

