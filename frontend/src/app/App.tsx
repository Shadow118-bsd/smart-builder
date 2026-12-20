import { useEffect, useRef, useState } from 'react';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import {
  Store,
  ShieldCheck,
  PanelLeftClose,
  PanelLeftOpen,
  ArrowLeft,
  LayoutDashboard,
  LogIn,
  LogOut,
  Package,
  ClipboardList,
  Sun,
  Moon,
  Menu,
  ShoppingCart,
  User,
  UserCog,
} from 'lucide-react';
import { apiRequest } from '../lib/api-client';
import type { CartView, OrderView, SavedBuildItem } from '../lib/types';
import { useAppStore, type PageTab } from '../stores/app-store';
import { AuthModal } from '../components/AuthModal';
import { ProfileModal } from '../components/ProfileModal';
import { BrandMark, UserAvatar } from '../components/BrandMark';
import { HomePage } from '../features/home/HomePage';
import { StorefrontPage } from '../features/storefront/StorefrontPage';
import { ConfiguratorPage } from '../features/configurator/ConfiguratorPage';
import { WorkbenchPage } from '../features/workbench/WorkbenchPage';
import { UpgradePage } from '../features/upgrade/UpgradePage';
import { ComparePage } from '../features/comparison/ComparePage';
import { SavedBuildsPage } from '../features/builds/SavedBuildsPage';
import { CartCheckoutPage } from '../features/commerce/CartCheckoutPage';
import { AdminPage } from '../features/admin/AdminPage';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1 } },
});

const STOREFRONT_TABS: Array<{ id: PageTab; label: string }> = [
  { id: 'home', label: 'Trang chủ' },
  { id: 'storefront', label: 'Gian hàng' },
  { id: 'configurator', label: 'Tư vấn cấu hình' },
  { id: 'workbench', label: 'Tự lắp thủ công' },
  { id: 'upgrade', label: 'Nâng cấp PC' },
  { id: 'saved', label: 'Đã lưu' },
];

function AppShell() {
  const {
    theme,
    activePage,
    adminSection,
    sidebarCollapsed,
    user,
    toastMessage,
    toggleTheme,
    setActivePage,
    setCartTab,
    openOrdersPage,
    setAdminSection,
    toggleSidebar,
    setAuthModalOpen,
    setProfileModalOpen,
    logout,
  } = useAppStore();

  const [mobileAdminNavOpen, setMobileAdminNavOpen] = useState(false);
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

  const adminOrdersQuery = useQuery({
    queryKey: ['admin-orders'],
    queryFn: ({ signal }) => apiRequest<{ items: OrderView[] }>('/orders', { signal }),
    enabled: user?.role === 'ADMIN',
    staleTime: 15_000,
  });

  const pendingOrdersCount =
    adminOrdersQuery.data?.items.filter((o) => o.orderStatus === 'PENDING_CONFIRMATION').length ?? 0;

  const savedCount = savedQuery.data?.items.length ?? 0;
  const cartCount = cartQuery.data?.items.reduce((sum, i) => sum + i.quantity, 0) ?? 0;
  const isAdminSurface = activePage === 'admin';
  const isFullBleedPage = activePage === 'home' || activePage === 'storefront';

  function renderMainContent() {
    return (
      <>
        {activePage === 'home' && <HomePage />}
        {activePage === 'storefront' && <StorefrontPage />}
        {activePage === 'configurator' && <ConfiguratorPage />}
        {activePage === 'workbench' && <WorkbenchPage />}
        {activePage === 'upgrade' && <UpgradePage />}
        {activePage === 'compare' && <ComparePage />}
        {activePage === 'saved' && <SavedBuildsPage />}
        {activePage === 'cart' && <CartCheckoutPage />}
        {activePage === 'admin' && <AdminPage />}
      </>
    );
  }

  function renderAdminNavItems(onPicked?: () => void) {
    return (
      <>
        <div className="px-2.5 pt-2 pb-1 text-xs font-medium text-muted-foreground">
          Quản trị cửa hàng
        </div>
        <button
          type="button"
          className={`flex h-9 w-full items-center justify-between gap-2 rounded-lg px-2.5 text-[13px] font-medium transition-colors ${
            adminSection === 'overview'
              ? 'border-l-2 border-primary bg-secondary font-semibold text-foreground'
              : 'text-muted-foreground hover:bg-secondary hover:text-foreground'
          }`}
          onClick={() => {
            setActivePage('admin');
            setAdminSection('overview');
            onPicked?.();
          }}
        >
          <span className="flex items-center gap-2.5">
            <LayoutDashboard size={16} aria-hidden="true" />
            <span className={sidebarCollapsed && !onPicked ? 'hidden' : ''}>Tổng quan</span>
          </span>
        </button>
        <button
          type="button"
          className={`mt-1 flex h-9 w-full items-center justify-between gap-2 rounded-lg px-2.5 text-[13px] font-medium transition-colors ${
            adminSection === 'inventory'
              ? 'border-l-2 border-primary bg-secondary font-semibold text-foreground'
              : 'text-muted-foreground hover:bg-secondary hover:text-foreground'
          }`}
          onClick={() => {
            setActivePage('admin');
            setAdminSection('inventory');
            onPicked?.();
          }}
        >
          <span className="flex items-center gap-2.5">
            <Package size={16} aria-hidden="true" />
            <span className={sidebarCollapsed && !onPicked ? 'hidden' : ''}>Kho linh kiện</span>
          </span>
        </button>
        <button
          type="button"
          className={`mt-1 flex h-9 w-full items-center justify-between gap-2 rounded-lg px-2.5 text-[13px] font-medium transition-colors ${
            adminSection === 'orders'
              ? 'border-l-2 border-primary bg-secondary font-semibold text-foreground'
              : 'text-muted-foreground hover:bg-secondary hover:text-foreground'
          }`}
          onClick={() => {
            setActivePage('admin');
            setAdminSection('orders');
            onPicked?.();
          }}
        >
          <span className="flex items-center gap-2.5">
            <ClipboardList size={16} aria-hidden="true" />
            <span className={sidebarCollapsed && !onPicked ? 'hidden' : ''}>Đơn hàng</span>
          </span>
          {pendingOrdersCount > 0 && (!sidebarCollapsed || onPicked) && (
            <span className="mono rounded-md bg-primary px-1.5 py-0.5 text-[11px] font-semibold text-primary-foreground">
              {pendingOrdersCount}
            </span>
          )}
        </button>

        <div className="mt-4 px-2.5 pt-2 pb-1 text-xs font-medium text-muted-foreground">
          Cửa hàng
        </div>
        <button
          type="button"
          className="flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
          onClick={() => {
            setActivePage('storefront');
            onPicked?.();
          }}
        >
          <ArrowLeft size={16} aria-hidden="true" />
          <span className={sidebarCollapsed && !onPicked ? 'hidden' : ''}>Về Gian hàng</span>
        </button>
      </>
    );
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      {isAdminSurface ? (
        /* Surface 3: Admin Backoffice Sidebar Shell */
        <div
          className={`grid min-h-screen ${
            sidebarCollapsed
              ? 'md:grid-cols-[72px_minmax(0,1fr)]'
              : 'md:grid-cols-[240px_minmax(0,1fr)]'
          }`}
        >
          <aside
            className="sticky top-0 hidden h-screen flex-col justify-between border-r border-border/60 bg-transparent p-3 md:flex"
            aria-label="Điều hướng quản trị"
          >
            <div>
              <div className="mb-3 flex items-center justify-between gap-2 border-b border-border pb-3">
                <div className="flex items-center gap-2">
                  <BrandMark showWordmark={false} className="h-8 w-8" />
                  {!sidebarCollapsed && (
                    <span className="text-sm font-semibold text-foreground">SPC Admin</span>
                  )}
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  onClick={toggleSidebar}
                  aria-label={sidebarCollapsed ? 'Mở rộng thanh bên' : 'Thu gọn thanh bên'}
                >
                  {sidebarCollapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
                </Button>
              </div>
              {renderAdminNavItems()}
            </div>

            <div className="border-t border-border pt-3">
              {user ? (
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <UserAvatar fullName={user.fullName} role={user.role} size="sm" />
                    {!sidebarCollapsed && (
                      <div className="min-w-0">
                        <div className="truncate text-xs font-medium text-foreground">{user.fullName}</div>
                        <div className="text-[11px] text-muted-foreground">
                          {user.role === 'ADMIN' ? 'Quản trị viên' : 'Khách hàng'}
                        </div>
                      </div>
                    )}
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    onClick={logout}
                    title="Đăng xuất"
                    aria-label="Đăng xuất"
                  >
                    <LogOut size={16} />
                  </Button>
                </div>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  className="w-full"
                  onClick={() => setAuthModalOpen(true)}
                >
                  <LogIn size={15} />
                  {!sidebarCollapsed && <span>Đăng nhập</span>}
                </Button>
              )}
            </div>
          </aside>

          <div className="flex min-w-0 flex-col">
            <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-border bg-background/95 px-4 py-3 backdrop-blur-sm sm:px-6">
              <div className="flex items-center gap-2.5">
                <Button
                  type="button"
                  variant="outline"
                  size="icon-sm"
                  className="md:hidden"
                  onClick={() => setMobileAdminNavOpen(true)}
                  aria-label="Mở menu quản trị"
                >
                  <Menu size={16} />
                </Button>
                <div>
                  <h1 className="m-0 text-base font-semibold text-foreground">
                    SPC Hardware Studio · Bảng điều hành
                  </h1>
                  <p className="m-0 text-xs text-muted-foreground">
                    Theo dõi doanh thu, kho linh kiện 3 tầng và điều phối đơn hàng
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="icon-sm"
                  className="rounded-full"
                  onClick={toggleTheme}
                  aria-label={theme === 'dark' ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
                >
                  {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
                </Button>
                <Button type="button" variant="outline" size="sm" onClick={() => setActivePage('home')}>
                  <Store size={15} />
                  <span>Xem cửa hàng</span>
                </Button>
              </div>
            </header>
            <main className="mx-auto w-full max-w-[1400px] flex-1 p-4 sm:p-6">{renderMainContent()}</main>
          </div>

          <Sheet open={mobileAdminNavOpen} onOpenChange={setMobileAdminNavOpen}>
            <SheetContent side="left" className="w-[260px] bg-card p-4 text-card-foreground">
              <SheetHeader className="mb-3 border-b border-border pb-3 text-left">
                <SheetTitle className="text-sm font-semibold">SPC Admin</SheetTitle>
              </SheetHeader>
              {renderAdminNavItems(() => setMobileAdminNavOpen(false))}
            </SheetContent>
          </Sheet>
        </div>
      ) : (
        /* Surface 1 & 2: Editorial Top-Nav Shell (MASTER.md §1.1) */
        <div className="flex min-h-screen flex-col">
          <header className="sticky top-0 z-30 border-b border-border bg-card/90 backdrop-blur-md">
            <div className="mx-auto flex min-h-[60px] max-w-[1400px] flex-wrap items-center justify-between gap-4 px-6">
              {/* Left: SPC Hexagon Crest Logo */}
              <button
                type="button"
                onClick={() => setActivePage('home')}
                className="flex items-center border-0 bg-transparent py-2.5 text-left"
                aria-label="Về Trang chủ SPC Hardware Studio"
              >
                <BrandMark className="h-[34px]" />
              </button>

              {/* Center: 5 Pure Text Navigation Links Stretching Full Header Height */}
              <nav
                className="no-scrollbar order-last flex w-full items-stretch gap-[22px] self-stretch overflow-x-auto border-t border-border lg:order-none lg:w-auto lg:border-0"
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
                      className={`relative flex shrink-0 items-center gap-[7px] border-0 border-b-2 bg-transparent px-0.5 py-[18px] text-[13.5px] whitespace-nowrap transition-colors ${
                        active
                          ? 'border-b-primary font-semibold text-foreground'
                          : 'border-b-transparent font-medium text-[var(--fg-2)] hover:text-foreground'
                      }`}
                    >
                      <span>{tab.label}</span>
                      {badgeValue > 0 && (
                        <span
                          className={`rounded-full px-1.5 py-[1px] text-[11px] font-semibold tabular-nums ${
                            active
                              ? 'bg-foreground text-background'
                              : 'border border-border bg-secondary text-[var(--fg-2)]'
                          }`}
                        >
                          {badgeValue}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>

              {/* Right: Sleek Transparent Outline Controls (Exact match to preview.html .nav-actions) */}
              <div className="flex items-center gap-2 py-2.5">
                <button
                  type="button"
                  onClick={toggleTheme}
                  aria-label={theme === 'dark' ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
                  title={theme === 'dark' ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-input bg-transparent text-[var(--fg-2)] transition-colors hover:border-[var(--fg-2)] hover:bg-secondary hover:text-foreground"
                >
                  {theme === 'dark' ? <Sun size={15} aria-hidden="true" /> : <Moon size={15} aria-hidden="true" />}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setCartTab('cart');
                    setActivePage('cart');
                  }}
                  aria-label={`Giỏ hàng (${cartCount})`}
                  title="Giỏ hàng & Thanh toán"
                  className="inline-flex h-8 items-center gap-1.5 rounded-full border border-input bg-transparent px-2.5 text-[13px] font-medium text-[var(--fg-2)] transition-colors hover:border-[var(--fg-2)] hover:bg-secondary hover:text-foreground"
                >
                  <ShoppingCart size={14} aria-hidden="true" />
                  <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-[11px] font-semibold tabular-nums text-primary-foreground">
                    {cartCount}
                  </span>
                </button>

                {/* Compact Circular User Icon Dropdown */}
                <div className="relative" ref={userMenuRef}>
                  <button
                    type="button"
                    onClick={() => setUserMenuOpen((o) => !o)}
                    aria-label="Tài khoản"
                    aria-expanded={userMenuOpen}
                    title={user ? user.fullName : 'Tài khoản'}
                    className={`inline-flex h-8 w-8 items-center justify-center rounded-full border transition-colors ${
                      user
                        ? 'border-primary/60 bg-[var(--accent-soft)] text-[var(--accent-text)]'
                        : 'border-input bg-transparent text-[var(--fg-2)] hover:border-[var(--fg-2)] hover:bg-secondary hover:text-foreground'
                    }`}
                  >
                    <User size={15} aria-hidden="true" />
                  </button>

                  {userMenuOpen && (
                    <div
                      role="menu"
                      className="absolute right-0 mt-2 w-60 rounded-2xl border border-border bg-popover p-2 text-popover-foreground shadow-[var(--shadow-md)]"
                    >
                      {user ? (
                        <>
                          <div className="flex items-center gap-2.5 border-b border-border px-2.5 py-2">
                            <UserAvatar fullName={user.fullName} role={user.role} size="sm" />
                            <div className="min-w-0">
                              <div className="truncate text-xs font-semibold text-foreground">
                                {user.fullName}
                              </div>
                              <div className="truncate text-[11px] text-muted-foreground">
                                {user.email}
                              </div>
                            </div>
                          </div>

                          <div className="mt-1 flex flex-col gap-0.5">
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setUserMenuOpen(false);
                                setProfileModalOpen(true);
                              }}
                              className="flex w-full items-center gap-2.5 rounded-xl border-0 bg-transparent px-2.5 py-2 text-left text-xs font-medium text-foreground hover:bg-secondary"
                            >
                              <UserCog size={14} className="text-[var(--accent-text)]" />
                              <span>Thông tin tài khoản</span>
                            </button>

                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setUserMenuOpen(false);
                                openOrdersPage();
                              }}
                              className="flex w-full items-center gap-2.5 rounded-xl border-0 bg-transparent px-2.5 py-2 text-left text-xs font-medium text-foreground hover:bg-secondary"
                            >
                              <ClipboardList size={14} className="text-muted-foreground" />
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
                                className="flex w-full items-center gap-2.5 rounded-xl border-0 bg-transparent px-2.5 py-2 text-left text-xs font-medium text-[var(--accent-text)] hover:bg-secondary"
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
                              className="mt-1 flex w-full items-center gap-2.5 rounded-xl border-0 border-t border-border bg-transparent px-2.5 py-2 text-left text-xs font-medium text-[var(--err)] hover:bg-[var(--err-soft)]"
                            >
                              <LogOut size={14} />
                              <span>Đăng xuất</span>
                            </button>
                          </div>
                        </>
                      ) : (
                        <div className="flex flex-col gap-1 p-1">
                          <div className="px-2 py-1 text-[11px] text-muted-foreground">
                            Đăng nhập để lưu cấu hình, đặt hàng và theo dõi tiến độ lắp ráp.
                          </div>
                          <Button
                            type="button"
                            size="sm"
                            className="w-full"
                            onClick={() => {
                              setUserMenuOpen(false);
                              setAuthModalOpen(true);
                            }}
                          >
                            <LogIn size={14} aria-hidden="true" />
                            <span>Đăng nhập / Đăng ký</span>
                          </Button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </header>

          {isFullBleedPage ? (
            <main className="min-w-0 flex-1">{renderMainContent()}</main>
          ) : (
            <div className="mx-auto w-full max-w-[1360px] flex-1 px-4 py-6 sm:px-6">
              <main className="min-w-0">{renderMainContent()}</main>
            </div>
          )}

          <footer className="mt-4 border-t border-border/60 bg-transparent">
            <div className="mx-auto grid max-w-[1360px] grid-cols-1 gap-6 px-4 py-8 text-xs text-muted-foreground sm:grid-cols-2 sm:px-6 lg:grid-cols-4">
              <div>
                <div className="mb-2">
                  <BrandMark className="h-8" />
                </div>
                <p className="m-0 max-w-xs leading-relaxed">
                  Cửa hàng linh kiện PC chính hãng kèm kiểm tra tương thích phần cứng tự động và
                  theo dõi đơn hàng minh bạch.
                </p>
                <div className="mt-2">
                  Hỗ trợ: <span className="mono text-foreground">support@spcstudio.vn</span>
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <div className="mb-1 text-[13px] font-semibold text-foreground">Khám phá</div>
                <button
                  type="button"
                  onClick={() => setActivePage('storefront')}
                  className="w-fit border-0 bg-transparent p-0 text-left text-muted-foreground hover:text-[var(--accent-text)]"
                >
                  Gian hàng linh kiện
                </button>
                <button
                  type="button"
                  onClick={() => setActivePage('configurator')}
                  className="w-fit border-0 bg-transparent p-0 text-left text-muted-foreground hover:text-[var(--accent-text)]"
                >
                  Tư vấn cấu hình AI
                </button>
                <button
                  type="button"
                  onClick={() => setActivePage('workbench')}
                  className="w-fit border-0 bg-transparent p-0 text-left text-muted-foreground hover:text-[var(--accent-text)]"
                >
                  Tự lắp thủ công
                </button>
              </div>

              <div className="flex flex-col gap-1.5">
                <div className="mb-1 text-[13px] font-semibold text-foreground">Đơn hàng &amp; Lưu trữ</div>
                <button
                  type="button"
                  onClick={() => setActivePage('saved')}
                  className="w-fit border-0 bg-transparent p-0 text-left text-muted-foreground hover:text-[var(--accent-text)]"
                >
                  Cấu hình đã lưu
                </button>
                <button
                  type="button"
                  onClick={() => openOrdersPage()}
                  className="w-fit border-0 bg-transparent p-0 text-left text-muted-foreground hover:text-[var(--accent-text)]"
                >
                  Theo dõi đơn hàng
                </button>
              </div>

              <div className="flex flex-col gap-1.5">
                <div className="mb-1 text-[13px] font-semibold text-foreground">Tài khoản</div>
                <button
                  type="button"
                  onClick={() => setActivePage('admin')}
                  className="w-fit border-0 bg-transparent p-0 text-left text-muted-foreground hover:text-[var(--accent-text)]"
                >
                  Khu vực Quản trị viên
                </button>
                {user ? (
                  <button
                    type="button"
                    onClick={() => setProfileModalOpen(true)}
                    className="w-fit border-0 bg-transparent p-0 text-left text-muted-foreground hover:text-[var(--accent-text)]"
                  >
                    Thông tin tài khoản
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setAuthModalOpen(true)}
                    className="w-fit border-0 bg-transparent p-0 text-left text-muted-foreground hover:text-[var(--accent-text)]"
                  >
                    Đăng nhập tài khoản
                  </button>
                )}
              </div>
            </div>
          </footer>
        </div>
      )}

      <AuthModal />
      <ProfileModal />

      {toastMessage && (
        <div className="toast-banner" role="status" aria-live="polite">
          <span>{toastMessage}</span>
        </div>
      )}
    </div>
  );
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AppShell />
    </QueryClientProvider>
  );
}
