import type { PageTab } from '../stores/app-store';

export interface ParsedRouteState {
  page: PageTab;
  cartTab?: 'cart' | 'orders';
  partId?: string | null;
  buildId?: string | null;
  isAdminPath: boolean;
}

const PATH_TO_PAGE: Record<string, { page: PageTab; cartTab?: 'cart' | 'orders' }> = {
  '/': { page: 'home' },
  '/storefront': { page: 'storefront' },
  '/catalog': { page: 'storefront' },
  '/configurator': { page: 'configurator' },
  '/workbench': { page: 'workbench' },
  '/compare': { page: 'compare' },
  '/saved': { page: 'saved' },
  '/wishlist': { page: 'wishlist' },
  '/cart': { page: 'cart', cartTab: 'cart' },
  '/orders': { page: 'cart', cartTab: 'orders' },
  '/admin': { page: 'admin' },
};

export function isAdminUrlPath(pathname: string): boolean {
  return /^\/admin(\/|$)/i.test(pathname);
}

export function parseCurrentUrl(
  pathname = typeof window !== 'undefined' ? window.location.pathname : '/',
  search = typeof window !== 'undefined' ? window.location.search : '',
): ParsedRouteState {
  const cleanPath = pathname.replace(/\/+$/, '') || '/';
  const lower = cleanPath.toLowerCase();
  const params = new URLSearchParams(search);
  const partId = params.get('part');
  const buildId = params.get('build');

  if (isAdminUrlPath(lower)) {
    return { page: 'admin', isAdminPath: true };
  }

  const matched = PATH_TO_PAGE[lower];
  if (matched) {
    return {
      page: matched.page,
      cartTab: matched.cartTab,
      partId,
      buildId,
      isAdminPath: false,
    };
  }

  return {
    page: 'home',
    partId,
    buildId,
    isAdminPath: false,
  };
}

export function buildUrlForPage(
  page: PageTab,
  options: { cartTab?: 'cart' | 'orders'; partId?: string | null; buildId?: string | null } = {},
): string {
  let base = '/';
  switch (page) {
    case 'home':
      base = '/';
      break;
    case 'storefront':
      base = '/storefront';
      break;
    case 'configurator':
      base = '/configurator';
      break;
    case 'workbench':
      base = '/workbench';
      break;
    case 'compare':
      base = '/compare';
      break;
    case 'saved':
      base = '/saved';
      break;
    case 'wishlist':
      base = '/wishlist';
      break;
    case 'cart':
      base = options.cartTab === 'orders' ? '/orders' : '/cart';
      break;
    case 'admin':
      base = '/admin';
      break;
  }

  const params = new URLSearchParams();
  if (page === 'storefront' && options.partId) {
    params.set('part', options.partId);
  }
  if (page === 'configurator' && options.buildId) {
    params.set('build', options.buildId);
  }
  const qs = params.toString();
  return qs ? `${base}?${qs}` : base;
}

export function syncBrowserUrl(url: string, replace = false): void {
  if (typeof window === 'undefined') return;
  const metaEnv = (import.meta as unknown as { env?: { MODE?: string } }).env;
  if (metaEnv?.MODE === 'test') return;
  if (window.location.pathname.startsWith('/_preview')) return;
  const current = `${window.location.pathname}${window.location.search}`;
  if (current === url) return;
  if (replace) {
    window.history.replaceState(null, '', url);
  } else {
    window.history.pushState(null, '', url);
  }
}
