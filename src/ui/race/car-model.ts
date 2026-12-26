import { BoxGeometry, BufferGeometry, Color, CylinderGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, SphereGeometry, TorusGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Helmet } from '../../model/design';
import type { Finish, LiveryPattern } from '../../model/team';

export interface Paint { primary: string; secondary: string; accent: string; pattern: LiveryPattern; finish: Finish; /** Baş koruma halkası; 2018'de zorunlu oldu. Verilmezse takılıdır. */ halo?: boolean; /** Verilmezse vurgu renginde düz kask */ helmet?: Helmet }

const CARBON = '#16191b';
const SURFACE: Record<Finish, { roughness: number; metalness: number }> = {
  gloss: { roughness: 0.28, metalness: 0.1 }, matte: { roughness: 0.85, metalness: 0 }, metallic: { roughness: 0.34, metalness: 0.7 }, carbon: { roughness: 0.5, metalness: 0.35 },
};

/** x: ileri, y: yukarı, z: sağ. Metre. Bir takımın aracı değil, genel bir tek koltuklu. */
type Colorize = (x: number, z: number, y: number) => string;

function part(geo: BufferGeometry, x: number, y: number, z: number, color: string | Colorize): BufferGeometry {
  geo.translate(x, y, z);
  const pos = geo.getAttribute('position');
  const out = new Float32Array(pos.count * 3);
  const c = new Color();
  for (let i = 0; i < pos.count; i++) {
    c.set(typeof color === 'string' ? color : color(pos.getX(i), pos.getZ(i), pos.getY(i)));
    c.toArray(out, i * 3);
  }
  geo.setAttribute('color', new Float32BufferAttribute(out, 3));
  return geo;
}

/** Öne doğru incelen kutu: uç yüzey ölçeği ayrı verilir. */
function taper(len: number, h: number, w: number, frontH: number, frontW: number, cuts = 8): BufferGeometry {
  const g = new BoxGeometry(len, h, w, cuts, 1, 4);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) / len + 0.5;
    p.setY(i, (p.getY(i) + h / 2) * (1 + (frontH - 1) * u) - h / 2);
    p.setZ(i, p.getZ(i) * (1 + (frontW - 1) * u));
  }
  g.computeVertexNormals();
  return g;
}

function painter(p: Paint): Colorize {
  const mix = new Color();
  const [a, b] = [new Color(p.primary), new Color(p.secondary)];
  return (x, z) => {
    switch (p.pattern) {
      case 'solid': return p.primary;
      case 'stripe': return Math.abs(z) < 0.16 ? p.secondary : p.primary;
      case 'split': return x < -0.35 ? p.secondary : p.primary;
      case 'chevron': return (((x * 0.9 + Math.abs(z) * 1.3) % 1.6) + 1.6) % 1.6 < 0.45 ? p.secondary : p.primary;
      case 'blocks': return (Math.floor(x * 1.1) + (z > 0 ? 1 : 0)) % 2 === 0 ? p.primary : p.secondary;
      case 'fade': return `#${mix.copy(b).lerp(a, Math.min(1, Math.max(0, (x + 2.2) / 4))).getHexString()}`;
    }
  };
}

/** Kaskın merkezi: ileri, yukarı */
export const HELMET_AT = [-0.12, 0.76] as const;
const helmetPaint = (x: Helmet): Colorize => (px, _z, py) => {
  const [dx, dy] = [px - HELMET_AT[0], py - HELMET_AT[1]];
  switch (x.pattern) {
    case 'plain': return x.base;
    case 'band': return dy < 0.005 && dy > -0.055 ? x.accent : x.base;
    case 'halves': return dy < 0 ? x.accent : x.base;
    case 'crown': return dy > 0.075 ? x.accent : x.base;
    case 'rays': return (Math.floor(Math.atan2(dy, -dx) * 2.5) & 1) === 0 ? x.accent : x.base;
  }
};

export interface CarModel { group: Group; wheels: Mesh[]; /** Boyalı gövde; dizinsiz üçgenler */ shell: BufferGeometry; disposed(): boolean; onDispose(run: () => void): void; dispose(): void }

export function buildCar(paint: Paint): CarModel {
  const body = painter(paint);
  const parts: BufferGeometry[] = [
    part(new BoxGeometry(3.3, 0.06, 1.7), -0.25, 0.09, 0, CARBON),
    part(taper(2.5, 0.3, 0.5, 0.45, 0.42, 12), 1.55, 0.36, 0, body),
    part(taper(2.2, 0.52, 0.74, 0.86, 0.8, 12), -0.55, 0.42, 0, body),
    part(taper(1.9, 0.72, 0.4, 0.95, 0.9, 10), -1.35, 0.55, 0, body),
    part(taper(1.9, 0.4, 0.46, 1.05, 1.1, 10), -0.55, 0.36, 0.56, body),
    part(taper(1.9, 0.4, 0.46, 1.05, 1.1, 10), -0.55, 0.36, -0.56, body),
    part(new BoxGeometry(0.1, 0.28, 0.36), 0.44, 0.38, 0.6, '#08090a'), part(new BoxGeometry(0.1, 0.28, 0.36), 0.44, 0.38, -0.6, '#08090a'),
    part(new BoxGeometry(0.32, 0.26, 0.24), -0.72, 0.98, 0, CARBON),
    part(new BoxGeometry(0.42, 0.04, 1.8), 2.72, 0.16, 0, paint.accent), part(new BoxGeometry(0.24, 0.04, 1.8), 2.45, 0.25, 0, paint.secondary),
    part(new BoxGeometry(0.62, 0.24, 0.04), 2.6, 0.22, 0.9, body), part(new BoxGeometry(0.62, 0.24, 0.04), 2.6, 0.22, -0.9, body),
    part(new BoxGeometry(0.4, 0.05, 1.02), -2.45, 0.92, 0, paint.accent), part(new BoxGeometry(0.22, 0.05, 1.02), -2.66, 1.0, 0, paint.secondary), part(new BoxGeometry(0.3, 0.04, 0.9), -2.4, 0.52, 0, CARBON),
    part(new BoxGeometry(0.62, 0.66, 0.04), -2.5, 0.72, 0.52, body), part(new BoxGeometry(0.62, 0.66, 0.04), -2.5, 0.72, -0.52, body),
    part(new BoxGeometry(0.08, 0.5, 0.08), -2.3, 0.62, 0, CARBON),
    part(new SphereGeometry(0.15, 18, 16), HELMET_AT[0], HELMET_AT[1], 0, paint.helmet ? helmetPaint(paint.helmet) : paint.accent),
    part(new BoxGeometry(0.1, 0.06, 0.2), 0.02, 0.77, 0, paint.helmet?.visor ?? '#0b0d0f'),
    ...(paint.halo === false ? [] : [part(new TorusGeometry(0.33, 0.035, 6, 16, Math.PI).rotateX(Math.PI / 2).rotateY(Math.PI / 2), -0.1, 0.9, 0, CARBON), part(new BoxGeometry(0.05, 0.26, 0.05), 0.24, 0.79, 0, CARBON)]),
    part(new BoxGeometry(0.12, 0.08, 0.2), 0.12, 0.66, 0.52, CARBON), part(new BoxGeometry(0.12, 0.08, 0.2), 0.12, 0.66, -0.52, CARBON),
  ];
  for (const x of [1.72, -1.78]) for (const z of [0.5, -0.5]) for (const dx of [-0.2, 0.2]) parts.push(part(new BoxGeometry(0.04, 0.03, 0.66), x + dx, 0.36, z, CARBON));
  // Kutular ve küreler aynı öznitelikleri taşısın diye hepsi dizinsiz birleştirilir.
  const flat = parts.map((g) => (g.index ? g.toNonIndexed() : g));
  const geo = mergeGeometries(flat);
  for (const g of [...parts, ...flat]) g.dispose();
  const paintMat = new MeshStandardMaterial({ vertexColors: true, ...SURFACE[paint.finish] });
  const group = new Group();
  const shell = new Mesh(geo, paintMat);
  shell.castShadow = true;
  group.add(shell);
  const rubber = new MeshStandardMaterial({ color: '#131415', roughness: 0.95 });
  const wheelGeo = new CylinderGeometry(0.36, 0.36, 0.36, 20).rotateX(Math.PI / 2);
  const rimGeo = new CylinderGeometry(0.21, 0.21, 0.38, 10).rotateX(Math.PI / 2);
  const rimMat = new MeshStandardMaterial({ color: '#3b4247', roughness: 0.4, metalness: 0.6 });
  const wheels: Mesh[] = [];
  for (const [x, z] of [[1.72, 0.8], [1.72, -0.8], [-1.78, 0.8], [-1.78, -0.8]] as const) {
    const w = new Mesh(wheelGeo, rubber);
    w.position.set(x, 0.36, z);
    w.castShadow = true;
    w.add(new Mesh(rimGeo, rimMat));
    wheels.push(w);
    group.add(w);
  }
  const extra: (() => void)[] = [];
  let gone = false;
  return {
    group, wheels, shell: geo, disposed: () => gone, onDispose: (run) => { extra.push(run); },
    dispose() {
      gone = true;
      for (const run of extra) run();
      for (const g of [geo, wheelGeo, rimGeo]) g.dispose();
      for (const m of [paintMat, rubber, rimMat]) m.dispose();
    },
  };
}
