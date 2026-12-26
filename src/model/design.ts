import { FINISHES, HEX_COLOR, LIVERY_PATTERNS, LOGO_SHAPES, LOGO_SYMBOLS, type Team, type TeamDesign } from './team';

/* Tulum, kask, garaj, merkez ve araç üstü katmanlar. Hiçbiri hıza etki etmez. */

export const HELMET_PATTERNS = ['plain', 'band', 'halves', 'crown', 'rays'] as const;
export type HelmetPattern = (typeof HELMET_PATTERNS)[number];
export interface Helmet { base: string; accent: string; visor: string; pattern: HelmetPattern }

export const SUIT_PATTERNS = ['plain', 'sleeves', 'sides', 'chest', 'sash'] as const;
export type SuitPattern = (typeof SUIT_PATTERNS)[number];
export interface Suit { base: string; accent: string; trim: string; pattern: SuitPattern }

export interface GarageLook { wall: string; floor: string; light: string }
export interface HqLook { facade: string; trim: string }

export interface TeamKit {
  suit: Suit;
  helmet: Helmet;
  garage: GarageLook;
  hq: HqLook;
  /** Kendi kaskını takan pilotlar; olmayanlar takım kaskını takar. */
  driverHelmets?: Record<string, Helmet>;
}

export const LAYER_KINDS = ['text', 'number', 'logo', 'image', 'bar', 'circle', 'star'] as const;
export type LayerKind = (typeof LAYER_KINDS)[number];
/** Aracın yan yüzüne konan serbest parça. Konum yüzde, boy santimetre. */
export interface DecalLayer { id: string; kind: LayerKind; x: number; y: number; size: number; turn: number; color: string; text?: string; image?: string }

export const MAX_LAYERS = 12;
export const MAX_IMAGES = 3;
export const MAX_IMAGE_CHARS = 120_000;
export const LAYER_TEXT_MAX = 16;
export const LOGO_TEXT_MAX = 6;
export const DESIGN_NAME_MAX = 40;

/** Stüdyonun üzerinde çalıştığı bütün görünüm: takım renkleri ve tasarım birlikte. */
export interface Look extends TeamDesign { primary: string; secondary: string }

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);
const hex = (v: unknown): string | null => (typeof v === 'string' && HEX_COLOR.test(v) ? v.toLowerCase() : null);
const oneOf = <T extends string>(list: readonly T[], v: unknown): T | null => (list.includes(v as T) ? (v as T) : null);
const within = (v: unknown, min: number, max: number): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? Math.round(v * 10) / 10 : null);

function cleanHelmet(v: unknown): Helmet | null {
  if (!isRec(v)) return null;
  const [base, accent, visor, pattern] = [hex(v.base), hex(v.accent), hex(v.visor), oneOf(HELMET_PATTERNS, v.pattern)];
  return base && accent && visor && pattern ? { base, accent, visor, pattern } : null;
}

function cleanKit(v: unknown): TeamKit | null {
  if (!isRec(v) || !isRec(v.suit) || !isRec(v.garage) || !isRec(v.hq)) return null;
  const helmet = cleanHelmet(v.helmet);
  const [base, accent, trim, pattern] = [hex(v.suit.base), hex(v.suit.accent), hex(v.suit.trim), oneOf(SUIT_PATTERNS, v.suit.pattern)];
  const [wall, floor, light] = [hex(v.garage.wall), hex(v.garage.floor), hex(v.garage.light)];
  const [facade, edge] = [hex(v.hq.facade), hex(v.hq.trim)];
  if (!helmet || !base || !accent || !trim || !pattern || !wall || !floor || !light || !facade || !edge) return null;
  const kit: TeamKit = { suit: { base, accent, trim, pattern }, helmet, garage: { wall, floor, light }, hq: { facade, trim: edge } };
  if (v.driverHelmets !== undefined) {
    if (!isRec(v.driverHelmets)) return null;
    const own: Record<string, Helmet> = {};
    for (const [id, raw] of Object.entries(v.driverHelmets)) {
      const x = cleanHelmet(raw);
      if (!x) return null;
      own[id] = x;
    }
    if (Object.keys(own).length > 0) kit.driverHelmets = own;
  }
  return kit;
}

/** Yalnızca nokta tabanlı resimler; SVG içinde kod taşıyabildiği için alınmaz. */
const IMAGE = /^data:image\/(?:png|webp|jpeg);base64,[A-Za-z0-9+/]+=*$/;

function cleanLayer(v: unknown): DecalLayer | null {
  if (!isRec(v) || typeof v.id !== 'string' || !/^[\w-]{1,24}$/.test(v.id)) return null;
  const [kind, color] = [oneOf(LAYER_KINDS, v.kind), hex(v.color)];
  const [x, y, size, turn] = [within(v.x, 0, 100), within(v.y, 0, 100), within(v.size, 3, 80), within(v.turn, -180, 180)];
  if (!kind || !color || x === null || y === null || size === null || turn === null) return null;
  const out: DecalLayer = { id: v.id, kind, x, y, size, turn, color };
  if (kind === 'text') {
    if (typeof v.text !== 'string') return null;
    out.text = v.text.slice(0, LAYER_TEXT_MAX);
  }
  if (kind === 'image') {
    if (typeof v.image !== 'string' || v.image.length > MAX_IMAGE_CHARS || !IMAGE.test(v.image)) return null;
    out.image = v.image;
  }
  return out;
}

/** Bilinmeyen alanları atar, geçersiz bir değer varsa null döner. */
export function cleanDesign(v: unknown): TeamDesign | null {
  if (!isRec(v)) return null;
  const [pattern, finish, accent, logoShape, logoSymbol] = [oneOf(LIVERY_PATTERNS, v.pattern), oneOf(FINISHES, v.finish), hex(v.accent), oneOf(LOGO_SHAPES, v.logoShape), oneOf(LOGO_SYMBOLS, v.logoSymbol)];
  if (!pattern || !finish || !accent || !logoShape || !logoSymbol || typeof v.logoText !== 'string') return null;
  const out: TeamDesign = { pattern, finish, accent, logoShape, logoSymbol, logoText: v.logoText.trim().slice(0, LOGO_TEXT_MAX) };
  if (v.kit !== undefined) {
    const kit = cleanKit(v.kit);
    if (!kit) return null;
    out.kit = kit;
  }
  if (v.layers !== undefined) {
    if (!Array.isArray(v.layers) || v.layers.length > MAX_LAYERS) return null;
    const layers = v.layers.map(cleanLayer);
    if (layers.some((l) => !l) || layers.filter((l) => l!.kind === 'image').length > MAX_IMAGES || new Set(layers.map((l) => l!.id)).size !== layers.length) return null;
    if (layers.length > 0) out.layers = layers as DecalLayer[];
  }
  return out;
}

export function cleanLook(v: unknown): Look | null {
  const design = cleanDesign(v);
  if (!design || !isRec(v)) return null;
  const [primary, secondary] = [hex(v.primary), hex(v.secondary)];
  return primary && secondary && primary !== secondary ? { ...design, primary, secondary } : null;
}

export const defaultKit = (primary: string, secondary: string, accent: string): TeamKit => ({
  suit: { base: primary, accent: secondary, trim: accent, pattern: 'sides' },
  helmet: { base: accent, accent: secondary, visor: '#1b2226', pattern: 'band' },
  garage: { wall: '#d5dadb', floor: '#4b5357', light: '#ffffff' },
  hq: { facade: '#c9cfd1', trim: primary },
});
export const kitOf = (t: Pick<Team, 'primaryColor' | 'secondaryColor' | 'design'>): TeamKit => t.design.kit ?? defaultKit(t.primaryColor, t.secondaryColor, t.design.accent);
export const helmetOf = (kit: TeamKit, personId: string): Helmet => kit.driverHelmets?.[personId] ?? kit.helmet;
export const lookOf = (t: Pick<Team, 'primaryColor' | 'secondaryColor' | 'design'>): Look => ({ ...structuredClone(t.design), kit: structuredClone(kitOf(t)), primary: t.primaryColor, secondary: t.secondaryColor });

/** Pilotlara özel kasklar kişiye bağlıdır; kitaplığa ve dosyaya girmez. */
export function shareable(look: Look): Look {
  const out = structuredClone(look);
  if (out.kit) delete out.kit.driverHelmets;
  return out;
}

export interface DesignFile { app: 'padok-design'; version: 1; name: string; look: Look }
export const designFile = (name: string, look: Look): string => JSON.stringify({ app: 'padok-design', version: 1, name, look: shareable(look) } satisfies DesignFile);
export function parseDesignFile(text: string): { name: string; look: Look } | null {
  try {
    const raw: unknown = JSON.parse(text);
    if (!isRec(raw) || raw.app !== 'padok-design' || raw.version !== 1 || typeof raw.name !== 'string') return null;
    const look = cleanLook(raw.look);
    return look ? { name: raw.name.trim().slice(0, DESIGN_NAME_MAX) || 'Tasarım', look: shareable(look) } : null;
  } catch {
    return null;
  }
}
