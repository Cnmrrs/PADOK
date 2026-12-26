import type { AppContext } from '../../app/context';
import { designStore, type DesignEntry } from '../../database/design-store';
import * as i18n from '../../i18n/i18n';
import { say, t } from '../../i18n/i18n';
import {
  cleanLook, defaultKit, DESIGN_NAME_MAX, designFile, HELMET_PATTERNS, helmetOf, LAYER_KINDS, LAYER_TEXT_MAX, LOGO_TEXT_MAX, lookOf, MAX_IMAGE_CHARS, MAX_IMAGES, MAX_LAYERS, parseDesignFile, SUIT_PATTERNS,
  type DecalLayer, type Helmet, type HelmetPattern, type LayerKind, type Look, type SuitPattern, type TeamKit,
} from '../../model/design';
import type { GameState } from '../../model/game-state';
import { FINISHES, LIVERY_PATTERNS, LOGO_SHAPES, LOGO_SYMBOLS } from '../../model/team';
import { raceDrivers } from '../../simulation/people';
import { playerTeam } from '../../simulation/queries';
import { textOn } from '../color';
import { button, panel } from '../components';
import { helmetSvg, hqSvg, layersGroup, logoSvg, rasterize, sideView, suitSvg, svgText } from '../design-art';
import { askName, openDialog, toast } from '../dialog';
import { h, type Child } from '../dom';
import { labelled, select } from '../parts';
import type { Preview } from '../race/car-preview';

type Tab = 'car' | 'layers' | 'logo' | 'crew' | 'garage' | 'library';
const TABS: [Tab, [string, string]][] = [['car', ['Araç', 'Car']], ['layers', ['Katmanlar', 'Layers']], ['logo', ['Logo', 'Logo']], ['crew', ['Tulum ve kask', 'Suit and helmet']], ['garage', ['Garaj ve merkez', 'Garage and HQ']], ['library', ['Kitaplık', 'Library']]];
const HELMET_NAME: Record<HelmetPattern, [string, string]> = { plain: ['Düz', 'Plain'], band: ['Bant', 'Band'], halves: ['İki yarım', 'Halves'], crown: ['Tepe', 'Crown'], rays: ['Işınlar', 'Rays'] };
const SUIT_NAME: Record<SuitPattern, [string, string]> = { plain: ['Düz', 'Plain'], sleeves: ['Kollar', 'Sleeves'], sides: ['Yan şeritler', 'Side stripes'], chest: ['Göğüs bandı', 'Chest band'], sash: ['Çapraz', 'Sash'] };
const LAYER_NAME: Record<LayerKind, [string, string]> = { text: ['Yazı', 'Text'], number: ['Yarış numarası', 'Race number'], logo: ['Takım logosu', 'Team logo'], image: ['Resim', 'Image'], bar: ['Şerit', 'Bar'], circle: ['Daire', 'Circle'], star: ['Yıldız', 'Star'] };

/** Kaydedilmemiş çalışma. Ekran yeniden çizilse de, başka sayfaya gidilse de kaybolmaz. */
interface Draft { key: string; base: string; look: Look; undo: string[]; redo: string[] }
let draft: Draft | null = null;
let tab: Tab = 'car';
let selected = '';
let helmetFor = '';

const download = (blob: Blob, name: string): void => {
  const url = URL.createObjectURL(blob);
  h('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
};
const pngOf = async (el: SVGElement, w: number, hgt: number, name: string): Promise<void> => {
  const canvas = await rasterize(el, w, hgt);
  canvas.toBlob((b) => { if (b) download(b, name); });
};

/** Resmi küçültür ve sınıra sığana kadar kaliteyi düşürür. Dosya bilgisayardan çıkmaz. */
async function readImage(file: File): Promise<string | null> {
  const bitmap = await createImageBitmap(file);
  try {
    for (const max of [384, 256, 160, 96]) {
      const k = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
      const canvas = h('canvas', { width: Math.max(1, Math.round(bitmap.width * k)), height: Math.max(1, Math.round(bitmap.height * k)) });
      canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const url = canvas.toDataURL('image/webp', 0.9);
      if (url.length <= MAX_IMAGE_CHARS) return url;
    }
    return null;
  } finally {
    bitmap.close();
  }
}
const filePicker = (accept: string, use: (file: File) => void): HTMLInputElement => {
  const el: HTMLInputElement = h('input', { type: 'file', accept, hidden: true, onchange: () => {
    const file = el.files?.[0];
    el.value = '';
    if (file) use(file);
  } });
  return el;
};

export function designScreen(app: AppContext, s: GameState): HTMLElement {
  const tm = playerTeam(s);
  const owner = `${s.careerId}:${tm.id}`;
  const saved = JSON.stringify(lookOf(tm));
  if (draft?.key !== owner || draft.base !== saved) draft = { key: owner, base: saved, look: JSON.parse(saved) as Look, undo: [], redo: [] };
  const w = draft;
  const kit = (): TeamKit => (w.look.kit ??= defaultKit(w.look.primary, w.look.secondary, w.look.accent));
  const racers = raceDrivers(s, tm.id).map((x) => x.person);
  const halo = Number(s.date.slice(0, 4)) >= 2018;
  const model = (): Helmet => helmetOf(kit(), helmetFor || racers[0]?.id || '');
  const number = racers[0]?.number ?? 1;
  const file = tm.code.toLowerCase();

  let preview: Preview | null = null;
  const stage = h('div', { class: 'car-stage' }, h('p', { class: 'muted' }, say('Model yükleniyor…', 'Loading model…')));
  const under = h('div', { class: 'stack' });
  const side = h('div', { class: 'stack' });
  const state = h('span', { class: 'muted', 'aria-live': 'polite' });
  const undoBtn = button(say('Geri al', 'Undo'), () => step('undo'), { small: true, key: 'design-undo' });
  const redoBtn = button(say('Yinele', 'Redo'), () => step('redo'), { small: true, key: 'design-redo' });
  const dirty = (): boolean => JSON.stringify(w.look) !== w.base;

  /** Yalnızca görüntüleri tazeler; alanlar yerinde kalır ki yazarken odak kaybolmasın. */
  let art: (() => void)[] = [];
  const show = (): void => {
    preview?.scene(tab === 'garage' ? 'garage' : 'studio');
    preview?.paint(w.look, { halo, number, helmet: model() });
    for (const run of art) run();
    undoBtn.disabled = w.undo.length === 0;
    redoBtn.disabled = w.redo.length === 0;
    state.textContent = dirty() ? say('Kaydedilmemiş değişiklik var', 'Unsaved changes') : say('Kayıtlı', 'Saved');
  };
  let lastEdit = { what: '', at: 0 };
  const edit = (what: string, change: () => void): void => {
    const now = performance.now();
    // Aynı alanda art arda gelen değişiklikler tek adımda geri alınır.
    if (what !== lastEdit.what || now - lastEdit.at > 900) {
      w.undo.push(JSON.stringify(w.look));
      if (w.undo.length > 40) w.undo.shift();
      w.redo.length = 0;
    }
    lastEdit = { what, at: now };
    change();
    show();
  };
  const step = (way: 'undo' | 'redo'): void => {
    const past = w[way].pop();
    if (past === undefined) return;
    w[way === 'undo' ? 'redo' : 'undo'].push(JSON.stringify(w.look));
    w.look = JSON.parse(past) as Look;
    lastEdit = { what: '', at: 0 };
    build();
  };

  const color = (key: string, get: () => string, set: (v: string) => void): HTMLInputElement => {
    const el = h('input', { type: 'color', value: get(), class: 'swatch-wide', 'data-k': key, oninput: () => edit(key, () => set(el.value)) });
    return el;
  };
  const choice = <T extends string>(key: string, list: readonly T[], label: (x: T) => string, value: T, set: (v: T) => void): HTMLElement =>
    select(list.map((x) => [x, label(x)] as [T, string]), value, (v) => edit(key, () => set(v)), key);
  const range = (key: string, value: number, min: number, max: number, set: (v: number) => void): HTMLInputElement => {
    const el = h('input', { type: 'range', min, max, step: 1, value, 'data-k': key, oninput: () => edit(key, () => set(Number(el.value))) });
    return el;
  };
  const live = (cls: string, draw: () => Child): HTMLElement => {
    const box = h('div', { class: cls });
    art.push(() => box.replaceChildren(...[draw()].flat(3).filter((x): x is Node => x instanceof Node)));
    return box;
  };

  /* ---------- Sekmeler ---------- */

  const carTab = (): Child => panel(say('Araç', 'Car'), h('div', { class: 'form-grid' },
    labelled(t('new.primary'), color('d-primary', () => w.look.primary, (v) => { w.look.primary = v; })), labelled(t('new.secondary'), color('d-secondary', () => w.look.secondary, (v) => { w.look.secondary = v; })),
    labelled(say('Vurgu rengi', 'Accent colour'), color('d-accent', () => w.look.accent, (v) => { w.look.accent = v; })),
    labelled(say('Desen', 'Pattern'), choice('d-pattern', LIVERY_PATTERNS, (x) => t(`pattern.${x}`), w.look.pattern, (v) => { w.look.pattern = v; })),
    labelled(say('Yüzey', 'Finish'), choice('d-finish', FINISHES, (x) => t(`finish.${x}`), w.look.finish, (v) => { w.look.finish = v; }))));

  const logoTab = (): Child => {
    const text = h('input', { type: 'text', maxlength: LOGO_TEXT_MAX, value: w.look.logoText, autocomplete: 'off', 'data-k': 'd-logotext', oninput: () => edit('logotext', () => { w.look.logoText = text.value; }) });
    return panel('Logo', [live('logo-box', () => logoSvg(w.look)), h('div', { class: 'form-grid' },
      labelled(say('Biçim', 'Shape'), choice('d-shape', LOGO_SHAPES, (x) => t(`shape.${x}`), w.look.logoShape, (v) => { w.look.logoShape = v; })),
      labelled(say('Simge', 'Symbol'), choice('d-symbol', LOGO_SYMBOLS, (x) => t(`symbol.${x}`), w.look.logoSymbol, (v) => { w.look.logoSymbol = v; })), labelled(say('Yazı', 'Text'), text)),
    h('div', { class: 'actions' }, button(say('SVG indir', 'Download SVG'), () => download(new Blob([svgText(logoSvg(w.look, 1024))], { type: 'image/svg+xml' }), `${file}-logo.svg`), { small: true }),
      button(say('PNG indir', 'Download PNG'), () => void pngOf(logoSvg(w.look, 1024), 1024, 1024, `${file}-logo.png`), { small: true }))]);
  };

  const crewTab = (): Child => {
    if (helmetFor && !racers.some((p) => p.id === helmetFor)) helmetFor = '';
    const own = helmetFor ? kit().driverHelmets?.[helmetFor] : undefined;
    const helmet = (): Helmet => (helmetFor ? kit().driverHelmets?.[helmetFor] : undefined) ?? kit().helmet;
    const editing = !helmetFor || own;
    const name = racers.find((p) => p.id === helmetFor)?.name ?? '';
    return [
      panel(say('Kask', 'Helmet'), [live('logo-box', () => helmetSvg(helmet(), say('Kask', 'Helmet'), 170)),
        labelled(say('Kimin kaskı', 'Whose helmet'), select([['', say('Takım kaskı', 'Team helmet')], ...racers.map((p) => [p.id, p.name] as [string, string])], helmetFor, (v) => { helmetFor = v; build(); }, 'd-helmetfor')),
        editing ? h('div', { class: 'form-grid' }, labelled(say('Ana renk', 'Base colour'), color('h-base', () => helmet().base, (v) => { helmet().base = v; })), labelled(say('Desen rengi', 'Pattern colour'), color('h-accent', () => helmet().accent, (v) => { helmet().accent = v; })),
          labelled(say('Vizör', 'Visor'), color('h-visor', () => helmet().visor, (v) => { helmet().visor = v; })), labelled(say('Desen', 'Pattern'), choice('h-pattern', HELMET_PATTERNS, (x) => say(...HELMET_NAME[x]), helmet().pattern, (v) => { helmet().pattern = v; })))
          : h('p', { class: 'muted' }, say(`${name} şu an takım kaskını takıyor.`, `${name} currently wears the team helmet.`)),
        helmetFor && h('div', { class: 'actions' }, own
          ? button(say('Takım kaskına dön', 'Back to the team helmet'), () => { edit('own-helmet', () => { delete kit().driverHelmets![helmetFor]; if (Object.keys(kit().driverHelmets!).length === 0) delete kit().driverHelmets; }); build(); }, { small: true })
          : button(say('Özel kask tasarla', 'Design a personal helmet'), () => { edit('own-helmet', () => { (kit().driverHelmets ??= {})[helmetFor] = { ...kit().helmet }; }); build(); }, { small: true, key: 'own-helmet' }))]),
      panel(say('Tulum', 'Race suit'), [live('logo-box', () => suitSvg(kit().suit, w.look, say('Tulum', 'Race suit'), 260)), h('div', { class: 'form-grid' },
        labelled(say('Ana renk', 'Base colour'), color('s-base', () => kit().suit.base, (v) => { kit().suit.base = v; })), labelled(say('Desen rengi', 'Pattern colour'), color('s-accent', () => kit().suit.accent, (v) => { kit().suit.accent = v; })),
        labelled(say('Yaka ve kemer', 'Collar and belt'), color('s-trim', () => kit().suit.trim, (v) => { kit().suit.trim = v; })), labelled(say('Desen', 'Pattern'), choice('s-pattern', SUIT_PATTERNS, (x) => say(...SUIT_NAME[x]), kit().suit.pattern, (v) => { kit().suit.pattern = v; })))]),
      h('p', { class: 'muted' }, say('Kasklar 3B yarışta, kask ve tulum pilot sayfalarında görünür.', 'Helmets show in the 3D race; helmets and suits show on driver pages.')),
    ];
  };

  const garageTab = (): Child => [
    panel(say('Garaj', 'Garage'), h('div', { class: 'form-grid' }, labelled(say('Duvarlar', 'Walls'), color('g-wall', () => kit().garage.wall, (v) => { kit().garage.wall = v; })), labelled(say('Zemin', 'Floor'), color('g-floor', () => kit().garage.floor, (v) => { kit().garage.floor = v; })), labelled(say('Işık', 'Lighting'), color('g-light', () => kit().garage.light, (v) => { kit().garage.light = v; })))),
    panel(say('Takım merkezi', 'Headquarters'), [live('', () => hqSvg(kit().hq, w.look, say('Takım merkezi', 'Headquarters'))), h('div', { class: 'form-grid' }, labelled(say('Dış cephe', 'Facade'), color('q-facade', () => kit().hq.facade, (v) => { kit().hq.facade = v; })), labelled(say('Çatı ve şerit', 'Roof and trim'), color('q-trim', () => kit().hq.trim, (v) => { kit().hq.trim = v; })))]),
    h('p', { class: 'muted' }, say('Garaj duvarın 3B yarışta pit binasında, merkez binan Tesisler sayfasında görünür.', 'Your garage walls show on the pit building in the 3D race, and the headquarters on the Facilities page.')),
  ];

  /* ---------- Katmanlar ---------- */

  const layers = (): DecalLayer[] => (w.look.layers ??= []);
  const current = (): DecalLayer | undefined => w.look.layers?.find((l) => l.id === selected);
  const add = (kind: LayerKind, extra: Partial<DecalLayer> = {}): void => {
    const id = `l${Date.now().toString(36)}${layers().length}`;
    edit(`add-${id}`, () => layers().push({ id, kind, x: 40, y: 70, size: kind === 'bar' ? 6 : 22, turn: 0, color: textOn(w.look.primary), ...(kind === 'text' ? { text: tm.code } : {}), ...extra }));
    selected = id;
    build();
  };
  const addImage = filePicker('image/png,image/jpeg,image/webp', (f) => void readImage(f).then((image) => {
    if (image) add('image', { image, size: 24 });
    else toast(say('Resim çok büyük, daha küçük bir dosya dene.', 'The image is too large, try a smaller file.'), { tone: 'error' });
  }).catch(() => toast(say('Bu resim okunamadı.', 'This image could not be read.'), { tone: 'error' })));

  const layerEditor = (): Child => {
    const view = sideView(w.look) as SVGSVGElement;
    view.setAttribute('aria-label', say('Aracın yan görünüşü. Katmanları sürükleyerek taşı.', 'Side view of the car. Drag layers to move them.'));
    const host = view.querySelector('[data-layers]')!;
    let drag: { l: DecalLayer; dx: number; dy: number } | null = null;
    const at = (e: PointerEvent): { x: number; y: number } => {
      const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(view.getScreenCTM()!.inverse());
      return { x: (p.x / 590) * 100, y: (p.y / 120) * 100 };
    };
    view.addEventListener('pointerdown', (e) => {
      const id = (e.target as Element).closest('[data-layer]')?.getAttribute('data-layer');
      const l = w.look.layers?.find((x) => x.id === id);
      if (!l) return;
      e.preventDefault();
      const p = at(e);
      drag = { l, dx: l.x - p.x, dy: l.y - p.y };
      view.setPointerCapture(e.pointerId);
      if (selected !== l.id) { selected = l.id; list(); fields(); show(); }
    });
    view.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const p = at(e);
      const { l, dx, dy } = drag;
      edit(`move-${l.id}`, () => {
        l.x = Math.round(Math.min(100, Math.max(0, p.x + dx)));
        l.y = Math.round(Math.min(100, Math.max(0, p.y + dy)));
      });
    });
    const drop = (): void => { if (drag) { drag = null; fields(); } };
    view.addEventListener('pointerup', drop);
    view.addEventListener('pointercancel', drop);
    art.push(() => {
      const body = view.querySelector('[data-body]')!;
      body.replaceWith(sideView(w.look).querySelector('[data-body]')!);
      host.replaceChildren(...layersGroup(w.look.layers ?? [], w.look, number));
      host.querySelector(`[data-layer="${CSS.escape(selected)}"]`)?.classList.add('is-selected');
    });
    return h('section', { class: 'panel' }, h('header', { class: 'panel-head' }, h('h2', null, say('Yan görünüş', 'Side view')), h('span', { class: 'muted' }, say('Sürükleyerek yerleştir', 'Drag to place'))), view);
  };

  const fieldBox = h('div', { class: 'stack' });
  function fields(): void {
    const l = current();
    if (!l) {
      fieldBox.replaceChildren(h('p', { class: 'muted' }, say('Düzenlemek için bir katman seç ya da yenisini ekle.', 'Select a layer to edit it, or add a new one.')));
      return;
    }
    const text = h('input', { type: 'text', maxlength: LAYER_TEXT_MAX, value: l.text ?? '', autocomplete: 'off', 'data-k': 'l-text', oninput: () => { edit(`text-${l.id}`, () => { l.text = text.value; }); list(); } });
    const move = (by: number): void => {
      const all = layers();
      const i = all.indexOf(l);
      if (i + by < 0 || i + by >= all.length) return;
      edit(`order-${l.id}-${i}`, () => { all.splice(i, 1); all.splice(i + by, 0, l); });
      list();
    };
    fieldBox.replaceChildren(h('div', { class: 'form-grid' },
      ...(l.kind === 'text' ? [labelled(say('Yazı', 'Text'), text)] : []),
      ...(l.kind === 'logo' || l.kind === 'image' ? [] : [labelled(say('Renk', 'Colour'), color('l-color', () => l.color, (v) => { l.color = v; }))]),
      labelled(say('Boy', 'Size'), range('l-size', l.size, 3, 80, (v) => { l.size = v; })), labelled(say('Açı', 'Rotation'), range('l-turn', l.turn, -180, 180, (v) => { l.turn = v; })),
      labelled(say('Arka – ön', 'Rear – front'), range('l-x', l.x, 0, 100, (v) => { l.x = v; })), labelled(say('Yukarı – aşağı', 'Up – down'), range('l-y', l.y, 0, 100, (v) => { l.y = v; }))),
    h('div', { class: 'actions' }, button(say('Öne getir', 'Bring forward'), () => move(1), { small: true }), button(say('Arkaya gönder', 'Send back'), () => move(-1), { small: true }),
      button(say('Çoğalt', 'Duplicate'), () => { if (room(l.kind)) { const { id: _id, kind, ...rest } = l; add(kind, { ...rest, x: Math.min(100, l.x + 6) }); } }, { small: true }),
      button(say('Katmanı sil', 'Delete layer'), () => { edit(`remove-${l.id}`, () => { w.look.layers = layers().filter((x) => x !== l); if (w.look.layers.length === 0) delete w.look.layers; }); selected = ''; build(); }, { small: true, key: 'l-delete' })));
  }
  const room = (kind: LayerKind): boolean => {
    const all = w.look.layers ?? [];
    const full = all.length >= MAX_LAYERS;
    if (full || (kind === 'image' && all.filter((x) => x.kind === 'image').length >= MAX_IMAGES)) {
      toast(full ? say(`En çok ${MAX_LAYERS} katman eklenebilir.`, `You can add up to ${MAX_LAYERS} layers.`) : say(`En çok ${MAX_IMAGES} resim eklenebilir.`, `You can add up to ${MAX_IMAGES} images.`), { tone: 'error' });
      return false;
    }
    return true;
  };
  const listBox = h('ul', { class: 'plain layer-list' });
  function list(): void {
    listBox.replaceChildren(...(w.look.layers ?? []).toReversed().map((l) => h('li', null, h('button', { type: 'button', class: 'btn btn-small', 'aria-pressed': l.id === selected ? 'true' : 'false', 'data-k': `layer-${l.id}`, onclick: () => { selected = l.id; list(); fields(); show(); } }, say(...LAYER_NAME[l.kind]), l.kind === 'text' ? `: ${l.text ?? ''}` : ''))));
  }
  const layersTab = (): Child => {
    list();
    fields();
    return panel(say('Katmanlar', 'Layers'), [
      h('div', { class: 'actions' }, LAYER_KINDS.map((k) => button(say(...LAYER_NAME[k]), () => { if (room(k)) { if (k === 'image') addImage.click(); else add(k); } }, { small: true, key: `add-${k}` })), addImage),
      listBox, fieldBox,
      h('p', { class: 'muted' }, say('Katmanlar aracın iki yanına da konur. Yarış numarası her pilotta kendi numarasını gösterir. Resimler küçültülür ve bilgisayarından çıkmaz. Kullanım hakkı sende olan resimleri seç.', 'Layers go on both sides of the car. The race number shows each driver’s own number. Images are scaled down and never leave your computer. Use images you have the rights to.')),
    ]);
  };

  /* ---------- Kitaplık ---------- */

  const use = (e: { name: string; look: Look }): void => {
    edit('load', () => {
      const helmets = w.look.kit?.driverHelmets;
      w.look = structuredClone(e.look);
      // Kitaplıktaki tasarım pilotların kendi kasklarını silmez.
      if (helmets && !w.look.kit?.driverHelmets) kit().driverHelmets = helmets;
    });
    selected = '';
    build();
    toast(say(`“${e.name}” yüklendi. Kalıcı olması için kaydet.`, `“${e.name}” loaded. Save to keep it.`));
  };
  const failed = (error: unknown): void => {
    console.error(error);
    toast(say('Tasarım kitaplığı açılamadı.', 'The design library could not be opened.'), { tone: 'error' });
  };
  const thumb = (look: Look): HTMLElement => h('div', { class: 'design-thumb', 'aria-hidden': 'true' }, logoSvg(look, 44), h('span', { vars: { '--c': look.primary } }), h('span', { vars: { '--c': look.secondary } }), h('span', { vars: { '--c': look.accent } }));
  const libraryTab = (): Child => {
    const shelf = h('ul', { class: 'plain design-list', 'data-k': 'library' });
    const past = h('ul', { class: 'plain design-list', 'data-k': 'history' });
    const row = (e: DesignEntry, name: string, removable: boolean): HTMLElement => h('li', null, thumb(e.look), h('div', null, h('strong', null, name), h('span', { class: 'cell-note' }, new Date(e.at).toLocaleString(i18n.say('tr-TR', 'en-GB'), { dateStyle: 'medium', timeStyle: 'short' }))),
      h('div', { class: 'actions' }, button(say('Yükle', 'Load'), () => use({ name, look: e.look }), { small: true }), removable && [
        button(say('Dosyaya aktar', 'Export'), () => download(new Blob([designFile(name, e.look)], { type: 'application/json' }), `${name.replace(/[^\p{L}\p{N}]+/gu, '-').toLowerCase() || 'tasarim'}.padok-design.json`), { small: true }),
        button(say('Sil', 'Delete'), () => void (async () => {
          if ((await openDialog({ title: say(`“${name}” silinsin mi?`, `Delete “${name}”?`), body: h('p', null, say('Kitaplıktan kaldırılır, geri alınamaz. Takımının şu anki görünümü değişmez.', 'It is removed from the library and cannot be restored. Your team’s current look does not change.')), actions: [{ id: 'ok', label: say('Sil', 'Delete'), tone: 'danger' }] })) !== 'ok') return;
          await designStore.remove(e.id);
          await refresh();
        })().catch(failed), { small: true })]));
    const refresh = async (): Promise<void> => {
      const [a, b] = await Promise.all([designStore.library(), designStore.history(owner)]);
      shelf.replaceChildren(...(a.length ? a.map((e) => row(e, e.name, true)) : [h('li', { class: 'muted' }, say('Kitaplık boş. Beğendiğin tasarımı ekle; başka kariyerlerde de kullanabilirsin.', 'The library is empty. Add a design you like and use it in other careers too.'))]));
      past.replaceChildren(...(b.length ? b.map((e) => row(e, e.name || say('İlk hâli', 'Original'), false)) : [h('li', { class: 'muted' }, say('Her kaydettiğinde önceki sürümler burada birikir.', 'Earlier versions collect here each time you save.'))]));
    };
    void refresh().catch(failed);
    const importer = filePicker('.json,application/json', (f) => void (async () => {
      const got = f.size > 1_000_000 ? null : parseDesignFile(await f.text());
      if (!got) { toast(say('Bu dosya geçerli bir PADOK tasarımı değil.', 'This file is not a valid PADOK design.'), { tone: 'error' }); return; }
      if (await designStore.save(got.name, got.look)) toast(say(`“${got.name}” kitaplığa eklendi.`, `“${got.name}” added to the library.`));
      else full();
      await refresh();
    })().catch(failed));
    const full = (): void => toast(say('Kitaplık dolu. Önce birkaç tasarım sil.', 'The library is full. Delete a few designs first.'), { tone: 'error' });
    return [
      panel(say('Kitaplık', 'Library'), [h('div', { class: 'actions' }, button(say('Bu tasarımı ekle', 'Add this design'), () => void (async () => {
        const look = valid();
        const name = look && await askName(say('Tasarımı kitaplığa ekle', 'Add design to library'), say('Ad', 'Name'), `${tm.name} ${s.date.slice(0, 4)}`, DESIGN_NAME_MAX);
        if (!look || !name) return;
        if (!await designStore.save(name, look)) full();
        await refresh();
      })().catch(failed), { small: true, key: 'lib-add' }), button(say('Dosyadan al', 'Import file'), () => importer.click(), { small: true }), importer), shelf]),
      panel(say('Sürüm geçmişi', 'Version history'), past),
    ];
  };

  /* ---------- Kaydetme ve sunum ---------- */

  const valid = (): Look | null => {
    const look = cleanLook(w.look);
    if (!look) toast(w.look.primary === w.look.secondary ? t('error.sameColor') : t('error.design'), { tone: 'error' });
    return look;
  };
  const save = (): void => {
    const look = valid();
    if (!look) return;
    const before = JSON.parse(w.base) as Look;
    const { name, code, nationality, headquarters } = tm;
    const { primary, secondary, ...design } = look;
    const a = app.session.dispatch('team/updateIdentity', { name, code, nationality, headquarters, primaryColor: primary, secondaryColor: secondary });
    // İlk komut ekranı yeniden çizdirir; taslak bu arada eski görünüme dönmesin.
    const r = a.ok ? app.session.dispatch('team/updateDesign', design) : a;
    if (!r.ok) { toast(i18n.tm(r.reason), { tone: 'error' }); return; }
    draft = null;
    app.session.onStateChange();
    toast(say('Tasarım kaydedildi.', 'Design saved.'));
    void designStore.remember(owner, { name: '', look: before }, { name: i18n.date(s.date), look }).then(() => { if (tab === 'library') app.session.onStateChange(); }).catch(failed);
  };

  const present = async (): Promise<void> => {
    const { createPreview } = await import('../race/car-preview');
    const look = structuredClone(w.look);
    const k = kit();
    const people = racers.map((p) => h('figure', null, h('div', { class: 'show-crew' }, helmetSvg(helmetOf(k, p.id), p.name, 150), suitSvg(k.suit, look, p.name, 300)), h('figcaption', null, p.number ? `${p.number} ` : '', p.name)));
    const p = createPreview();
    p.tour(true);
    const flat = h('div', { class: 'show-flat' });
    const title = h('h2', { id: 'show-title' });
    const slides: [string, () => void][] = [
      [`${tm.name} ${s.date.slice(0, 4)}`, () => { flat.replaceChildren(logoSvg(look, 340)); }],
      [say('Yeni araç', 'The new car'), () => p.scene('studio')],
      [say('Pilotlar', 'The drivers'), () => { flat.replaceChildren(...people); }],
      [say('Garaj', 'The garage'), () => p.scene('garage')],
      [say('Takım merkezi', 'Headquarters'), () => { flat.replaceChildren(hqSvg(k.hq, look, tm.headquarters)); }],
    ];
    const is3d = [false, true, false, true, false];
    let i = 0;
    let playing = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    let timer = 0;
    const go = (to: number): void => {
      i = (to + slides.length) % slides.length;
      title.textContent = slides[i]![0];
      p.el.hidden = !is3d[i];
      flat.hidden = is3d[i]!;
      slides[i]![1]();
      p.paint(look, { halo, number, helmet: model() });
      clearTimeout(timer);
      if (playing) timer = window.setTimeout(() => go(i + 1), 7000);
    };
    const play = button('', () => { playing = !playing; label(); go(i); }, { small: true });
    const label = (): void => { play.textContent = playing ? say('Duraklat', 'Pause') : say('Oynat', 'Play'); };
    label();
    // 'close' olayı bazı tarayıcılarda gecikir; temizlik düğmede hemen yapılır.
    const close = (): void => { dialog.close(); clean(); };
    const dialog: HTMLDialogElement = h('dialog', { class: 'show', 'aria-labelledby': 'show-title', vars: { '--team': look.primary, '--team2': look.secondary } }, h('div', { class: 'show-stage' }, p.el, flat),
      h('footer', { class: 'show-bar' }, title, h('div', { class: 'actions' }, button(say('Önceki', 'Previous'), () => go(i - 1), { small: true }), play, button(say('Sonraki', 'Next'), () => go(i + 1), { small: true, key: 'show-next' }), button(say('Kapat', 'Close'), close, { small: true, key: 'show-close' }))));
    dialog.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight') go(i + 1); if (e.key === 'ArrowLeft') go(i - 1); });
    function clean(): void {
      clearTimeout(timer);
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
      dialog.remove();
    }
    dialog.addEventListener('close', clean);
    document.body.append(dialog);
    dialog.showModal();
    // Tam ekrana izin verilmezse pencere içinde sürer.
    void dialog.requestFullscreen?.().catch(() => undefined);
    go(0);
  };

  /* ---------- Kurulum ---------- */

  const tabRow = h('div', { class: 'tabs', role: 'group', 'aria-label': t('nav.design') });
  function build(): void {
    art = [];
    tabRow.replaceChildren(...TABS.map(([id, name]) => h('button', { type: 'button', class: 'tab', 'aria-pressed': id === tab ? 'true' : 'false', 'data-k': `design-tab-${id}`, onclick: () => { tab = id; build(); } }, say(...name))));
    const body = { car: carTab, layers: layersTab, logo: logoTab, crew: crewTab, garage: garageTab, library: libraryTab }[tab]();
    side.replaceChildren(h('div', { class: 'stack' }, body));
    under.hidden = tab !== 'layers';
    under.replaceChildren(h('div', null, tab === 'layers' && layerEditor()));
    show();
  }
  void import('../race/car-preview').then(async ({ createPreview }) => {
    // Ekran bu arada yeniden çizildiyse boşuna bir 3B sahne açılmasın.
    await new Promise((done) => setTimeout(done, 0));
    if (!stage.isConnected) return;
    preview = createPreview();
    stage.replaceChildren(preview.el);
    show();
  }).catch((error: unknown) => {
    console.error(error);
    preview = null;
    stage.replaceChildren(h('p', { class: 'notice' }, say('Bu cihazda 3B önizleme açılamadı. Seçimlerin yine de kaydedilir.', 'The 3D preview is unavailable on this device. Your choices are still saved.')));
  });
  build();
  return h('div', { class: 'stack' },
    h('div', { class: 'page-head' }, h('h1', null, t('nav.design')), button(say('Sunumu başlat', 'Start presentation'), () => void present().catch((error: unknown) => { console.error(error); toast(say('Sunum bu cihazda açılamadı.', 'The presentation could not open on this device.'), { tone: 'error' }); }), { small: true, key: 'design-show' })),
    h('p', { class: 'muted' }, say('Tasarım yalnızca görünümü değiştirir, aracın hızına etkisi yoktur.', 'Design only changes appearance and never affects speed.')),
    tabRow,
    h('div', { class: 'actions' }, h('button', { type: 'button', class: 'btn btn-primary btn-small', 'data-k': 'design-save', onclick: save }, t('common.save')), undoBtn, redoBtn, state),
    h('div', { class: 'design' },
      h('div', { class: 'stack' }, under, stage),
      side));
}
