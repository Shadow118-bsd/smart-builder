import { useEffect, useRef, useState } from 'react';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import {
  ChevronDown,
  ClipboardList,
  LogIn,
  LogOut,
  Moon,
  ShieldCheck,
  ShoppingBag,
  Sun,
  User,
  UserCog,
} from 'lucide-react';
import { apiRequest } from '../lib/api-client';
import type { CartView, SavedBuildItem } from '../lib/types';
import { useAppStore, type PageTab } from '../stores/app-store';
import { AuthModal } from '../components/AuthModal';
import { ProfileModal } from '../components/ProfileModal';
import { HomePage } from '../features/home/HomePage';
import { StorefrontPage } from '../features/storefront/StorefrontPage';
import { ConfiguratorPage } from '../features/configurator/ConfiguratorPage';
import { WorkbenchPage } from '../features/workbench/WorkbenchPage';
import { ComparePage } from '../features/comparison/ComparePage';
import { SavedBuildsPage } from '../features/builds/SavedBuildsPage';
import { CartCheckoutPage } from '../features/commerce/CartCheckoutPage';
import { AdminPage } from '../features/admin/AdminPage';
import { PreviewBenchmarkPage } from '../features/preview/PreviewBenchmarkPage';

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

function AppShell() {
  const {
    theme,
    activePage,
    user,
    toastMessage,
    toggleTheme,
    setActivePage,
    setCartTab,
    openOrdersPage,
    setAuthModalOpen,
    setProfileModalOpen,
    logout,
  } = useAppStore();

  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const userMenuRef = useRef<HTMLDivElement | null>(null);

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
      <header className="sticky top-0 z-30 border-b border-border bg-background/95 backdrop-blur-md">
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
                        <span>Thông tin tài khoản</span>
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
        {activePage === 'home' && <HomePage />}
        {activePage === 'storefront' && <StorefrontPage />}
        {activePage === 'configurator' && <ConfiguratorPage />}
        {activePage === 'workbench' && <WorkbenchPage />}
        {activePage === 'compare' && <ComparePage />}
        {activePage === 'saved' && <SavedBuildsPage />}
        {activePage === 'cart' && <CartCheckoutPage />}
        {activePage === 'admin' && <AdminPage />}
      </main>

      <AuthModal />
      <ProfileModal />

      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-full bg-primary px-4 py-2 text-xs font-medium text-primary-foreground shadow-lg"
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
        <PreviewBenchmarkPage />
      </QueryClientProvider>
    );
  }

  return (
    <QueryClientProvider client={queryClient}>
      <AppShell />
    </QueryClientProvider>
  );
}
