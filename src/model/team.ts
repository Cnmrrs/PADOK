import type { IsoDate } from '../core/date';
import type { MsgKey } from '../i18n/keys';
import type { DecalLayer, TeamKit } from './design';
import type { Car, Facility, FacilityId, Project, Sponsor, SponsorOffer, Strategy } from './world';

export interface TeamIdentity {
  name: string;
  /** Zamanlama ekranlarında kullanılan 3 karakterlik kod. */
  code: string;
  /** ISO 3166-1 alpha-2 */
  nationality: string;
  headquarters: string;
  primaryColor: string;
  secondaryColor: string;
}

export interface Team extends TeamIdentity {
  id: string;
  isPlayer: boolean;
  real: boolean;
  /** 0-100 */
  reputation: number;
  car: Car;
  projects: Project[];
  facilities: Record<FacilityId, Facility>;
  sponsors: Sponsor[];
  sponsorOffers: SponsorOffer[];
  strategy: Strategy;
  /** Denetimden gelen geçici geliştirme cezası bu tarihe kadar sürer. */
  developmentPenaltyUntil?: IsoDate;
  /** Yıl → silinen puan */
  pointsDeduction: Record<string, number>;
  design: TeamDesign;
}

export const LIVERY_PATTERNS = ['solid', 'stripe', 'split', 'chevron', 'fade', 'blocks'] as const;
export type LiveryPattern = (typeof LIVERY_PATTERNS)[number];
export const FINISHES = ['gloss', 'matte', 'metallic', 'carbon'] as const;
export type Finish = (typeof FINISHES)[number];
export const LOGO_SHAPES = ['shield', 'circle', 'hexagon', 'diamond', 'bar'] as const;
export type LogoShape = (typeof LOGO_SHAPES)[number];
export const LOGO_SYMBOLS = ['none', 'crescent', 'star', 'bolt', 'wing', 'flag'] as const;
export type LogoSymbol = (typeof LOGO_SYMBOLS)[number];

/** Yalnızca görünüm. Performans hesabına hiçbir yerden girmez. */
export interface TeamDesign {
  pattern: LiveryPattern;
  finish: Finish;
  accent: string;
  logoShape: LogoShape;
  logoSymbol: LogoSymbol;
  logoText: string;
  /** Tulum, kask, garaj ve merkez. Yoksa takım renklerinden türetilir. */
  kit?: TeamKit;
  /** Aracın yanlarındaki serbest parçalar */
  layers?: DecalLayer[];
}

export const TEAM_NAME_MAX = 32;
export const HQ_MAX = 40;
export const HEX_COLOR = /^#[0-9a-f]{6}$/i;
const CODE = /^[A-ZÇĞİÖŞÜ0-9]{3}$/;

export type IdentityErrors = Partial<Record<keyof TeamIdentity, MsgKey>>;

export function normalizeIdentity(raw: TeamIdentity): TeamIdentity {
  const tidy = (s: string) => s.trim().replace(/\s+/g, ' ');
  return {
    name: tidy(raw.name),
    code: raw.code.trim().toLocaleUpperCase('tr'),
    nationality: raw.nationality.trim().toUpperCase(),
    headquarters: tidy(raw.headquarters),
    primaryColor: raw.primaryColor.trim().toLowerCase(),
    secondaryColor: raw.secondaryColor.trim().toLowerCase(),
  };
}

export function validateIdentity(t: TeamIdentity): IdentityErrors {
  const errors: IdentityErrors = {};
  if (t.name.length < 2 || t.name.length > TEAM_NAME_MAX) errors.name = 'error.teamName';
  if (!CODE.test(t.code)) errors.code = 'error.teamCode';
  if (!/^[A-Z]{2}$/.test(t.nationality)) errors.nationality = 'error.nationality';
  if (t.headquarters.length < 2 || t.headquarters.length > HQ_MAX) errors.headquarters = 'error.hq';
  if (!HEX_COLOR.test(t.primaryColor)) errors.primaryColor = 'error.color';
  if (!HEX_COLOR.test(t.secondaryColor)) errors.secondaryColor = 'error.color';
  else if (t.primaryColor === t.secondaryColor) errors.secondaryColor = 'error.sameColor';
  return errors;
}
