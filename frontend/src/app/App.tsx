import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import {
  ChevronDown,
  ClipboardList,
  Heart,
  LogIn,
  LogOut,
  Moon,
  ShieldCheck,
  ShoppingBag,
  Sun,
  User,
  UserCog,
} from 'lucide-react';
import { apiRequest, ApiClientError } from '../lib/api-client';
import type { CartView, SavedBuildItem } from '../lib/types';
import {
  buildUrlForPage,
  isAdminUrlPath,
  parseCurrentUrl,
  syncBrowserUrl,
} from '../lib/url-router';
import { useAppStore, type AuthUser, type PageTab } from '../stores/app-store';
import { AuthModal } from '../components/AuthModal';
import { ProfileModal } from '../components/ProfileModal';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { NotificationBell } from '../components/NotificationBell';
import { PolicyDialog } from '../components/PolicyDialog';
import { SiteFooter } from '../components/SiteFooter';
import { HomePage } from '../features/home/HomePage';

// Route-based Code Splitting (REQ-FE-06): HomePage stays eager for fast LCP
const StorefrontPage = lazy(() =>
  import('../features/storefront/StorefrontPage').then((m) => ({ default: m.StorefrontPage })),
);
const ConfiguratorPage = lazy(() =>
  import('../features/configurator/ConfiguratorPage').then((m) => ({ default: m.ConfiguratorPage })),
);
const WorkbenchPage = lazy(() =>
  import('../features/workbench/WorkbenchPage').then((m) => ({ default: m.WorkbenchPage })),
);
const ComparePage = lazy(() =>
  import('../features/comparison/ComparePage').then((m) => ({ default: m.ComparePage })),
);
const SavedBuildsPage = lazy(() =>
  import('../features/builds/SavedBuildsPage').then((m) => ({ default: m.SavedBuildsPage })),
);
const WishlistPage = lazy(() =>
  import('../features/wishlist/WishlistPage').then((m) => ({ default: m.WishlistPage })),
);
const CartCheckoutPage = lazy(() =>
  import('../features/commerce/CartCheckoutPage').then((m) => ({ default: m.CartCheckoutPage })),
);
const AdminPage = lazy(() =>
  import('../features/admin/AdminPage').then((m) => ({ default: m.AdminPage })),
);
const PreviewBenchmarkPage = lazy(() =>
  import('../features/preview/PreviewBenchmarkPage').then((m) => ({
    default: m.PreviewBenchmarkPage,
  })),
);

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1 } },
});

const STOREFRONT_TABS: Array<{ id: PageTab; label: string }> = [
  { id: 'home', label: 'Trang chủ' },
  { id: 'storefront', label: 'Gian hàng' },
  { id: 'configurator', label: 'Tư vấn cấu hình' },
  { id: 'workbench', label: 'Tự lắp thủ công' },
  { id: 'saved', label: 'Đã lưu' },
];

function PageFallback() {
  return (
    <div
      aria-busy="true"
      className="mx-auto max-w-[1440px] px-6 py-16 text-center text-[13px] text-muted-foreground lg:px-10"
    >
      Đang tải giao diện...
    </div>
  );
}

function AppShell() {
  const {
    theme,
    activePage,
    cartTab,
    deepLinkPartId,
    policyDialogTopic,
    token,
    user,
    toastMessage,
    toggleTheme,
    setActivePage,
    setCartTab,
    setPolicyDialogTopic,
    openOrdersPage,
    setAuthModalOpen,
    setProfileModalOpen,
    syncAuthUser,
    showToast,
    logout,
  } = useAppStore();

  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const userMenuRef = useRef<HTMLDivElement | null>(null);
  const urlInitializedRef = useRef(false);

  // Verify real user role & lock status from backend JWT (prevents forged localStorage role='ADMIN')
  const authVerifyQuery = useQuery({
    queryKey: ['auth-me-guard', token],
    queryFn: ({ signal }) => apiRequest<{ user?: AuthUser }>('/auth/me', { signal }),
    enabled: Boolean(token),
    retry: false,
    staleTime: 60_000,
  });

  useEffect(() => {
    const serverUser = authVerifyQuery.data?.user;
    if (serverUser?.id && (serverUser.role === 'USER' || serverUser.role === 'ADMIN')) {
      syncAuthUser(serverUser);
    }
  }, [authVerifyQuery.data, syncAuthUser]);

  useEffect(() => {
    if (
      authVerifyQuery.error instanceof ApiClientError &&
      (authVerifyQuery.error.statusCode === 401 ||
        authVerifyQuery.error.code === 'ACCOUNT_LOCKED' ||
        authVerifyQuery.error.code === 'USER_NOT_FOUND')
    ) {
      const wasAdminAttempt =
        activePage === 'admin' ||
        (typeof window !== 'undefined' && isAdminUrlPath(window.location.pathname));
      const isLocked = authVerifyQuery.error.code === 'ACCOUNT_LOCKED';
      logout();
      if (isLocked) {
        showToast('Tài khoản của bạn hiện đang bị tạm khóa. Vui lòng liên hệ quản trị viên.');
      } else if (wasAdminAttempt) {
        showToast('Phiên đăng nhập không hợp lệ hoặc đã hết hạn');
      }
    }
  }, [authVerifyQuery.error, activePage, logout, showToast]);

  // Two-way URL synchronization & Direct /admin URL Guard (including browser Back/Forward)
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const applyUrlToStore = () => {
      const parsed = parseCurrentUrl(window.location.pathname, window.location.search);
      const state = useAppStore.getState();

      if (parsed.isAdminPath) {
        if (state.user?.role === 'ADMIN' && state.token) {
          if (state.activePage !== 'admin') {
            state.setActivePage('admin');
          }
        } else {
          window.history.replaceState(null, '', '/');
          if (state.activePage === 'admin') {
            state.setActivePage('home');
          }
          state.showToast('Chỉ Quản trị viên mới có quyền truy cập trang Quản trị');
        }
        return;
      }

      if (parsed.cartTab && state.cartTab !== parsed.cartTab) {
        state.setCartTab(parsed.cartTab);
      }
      if (parsed.partId && state.deepLinkPartId !== parsed.partId) {
        state.setDeepLinkPartId(parsed.partId);
      }
      if (parsed.page !== 'home' && state.activePage !== parsed.page) {
        state.setActivePage(parsed.page);
      } else if (urlInitializedRef.current && parsed.page === 'home' && state.activePage !== 'home') {
        state.setActivePage('home');
      }
    };

    applyUrlToStore();
    urlInitializedRef.current = true;
    window.addEventListener('popstate', applyUrlToStore);
    return () => window.removeEventListener('popstate', applyUrlToStore);
  }, [user?.role, token]);

  // Keep browser URL synced whenever user navigates via UI tabs
  useEffect(() => {
    if (!urlInitializedRef.current) return;
    if (activePage === 'admin' && user?.role !== 'ADMIN') return;
    const nextUrl = buildUrlForPage(activePage, {
      cartTab,
      partId: activePage === 'storefront' ? deepLinkPartId : null,
    });
    syncBrowserUrl(nextUrl, false);
  }, [activePage, cartTab, deepLinkPartId, user?.role]);

  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false);
      }
    }
    if (userMenuOpen) {
      document.addEventListener('mousedown', handleOutsideClick);
      return () => document.removeEventListener('mousedown', handleOutsideClick);
    }
  }, [userMenuOpen]);

  useEffect(() => {
    if (activePage === 'admin' && user?.role !== 'ADMIN') {
      if (typeof window !== 'undefined' && isAdminUrlPath(window.location.pathname)) {
        window.history.replaceState(null, '', '/');
      }
      setActivePage('home');
    }
  }, [activePage, user?.role, setActivePage]);

  const isAdminSessionVerified =
    user?.role === 'ADMIN' &&
    Boolean(token) &&
    !authVerifyQuery.isPending &&
    !(authVerifyQuery.error instanceof ApiClientError && authVerifyQuery.error.statusCode === 401) &&
    (authVerifyQuery.data?.user ? authVerifyQuery.data.user.role === 'ADMIN' : true);

  const cartQuery = useQuery({
    queryKey: ['cart', user?.id ?? 'guest'],
    queryFn: ({ signal }) => apiRequest<CartView>('/cart', { signal }),
    staleTime: 10_000,
  });

  const savedQuery = useQuery({
    queryKey: ['saved-builds', user?.id],
    queryFn: ({ signal }) => apiRequest<{ items: SavedBuildItem[] }>('/builds/saved', { signal }),
    enabled: Boolean(user),
    staleTime: 15_000,
  });

  const savedCount = savedQuery.data?.items.length ?? 0;
  const cartCount = cartQuery.data?.items.reduce((sum, i) => sum + i.quantity, 0) ?? 0;

  const initials = user
    ? user.fullName
        .split(' ')
        .filter(Boolean)
        .slice(-2)
        .map((w) => w[0]?.toUpperCase() ?? '')
        .join('')
    : '';

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      {/* Direction A · Single Minimalist Top Navbar (Shared across Storefront, Studio & Admin) */}
      <header className="print-hide sticky top-0 z-30 border-b border-border bg-background/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-4 px-6 lg:px-10">
          <div className="flex min-w-0 items-center gap-8">
            <button
              type="button"
              onClick={() => setActivePage('home')}
              aria-label="Về Trang chủ SPC Hardware Studio"
              className="shrink-0 border-0 bg-transparent p-0 text-[16px] font-bold tracking-[-0.03em] text-foreground"
            >
              SPC.
            </button>

            <nav
              className="no-scrollbar flex items-center gap-6 overflow-x-auto text-[13px]"
              aria-label="Điều hướng cửa hàng"
            >
              {STOREFRONT_TABS.map((tab) => {
                const active =
                  activePage === tab.id || (tab.id === 'configurator' && activePage === 'compare');
                const badgeValue = tab.id === 'saved' ? savedCount : 0;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActivePage(tab.id)}
                    className={`shrink-0 border-0 bg-transparent p-0 font-medium whitespace-nowrap transition-colors ${
                      active ? 'text-foreground' : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    <span>{tab.label}</span>
                    {badgeValue > 0 && (
                      <span className="mono ml-1 text-[11px] text-muted-foreground">
                        ({badgeValue})
                      </span>
                    )}
                  </button>
                );
              })}

              {user?.role === 'ADMIN' && (
                <button
                  type="button"
                  onClick={() => setActivePage('admin')}
                  className={`shrink-0 border-0 bg-transparent p-0 font-medium whitespace-nowrap transition-colors ${
                    activePage === 'admin'
                      ? 'text-foreground'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  Quản trị
                </button>
              )}
            </nav>
          </div>

          <div className="flex shrink-0 items-center gap-2.5 text-[13px]">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
              title={theme === 'dark' ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-border bg-transparent text-muted-foreground transition-colors hover:border-foreground hover:text-foreground"
            >
              {theme === 'dark' ? <Sun size={14} aria-hidden="true" /> : <Moon size={14} aria-hidden="true" />}
            </button>

            <NotificationBell />

            <button
              type="button"
              onClick={() => {
                setCartTab('cart');
                setActivePage('cart');
              }}
              aria-label={`Giỏ hàng (${cartCount})`}
              className={`inline-flex h-8 items-center gap-1.5 rounded-full border border-border px-3 font-medium transition-colors ${
                activePage === 'cart'
                  ? 'bg-secondary text-foreground'
                  : 'bg-transparent text-foreground hover:bg-secondary'
              }`}
            >
              <ShoppingBag size={14} strokeWidth={1.75} aria-hidden="true" />
              <span>Giỏ hàng</span>
              <span className="mono text-xs font-semibold">({cartCount})</span>
            </button>

            <div className="relative" ref={userMenuRef}>
              <button
                type="button"
                onClick={() => setUserMenuOpen((o) => !o)}
                aria-label="Tài khoản"
                aria-expanded={userMenuOpen}
                className={
                  user
                    ? 'inline-flex h-8 items-center gap-2 rounded-full border border-border bg-secondary py-1 pr-2.5 pl-1 text-[12.5px] font-medium text-foreground transition-colors hover:border-foreground'
                    : 'inline-flex h-8 w-8 items-center justify-center rounded-full border border-border bg-transparent text-foreground transition-colors hover:border-foreground hover:bg-secondary'
                }
              >
                {user ? (
                  <>
                    <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-primary text-[11px] font-semibold text-primary-foreground">
                      {initials}
                    </span>
                    <span className="hidden max-w-[120px] truncate sm:inline">{user.fullName}</span>
                    <ChevronDown size={13} className="text-muted-foreground" />
                  </>
                ) : (
                  <User size={14} aria-hidden="true" />
                )}
              </button>

              {userMenuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 z-50 mt-2 w-60 rounded-xl border border-border bg-popover p-1.5 text-popover-foreground shadow-[var(--shadow-md)]"
                >
                  {user ? (
                    <>
                      <div className="border-b border-border px-3 py-2 text-[12px]">
                        <div className="truncate font-semibold text-foreground">{user.fullName}</div>
                        <div className="code-mono truncate text-[11px] text-muted-foreground">
                          {user.email}
                        </div>
                      </div>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setUserMenuOpen(false);
                          setProfileModalOpen(true);
                        }}
                        className="mt-1 flex w-full items-center gap-2 rounded-lg border-0 bg-transparent px-3 py-2 text-left text-[12.5px] text-foreground hover:bg-secondary"
                      >
                        <UserCog size={14} />
                        <span>Thông tin tài khoản &amp; Địa chỉ</span>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setUserMenuOpen(false);
                          setActivePage('wishlist');
                        }}
                        className="flex w-full items-center gap-2 rounded-lg border-0 bg-transparent px-3 py-2 text-left text-[12.5px] text-foreground hover:bg-secondary"
                      >
                        <Heart size={14} />
                        <span>Sản phẩm yêu thích</span>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setUserMenuOpen(false);
                          openOrdersPage();
                        }}
                        className="flex w-full items-center gap-2 rounded-lg border-0 bg-transparent px-3 py-2 text-left text-[12.5px] text-foreground hover:bg-secondary"
                      >
                        <ClipboardList size={14} />
                        <span>Đơn hàng của tôi</span>
                      </button>
                      {user.role === 'ADMIN' && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setUserMenuOpen(false);
                            setActivePage('admin');
                          }}
                          className="flex w-full items-center gap-2 rounded-lg border-0 bg-transparent px-3 py-2 text-left text-[12.5px] font-medium text-foreground hover:bg-secondary"
                        >
                          <ShieldCheck size={14} />
                          <span>Khu vực Quản trị</span>
                        </button>
                      )}
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setUserMenuOpen(false);
                          logout();
                        }}
                        className="mt-1 flex w-full items-center gap-2 rounded-lg border-0 border-t border-border bg-transparent px-3 py-2 text-left text-[12.5px] text-[var(--err)] hover:bg-[var(--err-soft)]"
                      >
                        <LogOut size={14} />
                        <span>Đăng xuất</span>
                      </button>
                    </>
                  ) : (
                    <div className="p-1.5">
                      <div className="mb-2 px-1.5 text-[11.5px] text-muted-foreground">
                        Đăng nhập để lưu cấu hình, đặt hàng và theo dõi tiến độ lắp ráp.
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setUserMenuOpen(false);
                          setAuthModalOpen(true);
                        }}
                        className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-full border-0 bg-primary text-[12.5px] font-semibold text-primary-foreground transition-opacity hover:opacity-90"
                      >
                        <LogIn size={13} aria-hidden="true" />
                        <span>Đăng nhập / Đăng ký</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      <main className="w-full min-w-0 flex-1">
        <ErrorBoundary key={activePage} scopeLabel="khu vực này">
          <Suspense fallback={<PageFallback />}>
            {(activePage === 'home' || (activePage === 'admin' && user?.role !== 'ADMIN')) && <HomePage />}
            {activePage === 'storefront' && <StorefrontPage />}
            {activePage === 'configurator' && <ConfiguratorPage />}
            {activePage === 'workbench' && <WorkbenchPage />}
            {activePage === 'compare' && <ComparePage />}
            {activePage === 'saved' && <SavedBuildsPage />}
            {activePage === 'wishlist' && <WishlistPage />}
            {activePage === 'cart' && <CartCheckoutPage />}
            {activePage === 'admin' &&
              user?.role === 'ADMIN' &&
              (isAdminSessionVerified ? (
                <AdminPage />
              ) : (
                <div className="mx-auto max-w-md px-6 py-16 text-center text-sm text-muted-foreground">
                  Đang xác thực quyền Quản trị viên...
                </div>
              ))}
          </Suspense>
        </ErrorBoundary>
      </main>

      <SiteFooter onOpenPolicy={setPolicyDialogTopic} />

      <PolicyDialog
        topic={policyDialogTopic}
        onClose={() => setPolicyDialogTopic(null)}
        onSwitchTopic={setPolicyDialogTopic}
      />

      <AuthModal />
      <ProfileModal />

      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="print-hide fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-full bg-primary px-4 py-2 text-xs font-medium text-primary-foreground shadow-lg"
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
}

export function App() {
  const isDevPreview =
    typeof window !== 'undefined' && window.location.pathname.startsWith('/_preview');

  if (isDevPreview) {
    return (
      <QueryClientProvider client={queryClient}>
        <ErrorBoundary scopeLabel="giao diện xem trước">
          <Suspense fallback={<PageFallback />}>
            <PreviewBenchmarkPage />
          </Suspense>
        </ErrorBoundary>
      </QueryClientProvider>
    );
  }

  return (
    <QueryClientProvider client={queryClient}>
      <AppShell />
    </QueryClientProvider>
  );
}

export default App;
