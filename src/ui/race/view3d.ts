import {
  BoxGeometry, BufferGeometry, Color, ConeGeometry, DirectionalLight, DoubleSide, Float32BufferAttribute, Fog, HemisphereLight, InstancedMesh, Mesh, MeshLambertMaterial, MeshStandardMaterial,
  Object3D, PerspectiveCamera, PlaneGeometry, Points, PointsMaterial, Scene, Vector3, WebGLRenderer, type Material,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { clamp, lerp } from '../../core/random';
import { nextRandom, seedRng } from '../../core/rng';
import type { GameState } from '../../model/game-state';
import type { Track } from '../../race/track';
import { h } from '../dom';
import { helmetOf, kitOf, lookOf } from '../../model/design';
import { addDecals } from './decals';
import { buildCar, type CarModel } from './car-model';
import { pitIndex, type CarFrame, type LiveRace } from './live';
import type { RaceView } from './map2d';

/** Sahneye bakan bir kamera. Bölünmüş ekranda aynı sahneyi iki göz ayrı pencerelerden çizer. */
export interface SceneEye {
  /** Görüntünün düştüğü, fareyi de dinleyen saydam alan */
  pad: HTMLElement;
  mode(): string;
  focus(): string;
  pick(id: string): void;
}

const HALF = 6.5;
const PIT_SIDE = 24;

/** Pist boyunca yan yana iki sınır çizgisi arasında şerit. */
function ribbon(track: Track, inner: number, outer: number, y: number, opts: { from?: number; to?: number; color?: (i: number) => string } = {}): BufferGeometry {
  const from = opts.from ?? 0;
  const to = opts.to ?? track.n;
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const c = new Color();
  for (let i = from; i <= to; i++) {
    const p = track.atIndex(i);
    const [nx, ny] = [-Math.sin(p.heading), Math.cos(p.heading)];
    for (const d of [inner, outer]) pos.push(p.x + nx * d, y, -(p.y + ny * d));
    if (opts.color) {
      c.set(opts.color(i));
      col.push(c.r, c.g, c.b, c.r, c.g, c.b);
    }
    if (i < to) {
      const k = (i - from) * 2;
      idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  if (opts.color) g.setAttribute('color', new Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function createScene(live: LiveRace, s: GameState, eyes: readonly SceneEye[]): RaceView {
  const { track, input } = live;
  const renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  renderer.shadowMap.enabled = true;
  const canvas = renderer.domElement;
  const el = h('div', { class: 'race-3d', 'aria-hidden': 'true' }, canvas);
  const scene = new Scene();
  const disposables: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(x: T): T => { disposables.push(x); return x; };
  const add = (g: BufferGeometry, m: Material, shadow = false): Mesh => {
    const mesh = new Mesh(keep(g), m);
    mesh.receiveShadow = shadow;
    scene.add(mesh);
    return mesh;
  };
  const rng = seedRng(`scene|${input.circuit.code}`);
  const rand = (a: number, b: number): number => a + nextRandom(rng) * (b - a);
  /** Yer katmanları aynı düzlemdedir; derinlik yerine çizim sırasıyla üst üste gelir. */
  const flat = (mesh: Mesh, order: number): Mesh => {
    mesh.renderOrder = order;
    (mesh.material as Material).depthWrite = false;
    return mesh;
  };
  const { minX, maxX, minY, maxY } = track.bounds;
  const centre = new Vector3((minX + maxX) / 2, 0, -(minY + maxY) / 2);
  const reach = Math.max(maxX - minX, maxY - minY);

  const fog = (scene.fog = new Fog('#a9c4d2', 350, 3200));
  const sky = (scene.background = new Color('#a9c4d2'));
  const hemi = new HemisphereLight('#dfeef6', '#5a6350', 1.7);
  const sun = new DirectionalLight('#fff3dd', 2.4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70, near: 1, far: 420 });
  scene.add(hemi, sun, sun.target);

  const street = input.circuit.street;
  const ground = keep(new MeshLambertMaterial({ color: street ? '#6d7470' : input.circuit.temperature >= 29 && input.circuit.rain < 0.06 ? '#b59b6c' : '#567848' }));
  const plane = flat(add(new PlaneGeometry(reach * 4 + 3000, reach * 4 + 3000, 40, 40).rotateX(-Math.PI / 2), ground, true), -5);
  plane.position.set(centre.x, -0.12, centre.z);
  const lambert = (color: string, vertex = false) => keep(new MeshLambertMaterial({ color, vertexColors: vertex, side: DoubleSide }));
  const asphalt = keep(new MeshStandardMaterial({ color: '#3a3e41', roughness: 0.95, side: DoubleSide }));
  flat(add(ribbon(track, -HALF - 9, HALF + 9, -0.04), lambert(street ? '#7b807d' : '#8a8f86'), true), -4);
  flat(add(ribbon(track, -HALF, HALF, 0), asphalt, true), -3);
  const white = lambert('#eef0ee');
  const paint = lambert('#eef0ee');
  flat(add(ribbon(track, HALF - 0.35, HALF - 0.1, 0.015), paint), -1);
  flat(add(ribbon(track, -HALF + 0.1, -HALF + 0.35, 0.015), paint), -1);
  // Virajlarda kırmızı beyaz bordür; düzlükte asfalt renginde kalır.
  const bend = (i: number): boolean => Math.abs(Math.sin(track.atIndex(i + 3).heading - track.atIndex(i - 3).heading)) > 0.05;
  const kerb = lambert('#ffffff', true);
  const kerbColor = (i: number): string => (bend(i) ? (i % 2 ? '#c8332b' : '#f2f2f0') : '#3a3e41');
  flat(add(ribbon(track, HALF, HALF + 1.1, 0.01, { color: kerbColor }), kerb), -2);
  flat(add(ribbon(track, -HALF - 1.1, -HALF, 0.01, { color: kerbColor }), kerb), -2);
  const from = Math.floor(pitIndex(track, -0.1));
  const to = Math.ceil(pitIndex(track, 1.1));
  flat(add(ribbon(track, PIT_SIDE - 5, PIT_SIDE + 5, 0.005, { from, to }), asphalt, true), -3);

  const dummy = new Object3D();
  const place = (index: number, side: number, y = 0): Object3D => {
    const p = track.atIndex(index);
    dummy.position.set(p.x - Math.sin(p.heading) * side, y, -(p.y + Math.cos(p.heading) * side));
    dummy.rotation.set(0, p.heading, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    return dummy;
  };
  const clear = (x: number, z: number, min: number): boolean => {
    for (let i = 0; i < track.n; i += 3) if ((track.xs[i]! - x) ** 2 + (-track.ys[i]! - z) ** 2 < min * min) return false;
    return true;
  };
  /** Zayıf bilgisayarda ilk gizlenecek süsler */
  const extras: Object3D[] = [];
  const instances = (geo: BufferGeometry, material: Material, list: { matrix: Object3D['matrix']; color: string }[], shadow = false, extra = false): void => {
    if (list.length === 0) return;
    const mesh = keep(new InstancedMesh(keep(geo), material, list.length));
    const c = new Color();
    list.forEach((x, i) => { mesh.setMatrixAt(i, x.matrix); mesh.setColorAt(i, c.set(x.color)); });
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    scene.add(mesh);
    if (extra) extras.push(mesh);
  };
  const plain = keep(new MeshLambertMaterial({ color: '#ffffff' }));
  const inPit = (i: number): boolean => { const k = i > track.n / 2 ? i - track.n : i; return k >= from && k <= to; };
  const perPoint = track.length / track.n;

  const walls: { matrix: Object3D['matrix']; color: string }[] = [];
  for (let i = 0; i < track.n; i += 2) for (const side of [1, -1]) {
    const d = street ? HALF + 4 : HALF + 14;
    if (side > 0 && inPit(i)) continue;
    const o = place(i, d * side, 0.5);
    if (!clear(o.position.x, o.position.z, d - 2)) continue;
    o.scale.set(perPoint * 2.05, 1, 1);
    o.updateMatrix();
    walls.push({ matrix: o.matrix.clone(), color: i % 24 < 12 ? '#c9cecf' : live.sim.cars[Math.floor(i / 24) % live.sim.cars.length]!.input.color });
  }
  instances(new BoxGeometry(1, 1, 0.3), plain, walls);

  // Garajlar, tribünler ve çevre
  const garages: typeof walls = [];
  const doors: typeof walls = [];
  const teams = Object.values(s.teams);
  teams.forEach((tm, i) => {
    const at = lerp(from + 6, to - 6, (i + 0.5) / teams.length);
    const width = ((to - from - 12) / teams.length) * perPoint * 0.96;
    const o = place(at, PIT_SIDE + 14, 4);
    o.scale.set(width, 8, 14); o.updateMatrix();
    garages.push({ matrix: o.matrix.clone(), color: kitOf(tm).garage.wall });
    const d = place(at, PIT_SIDE + 6.9, 2);
    d.scale.set(width * 0.78, 4, 0.3); d.updateMatrix();
    doors.push({ matrix: d.matrix.clone(), color: tm.primaryColor });
  });
  const box = () => new BoxGeometry(1, 1, 1);
  instances(box(), plain, garages, true);
  instances(box(), plain, doors);
  const stands: typeof walls = [];
  const crowd: typeof walls = [];
  const shirts = [...teams.map((x) => x.primaryColor), '#f1f1ee', '#2b3339'];
  const stand = (index: number, side: number): void => {
    const probe = place(index, side, 0);
    if (!clear(probe.position.x, probe.position.z, Math.abs(side) - 3)) return;
    for (let step = 0; step < 6; step++) {
      const o = place(index, side + Math.sign(side) * step * 2.4, 1 + step * 0.8);
      o.scale.set(46, 2 + step * 1.6, 2.4); o.updateMatrix();
      stands.push({ matrix: o.matrix.clone(), color: '#9aa4a8' });
      for (let k = 0; k < 26; k++) {
        const q = place(index, side + Math.sign(side) * step * 2.4, 2.5 + step * 1.6);
        const along = rand(-22, 22);
        q.position.x += Math.cos(q.rotation.y) * along;
        q.position.z -= Math.sin(q.rotation.y) * along;
        q.scale.set(0.6, 1, 0.5); q.updateMatrix();
        crowd.push({ matrix: q.matrix.clone(), color: shirts[Math.floor(rand(0, shirts.length))]! });
      }
    }
  };
  for (let k = -2; k <= 2; k++) stand(k * (52 / perPoint), -(HALF + 22));
  for (let i = 40; i < track.n - 40; i += Math.floor(track.n / 9)) stand(i, (nextRandom(rng) < 0.5 ? -1 : 1) * (HALF + 24));
  instances(box(), plain, stands, true);
  instances(box(), plain, crowd, false, true);

  const trees: typeof walls = [];
  const towers: typeof walls = [];
  for (let k = 0; k < (street ? 260 : 700); k++) {
    const x = rand(minX - 260, maxX + 260);
    const z = rand(-maxY - 260, -minY + 260);
    if (!clear(x, z, street ? 46 : 52)) continue;
    const size = street ? rand(12, 46) : rand(5, 11);
    dummy.rotation.set(0, rand(0, 3), 0);
    dummy.position.set(x, size / 2 - 0.2, z);
    dummy.scale.set(street ? rand(12, 26) : size * 0.42, size, street ? rand(12, 26) : size * 0.42);
    dummy.updateMatrix();
    (street ? towers : trees).push({ matrix: dummy.matrix.clone(), color: street ? ['#8d989d', '#b3aca0', '#737f86', '#c4c4bc'][k % 4]! : ['#2f5a35', '#3b6a3a', '#476f35'][k % 3]! });
  }
  instances(new ConeGeometry(1, 1, 7), plain, trees, true, true);
  instances(box(), plain, towers, true);

  // Başlangıç çizgisi ve ışık köprüsü
  const line = add(new BoxGeometry(0.8, 0.02, HALF * 2), white);
  const zero = track.atIndex(0);
  line.position.set(zero.x, 0.02, -zero.y);
  line.rotation.y = zero.heading;
  const gantry = add(new BoxGeometry(0.8, 1.2, HALF * 2 + 8), lambert('#22292d'));
  const ahead = track.atIndex(14 / perPoint);
  gantry.position.set(ahead.x, 8, -ahead.y);
  gantry.rotation.y = ahead.heading;

  /* ---------- Araçlar ---------- */
  const cars = new Map<string, { model: CarModel; lane: number; index: number }>();
  for (const c of live.sim.cars) {
    const tm = s.teams[c.input.teamId]!;
    const model = keep(buildCar({ primary: tm.primaryColor, secondary: tm.secondaryColor, accent: tm.design.accent, pattern: tm.design.pattern, finish: tm.design.finish, halo: Number(s.date.slice(0, 4)) >= 2018, helmet: helmetOf(kitOf(tm), c.input.driverId) }));
    if (tm.design.layers) void addDecals(model, lookOf(tm), s.people[c.input.driverId]?.number ?? 0).catch((error: unknown) => console.error(error));
    scene.add(model.group);
    cars.set(c.input.driverId, { model, lane: 0, index: 0 });
  }
  const safety = keep(buildCar({ primary: '#f0b429', secondary: '#1c2226', accent: '#f0b429', pattern: 'split', finish: 'gloss' }));
  safety.group.visible = false;
  scene.add(safety.group);

  const drops = 2400;
  const rainPos = new Float32Array(drops * 3);
  for (let i = 0; i < drops; i++) rainPos.set([rand(-40, 40), rand(0, 34), rand(-40, 40)], i * 3);
  const rainGeo = keep(new BufferGeometry());
  rainGeo.setAttribute('position', new Float32BufferAttribute(rainPos, 3));
  const rainMat = keep(new PointsMaterial({ color: '#d8e6ee', size: 0.16, transparent: true, opacity: 0.7 }));
  const rain = new Points(rainGeo, rainMat);
  rain.frustumCulled = false;
  scene.add(rain);

  /* ---------- Kamera ---------- */
  const rigs = eyes.map((eye) => {
    const camera = new PerspectiveCamera(50, 16 / 9, 0.15, 9000);
    const orbit = keep(new OrbitControls(camera, eye.pad));
    orbit.enabled = false;
    orbit.maxPolarAngle = 1.5;
    orbit.minDistance = 8;
    orbit.maxDistance = 1600;
    return { eye, camera, orbit, target: new Vector3(), look: new Vector3(), mode: '', lastFocus: '', x: 0, y: 0, w: 0, h: 0 };
  });
  type Rig = (typeof rigs)[number];
  const spotCount = Math.max(10, Math.round(track.length / 330));
  const spots = Array.from({ length: spotCount }, (_, i) => (i / spotCount) * track.n);
  /** Aracın yaklaştığı kenar kamerasını seçer, araç geçtikten sonra sıradakine geçer. */
  const nearestSpot = (index: number): number => {
    let best = 0;
    let bestD = Infinity;
    spots.forEach((x, i) => {
      const d = (((x - index) % track.n) + track.n) % track.n;
      const cost = d > track.n - 90 / perPoint ? track.n - d : d;
      if (cost < bestD) [best, bestD] = [i, cost];
    });
    return best;
  };
  const resize = (): void => {
    const { clientWidth: w, clientHeight: hh } = el;
    if (w === 0 || hh === 0) return;
    renderer.setSize(w, hh, false);
    const all = canvas.getBoundingClientRect();
    for (const r of rigs) {
      const box2 = r.eye.pad.getBoundingClientRect();
      // Çizim alanı alttan ölçülür.
      Object.assign(r, { x: box2.left - all.left, y: all.bottom - box2.bottom, w: box2.width, h: box2.height });
      if (r.w === 0 || r.h === 0) continue;
      r.camera.aspect = r.w / r.h;
      r.camera.updateProjectionMatrix();
    }
  };
  const observer = new ResizeObserver(resize);
  observer.observe(el);
  for (const { eye } of rigs) observer.observe(eye.pad);

  for (const { eye, camera } of rigs) {
    const press = { x: 0, y: 0 };
    eye.pad.addEventListener('pointerdown', (e) => { press.x = e.clientX; press.y = e.clientY; });
    eye.pad.addEventListener('pointerup', (e) => {
      if (Math.hypot(e.clientX - press.x, e.clientY - press.y) > 5) return;
      const box2 = eye.pad.getBoundingClientRect();
      let best: string | null = null;
      let bestD = 34;
      for (const [id, c] of cars) {
        if (!c.model.group.visible) continue;
        const v = c.model.group.position.clone().project(camera);
        if (v.z > 1) continue;
        const d = Math.hypot(((v.x + 1) / 2) * box2.width - (e.clientX - box2.left), ((1 - v.y) / 2) * box2.height - (e.clientY - box2.top));
        if (d < bestD) [best, bestD] = [id, d];
      }
      if (best) eye.pick(best);
    });
  }

  const setCar = (group: Object3D, index: number, side: number): void => {
    const p = track.atIndex(index);
    group.position.set(p.x - Math.sin(p.heading) * side, 0.02, -(p.y + Math.cos(p.heading) * side));
    group.rotation.y = p.heading;
  };
  const grey = new Color('#77858c');
  const blue = new Color('#a9c4d2');

  // Kare süresi uzun kalırsa kalite adım adım düşer; görüntü süslü olmasındansa akıcı olsun.
  let quality = 0;
  let average = 0.02;
  let since = 0;
  const adapt = (dt: number): void => {
    average = lerp(average, dt, 0.08);
    since += dt;
    if (quality >= 2 || since < 2.5 || average < 0.045) return;
    quality++;
    since = 0;
    average = 0.02;
    sun.castShadow = false;
    renderer.setPixelRatio(quality === 1 ? 1 : 0.6);
    if (quality === 2) for (const x of extras) x.visible = false;
    resize();
  };

  const draw = (frames: CarFrame[], dt: number): void => {
    adapt(dt);
    const { sim } = live;
    const atGrid = sim.time < 1;
    for (const f of frames) {
      const c = cars.get(f.id)!;
      const g = c.model.group;
      g.visible = !f.out || f.parked;
      if (!g.visible) continue;
      let lane = f.position % 2 ? 1.1 : -1.1;
      if (f.pit !== null) { lane = PIT_SIDE; c.index = pitIndex(track, f.pit); }
      else if (f.parked) { lane = f.position % 2 ? 3 : -3; c.index = -(f.position * 8) / perPoint; }
      else if (atGrid) { lane = f.position % 2 ? 3.2 : -3.2; c.index = -(f.position * 8) / perPoint; }
      else {
        c.index = track.index(f.phase);
        if (f.gap > 0 && f.gap < 0.6) lane = f.position % 2 ? 3 : -3;
      }
      c.lane = Math.abs(lane - c.lane) > 15 ? lane : lerp(c.lane, lane, Math.min(1, dt * 1.8));
      setCar(g, c.index, c.lane);
      const spin = f.pit !== null || f.parked || atGrid ? 0 : (track.atIndex(c.index).speed / 3.6 / 0.36) * dt;
      for (const w of c.model.wheels) w.rotation.z -= spin;
    }
    const lead = frames.find((f) => !f.out && f.pit === null);
    safety.group.visible = sim.flag === 'sc' && lead !== undefined;
    if (safety.group.visible) setCar(safety.group, cars.get(lead!.id)!.index + 26 / perPoint, 0);

    const amount = sim.rain();
    const gloom = clamp(amount * 1.4 + sim.wetness * 0.3, 0, 1);
    sky.copy(blue).lerp(grey, gloom);
    fog.color.copy(sky);
    fog.far = lerp(3200, 900, gloom);
    sun.intensity = lerp(2.4, 0.5, gloom);
    asphalt.color.set('#3a3e41').lerp(new Color('#1d2123'), sim.wetness);
    asphalt.roughness = lerp(0.95, 0.32, sim.wetness);

    if (amount > 0.05) {
      const p = rainGeo.getAttribute('position') as Float32BufferAttribute;
      for (let i = 0; i < drops; i++) p.setY(i, (p.getY(i) - dt * 30 + 34) % 34);
      p.needsUpdate = true;
    }
    renderer.setScissorTest(true);
    for (const r of rigs) if (r.w > 0 && r.h > 0) shoot(r, lead?.id, amount, dt);
  };
  /** Kamerayı yerleştirir ve kendi penceresine çizer. */
  const shoot = (rig: Rig, leadId: string | undefined, amount: number, dt: number): void => {
    const { camera, orbit, target, look, eye } = rig;
    const id = eye.focus();
    const focus = cars.get(id)!;
    const shown = focus.model.group.visible ? focus : (cars.get(leadId ?? id) ?? focus);
    const g = shown.model.group;
    const heading = g.rotation.y;
    const fwd = new Vector3(Math.cos(heading), 0, -Math.sin(heading));
    const right = new Vector3(Math.sin(heading), 0, Math.cos(heading));
    const mode = eye.mode();
    const cut = mode !== rig.mode || id !== rig.lastFocus;
    rig.mode = mode;
    rig.lastFocus = id;
    orbit.enabled = mode === 'free';
    let fov = 50;
    const want = new Vector3();
    target.copy(g.position).setY(0.8);
    const attached = ['onboard', 'cockpit', 'nose', 'rear', 'side'].includes(mode);
    if (mode === 'free') {
      if (cut) camera.position.copy(g.position).addScaledVector(fwd, -22).add(new Vector3(0, 10, 0));
      else camera.position.add(target.clone().sub(orbit.target));
      orbit.target.copy(target);
      orbit.update();
    } else {
      if (mode === 'follow') { want.copy(g.position).addScaledVector(fwd, -11).setY(4); target.addScaledVector(fwd, 6); fov = 58; }
      else if (mode === 'onboard') { want.copy(g.position).addScaledVector(fwd, -1).setY(1.45); target.copy(g.position).addScaledVector(fwd, 20).setY(0.7); fov = 72; }
      else if (mode === 'cockpit') { want.copy(g.position).addScaledVector(fwd, 0.12).setY(0.86); target.copy(g.position).addScaledVector(fwd, 20).setY(0.75); fov = 78; }
      else if (mode === 'nose') { want.copy(g.position).addScaledVector(fwd, 2.9).setY(0.45); target.copy(g.position).addScaledVector(fwd, 20).setY(0.5); fov = 80; }
      else if (mode === 'rear') { want.copy(g.position).addScaledVector(fwd, -1.4).setY(1.3); target.copy(g.position).addScaledVector(fwd, -20).setY(0.6); fov = 68; }
      else if (mode === 'side') { want.copy(g.position).addScaledVector(right, 6).setY(1.3); fov = 52; }
      else if (mode === 'helicopter') { want.copy(g.position).addScaledVector(fwd, -60).setY(75); fov = 46; }
      else if (mode === 'pit') {
        const p = track.atIndex(from + 4);
        want.set(p.x - Math.sin(p.heading) * (PIT_SIDE - 3), 5, -(p.y + Math.cos(p.heading) * (PIT_SIDE - 3)));
        const q = track.atIndex((from + to) / 2);
        target.set(q.x - Math.sin(q.heading) * PIT_SIDE, 1, -(q.y + Math.cos(q.heading) * PIT_SIDE));
        fov = 42;
      } else {
        const spot = nearestSpot(shown.index);
        const side = spot % 2 ? 1 : -1;
        const p = track.atIndex(spots[spot]!);
        const d = street ? HALF + 3 : HALF + 13;
        want.set(p.x - Math.sin(p.heading) * d * side, mode === 'broadcast' ? 9 : 2.2, -(p.y + Math.cos(p.heading) * d * side));
        fov = clamp(2 * Math.atan((mode === 'broadcast' ? 15 : 9) / Math.max(12, want.distanceTo(g.position))) * 57.3, 6, 62);
      }
      const smooth = mode === 'follow' || mode === 'helicopter';
      camera.position.lerp(want, cut || !smooth || camera.position.distanceTo(want) > 160 ? 1 : Math.min(1, dt * 9));
      if (cut || attached || camera.position.distanceTo(look) > 2500) look.copy(target);
      else look.lerp(target, Math.min(1, dt * 12));
      camera.lookAt(look);
    }
    if (Math.abs(camera.fov - fov) > 0.2) {
      camera.fov = cut ? fov : lerp(camera.fov, fov, Math.min(1, dt * 6));
      camera.updateProjectionMatrix();
    }
    sun.target.position.copy(g.position);
    sun.position.copy(g.position).add(new Vector3(90, 150, 60));

    rain.visible = amount > 0.05;
    if (rain.visible) {
      rain.position.set(camera.position.x, camera.position.y - 12, camera.position.z);
      rainMat.opacity = 0.35 + amount * 0.5;
    }
    renderer.setViewport(rig.x, rig.y, rig.w, rig.h);
    renderer.setScissor(rig.x, rig.y, rig.w, rig.h);
    renderer.render(scene, camera);
  };
  queueMicrotask(resize);
  return {
    el, draw,
    dispose() {
      observer.disconnect();
      for (const d of disposables) d.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
