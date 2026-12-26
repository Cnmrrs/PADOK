import type { DecalLayer, Helmet, HqLook, Look, Suit } from '../model/design';
import type { LogoShape, LogoSymbol } from '../model/team';
import { textOn } from './color';
import { svg } from './parts';

/* Logo, kask, tulum, merkez binası ve araç katmanlarının çizimleri. Hepsi SVG; hem ekranda hem dışa aktarmada aynı kaynak kullanılır. */

const SHAPES: Record<LogoShape, string> = {
  shield: 'M20 18H180V104C180 150 146 178 100 194C54 178 20 150 20 104Z', circle: 'M100 10A90 90 0 1 1 99.9 10Z', hexagon: 'M100 8L180 54V146L100 192L20 146V54Z', diamond: 'M100 4L196 100L100 196L4 100Z', bar: 'M4 58H196V142H4Z',
};
const STAR = 'M100 32L109 56L135 57L115 73L122 98L100 83L78 98L85 73L65 57L91 56Z';
const SYMBOLS: Record<LogoSymbol, string> = {
  none: '', crescent: 'M112 38A34 34 0 1 0 112 92A27 27 0 1 1 112 38Z', star: STAR, bolt: 'M110 30L78 72H97L89 102L124 58H104Z', wing: 'M46 58Q100 30 154 58Q126 60 118 72H82Q74 60 46 58ZM70 80H130L118 92H82Z', flag: 'M76 34H128L118 50L128 66H82V100H76Z',
};
type LogoLook = Pick<Look, 'primary' | 'secondary' | 'accent' | 'logoShape' | 'logoSymbol' | 'logoText'>;
export function logoSvg(d: LogoLook, size = 200): SVGElement {
  const label = svg('text', { x: 100, y: d.logoSymbol === 'none' ? 118 : d.logoShape === 'bar' ? 132 : 142, 'text-anchor': 'middle', 'font-size': d.logoText.length > 4 ? 30 : 46, 'font-weight': 800, 'font-family': 'Archivo Variable, Arial, sans-serif', fill: textOn(d.primary) });
  label.textContent = d.logoText;
  const symbol = svg('path', { d: SYMBOLS[d.logoSymbol], fill: d.accent });
  if (d.logoShape === 'bar' && d.logoSymbol !== 'none') symbol.setAttribute('transform', 'translate(50 58) scale(0.5)');
  return svg('svg', { xmlns: 'http://www.w3.org/2000/svg', viewBox: '0 0 200 200', width: size, height: size, role: 'img', 'aria-label': d.logoText || 'logo' }, svg('path', { d: SHAPES[d.logoShape], fill: d.primary, stroke: d.secondary, 'stroke-width': 8 }), symbol, label);
}

let ids = 0;
const SHELL = 'M30 110C22 50 62 14 108 14C156 14 182 48 180 92L176 128C150 146 120 150 96 146L50 140C38 136 32 126 30 110Z';
const EDGE = { stroke: '#0c0f11', 'stroke-opacity': 0.45, 'stroke-width': 2 };
export function helmetSvg(x: Helmet, label: string, size = 120): SVGElement {
  const id = `helmet-${++ids}`;
  const paint = (d: string): SVGElement => svg('path', { d, fill: x.accent });
  const art = { plain: [], band: [paint('M0 96H200V114H0Z')], halves: [paint('M0 100H200V170H0Z')], crown: [paint('M0 0H200V44H0Z')], rays: [paint('M112 78L10 20V48ZM112 78L10 74V102ZM112 78L20 128L50 160ZM112 78L60 0H92Z')] }[x.pattern];
  return svg('svg', { xmlns: 'http://www.w3.org/2000/svg', viewBox: '16 6 172 150', width: size, height: Math.round(size * 0.87), role: 'img', 'aria-label': label },
    svg('defs', {}, svg('clipPath', { id }, svg('path', { d: SHELL }))),
    svg('path', { d: SHELL, fill: x.base }), svg('g', { 'clip-path': `url(#${id})` }, ...art, svg('path', { d: 'M20 132L180 122V160H20Z', fill: '#000', 'fill-opacity': 0.14 })),
    svg('path', { d: 'M110 60C140 54 168 62 180 74V100C152 108 126 104 110 94Z', fill: x.visor }), svg('path', { d: 'M120 66C140 62 158 66 170 74', fill: 'none', stroke: '#fff', 'stroke-opacity': 0.45, 'stroke-width': 3, 'stroke-linecap': 'round' }),
    svg('path', { d: SHELL, fill: 'none', ...EDGE }));
}

const TORSO = 'M72 34H128L160 50L152 120L148 166H52L48 120L40 50Z';
const ARM_L = 'M40 50L18 150L20 180H42L50 120Z';
const ARM_R = 'M160 50L182 150L180 180H158L150 120Z';
const LEGS = 'M52 166H148L152 284H108L100 200L92 284H48Z';
export function suitSvg(s: Suit, look: LogoLook, label: string, size = 150): SVGElement {
  const a = (d: string): SVGElement => svg('path', { d, fill: s.accent });
  const art = {
    plain: [], sleeves: [a(ARM_L), a(ARM_R)], chest: [a('M46 76H154L151 108H49Z')], sash: [a('M44 48L76 36L150 142L148 166H128Z')],
    sides: [a('M40 50L56 43L66 120V166H52L48 120Z'), a('M160 50L144 43L134 120V166H148L152 120Z'), a('M52 166H66L64 284H48Z'), a('M148 166H134L136 284H152Z')],
  }[s.pattern];
  const badge = logoSvg(look, 26);
  badge.setAttribute('x', '106');
  badge.setAttribute('y', '58');
  badge.removeAttribute('role');
  return svg('svg', { xmlns: 'http://www.w3.org/2000/svg', viewBox: '8 18 184 282', width: Math.round(size * 0.65), height: size, role: 'img', 'aria-label': label },
    ...[ARM_L, ARM_R, LEGS, TORSO].map((d) => svg('path', { d, fill: s.base, ...EDGE })), ...art,
    svg('path', { d: 'M84 24H116L122 36Q100 52 78 36Z', fill: s.trim }), svg('path', { d: 'M52 160H148V171H52Z', fill: s.trim }), svg('path', { d: 'M17 172H43V182H18ZM183 172H157V182H182Z', fill: s.trim }),
    svg('path', { d: 'M100 46V160', stroke: '#0c0f11', 'stroke-opacity': 0.3, 'stroke-width': 2 }), svg('path', { d: 'M46 280H94V294H40ZM106 280H154L160 294H106Z', fill: '#3b4448' }), badge);
}

export function hqSvg(q: HqLook, look: LogoLook, label: string): SVGElement {
  const windows = [0, 1, 2].flatMap((r) => Array.from({ length: 11 }, (_, i) => svg('path', { d: `M${150 + i * 32} ${84 + r * 28}h24v16h-24Z`, fill: '#26343c' })));
  const sign = logoSvg(look, 74);
  sign.setAttribute('x', '40');
  sign.setAttribute('y', '58');
  sign.removeAttribute('role');
  return svg('svg', { xmlns: 'http://www.w3.org/2000/svg', viewBox: '0 0 540 200', class: 'hq-art', role: 'img', 'aria-label': label },
    svg('path', { d: 'M0 180H540V200H0Z', fill: '#3a4447' }), svg('path', { d: 'M130 66H520V180H130Z', fill: q.facade }), svg('path', { d: 'M20 40H136V180H20Z', fill: q.facade }), svg('path', { d: 'M20 40H136V180H20Z', fill: '#000', 'fill-opacity': 0.1 }),
    svg('path', { d: 'M12 32H142V42H12ZM130 58H528V68H130Z', fill: q.trim }), ...windows, svg('path', { d: 'M56 144H100V180H56Z', fill: '#26343c' }), svg('path', { d: 'M150 172H494V180H150Z', fill: q.trim }), sign);
}

/* ---------- Araç katmanları ---------- */

/** Yan yüzün izdüşümü: metre olarak başlangıç, boy ve yükseklik. */
export const SIDE = { x0: -2.9, length: 5.9, height: 1.2 } as const;
const W = SIDE.length * 100;
const H = SIDE.height * 100;

function layerArt(l: DecalLayer, look: LogoLook, number: number): SVGElement {
  const s = l.size;
  switch (l.kind) {
    case 'text': case 'number': {
      const el = svg('text', { y: s * 0.35, 'text-anchor': 'middle', 'font-size': s, 'font-weight': 800, 'font-family': 'Arial, sans-serif', fill: l.color });
      el.textContent = l.kind === 'number' ? String(number) : l.text ?? '';
      return el;
    }
    case 'logo': {
      const el = logoSvg(look, s);
      el.setAttribute('x', String(-s / 2));
      el.setAttribute('y', String(-s / 2));
      el.removeAttribute('role');
      return el;
    }
    case 'image': return svg('image', { href: l.image ?? '', x: -s * 1.5, y: -s / 2, width: s * 3, height: s });
    case 'bar': return svg('rect', { x: -s * 2.5, y: -s / 2, width: s * 5, height: s, fill: l.color });
    case 'circle': return svg('circle', { r: s / 2, fill: l.color });
    case 'star': return svg('path', { d: STAR, fill: l.color, transform: `scale(${s / 68}) translate(-100 -66)` });
  }
}
/** `mirror`: aracın sol yüzü. Parçalar aynı yerde durur ama yazılar ters dönmez. */
export function layersGroup(layers: readonly DecalLayer[], look: LogoLook, number: number, mirror = false): SVGElement[] {
  return layers.map((l) => svg('g', { 'data-layer': l.id, transform: `translate(${(mirror ? 100 - l.x : l.x) * W / 100} ${l.y * H / 100}) rotate(${mirror ? -l.turn : l.turn})` }, layerArt(l, look, number)));
}
export const layersSvg = (layers: readonly DecalLayer[], look: LogoLook, number: number, mirror: boolean): SVGElement =>
  svg('svg', { xmlns: 'http://www.w3.org/2000/svg', viewBox: `0 0 ${W} ${H}`, width: 2048, height: Math.round((2048 * H) / W) }, ...layersGroup(layers, look, number, mirror));

/** Katman düzenleyicisinin altındaki yan görünüş. Ölçüler 3B modelle aynıdır. */
export function sideView(look: Look): SVGElement {
  const px = (x: number, y: number): string => `${((x - SIDE.x0) * 100).toFixed(0)} ${(H - y * 100).toFixed(0)}`;
  const shape = (fill: string, ...p: [number, number][]): SVGElement => svg('path', { d: `M${p.map(([x, y]) => px(x, y)).join('L')}Z`, fill, stroke: '#000', 'stroke-opacity': 0.35 });
  const wheel = (x: number): SVGElement => svg('circle', { cx: (x - SIDE.x0) * 100, cy: H - 36, r: 36, fill: '#15181a', 'fill-opacity': 0.72, stroke: '#4a5358' });
  return svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'side-view' },
    svg('g', { 'data-body': 1 }, shape('#16191b', [-1.9, 0.06], [1.4, 0.06], [1.4, 0.13], [-1.9, 0.13]), shape(look.pattern === 'split' || look.pattern === 'fade' ? look.secondary : look.primary, [-2.3, 0.19], [-0.4, 0.19], [-0.4, 0.88], [-2.3, 0.91]),
      shape(look.primary, [-1.5, 0.16], [0.55, 0.16], [0.55, 0.61], [-0.4, 0.66], [-1.5, 0.56]), shape(look.primary, [0.3, 0.21], [2.8, 0.21], [2.8, 0.35], [0.3, 0.51]),
      shape(look.primary, [-2.81, 0.39], [-2.19, 0.39], [-2.19, 1.05], [-2.81, 1.05]), shape(look.primary, [2.29, 0.1], [2.91, 0.1], [2.91, 0.34], [2.29, 0.34])),
    svg('g', { 'data-layers': 1 }), svg('g', { 'pointer-events': 'none' }, wheel(1.72), wheel(-1.78)));
}

/* ---------- Dosya ---------- */

export const svgText = (el: SVGElement): string => new XMLSerializer().serializeToString(el);
export async function rasterize(el: SVGElement, width: number, height: number): Promise<HTMLCanvasElement> {
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgText(el))}`;
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.getContext('2d')!.drawImage(img, 0, 0, width, height);
  return canvas;
}
