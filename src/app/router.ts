export const ROUTES = [
  'menu', 'new', 'scenarios', 'saves', 'settings', 'about',
  'career/hq', 'career/inbox', 'career/calendar', 'career/testing', 'career/weekend', 'career/race', 'career/standings',
  'career/press', 'career/drivers', 'career/staff', 'career/market', 'career/person', 'career/talk', 'career/rivals',
  'career/car', 'career/facilities', 'career/finance', 'career/sponsors', 'career/board',
  'career/team', 'career/design', 'career/rules', 'career/sandbox', 'career/saves', 'career/settings',
] as const;
export type Route = (typeof ROUTES)[number];

export const isCareerRoute = (r: Route): boolean => r.startsWith('career/');
export const hrefOf = (r: Route, param?: string): string => (r === 'menu' ? '#/' : `#/${r}${param ? `/${encodeURIComponent(param)}` : ''}`);

const parts = (): string[] => location.hash.replace(/^#\/?/, '').replace(/\/$/, '').split('/');

export function currentRoute(): Route | null {
  const p = parts();
  const path = p[0] === 'career' ? p.slice(0, 2).join('/') : p.join('/');
  if (path === '') return 'menu';
  return (ROUTES as readonly string[]).includes(path) ? (path as Route) : null;
}
/** career/person/p12 → 'p12' */
export function routeParam(): string {
  try {
    return decodeURIComponent(parts()[2] ?? '');
  } catch {
    return '';
  }
}

export function go(route: Route, param?: string): void {
  location.hash = hrefOf(route, param);
}
