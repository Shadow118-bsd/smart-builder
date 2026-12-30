import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  ChevronDown,
  History,
  LogIn,
  LogOut,
  Moon,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Sun,
  User,
  Wrench,
} from 'lucide-react';
import { formatVnd } from '../../lib/format';
import {
  PreviewAuthDialog,
  PreviewBuildReviewDialog,
  PreviewProductDetailDialog,
  PreviewProfileDialog,
} from './PreviewMinimalDialogs';
import {
  MinimalAdminScreen,
  MinimalCartOrdersScreen,
  MinimalSavedScreen,
  MinimalStorefrontScreen,
  MinimalWorkbenchScreen,
} from './PreviewMinimalScreens';
import {
  CONFIG_VERSIONS,
  DIRECTION_A_DARK,
  DIRECTION_A_LIGHT,
  INITIAL_SAVED_BUILDS,
  type PreviewProduct,
  type PreviewScreen,
  type PreviewUser,
  type SavedBuildSample,
} from './PreviewMinimalTypes';

const SCREEN_TABS: Array<{ id: PreviewScreen; label: string }> = [
  { id: 'home', label: '1. Trang chủ' },
  { id: 'storefront', label: '2. Gian hàng' },
  { id: 'configurator', label: '3. Tư vấn & Benchmark' },
  { id: 'workbench', label: '4. Tự lắp' },
  { id: 'saved', label: '5. Đã lưu & So sánh' },
  { id: 'cart', label: '6. Giỏ & Giao hàng' },
  { id: 'admin', label: '7. Quản trị' },
];

export function PreviewBenchmarkPage() {
  const [darkMode, setDarkMode] = useState(false);
  const [screen, setScreen] = useState<PreviewScreen>('configurator');
  const [promptText, setPromptText] = useState('');
  const [activeVersionId, setActiveVersionId] = useState<string>('v2-current');
  const [configTier, setConfigTier] = useState<'CORE' | 'EXPANSION' | 'PERIPHERAL'>('CORE');
  const [reviewDialogOpen, setReviewDialogOpen] = useState(false);

  // Shared App State (Auth, Profile, Cart Count, Saved Builds, Product Detail Dialog)
  const [user, setUser] = useState<PreviewUser | null>({
    id: 'user-1',
    fullName: 'Nguyễn Minh Phúc',
    email: 'user@smartpc.example',
    role: 'USER',
    phone: '0909 123 456',
    defaultAddress: '268 Lý Thường Kiệt, Quận 10, TP.HCM',
  });
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [detailProduct, setDetailProduct] = useState<PreviewProduct | null>(null);
  const [cartCount, setCartCount] = useState(2);
  const [savedItems, setSavedItems] = useState<SavedBuildSample[]>(INITIAL_SAVED_BUILDS);
  const [toast, setToast] = useState<string | null>(null);

  const userMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false);
      }
    }
    if (userMenuOpen) {
      document.addEventListener('mousedown', handleOutside);
      return () => document.removeEventListener('mousedown', handleOutside);
    }
  }, [userMenuOpen]);

  function notify(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 2600);
  }

  const t = darkMode ? DIRECTION_A_DARK : DIRECTION_A_LIGHT;
  const activeVersion =
    CONFIG_VERSIONS.find((v) => v.id === activeVersionId) ?? CONFIG_VERSIONS[0]!;

  const initials = user
    ? user.fullName
        .split(' ')
        .filter(Boolean)
        .slice(-2)
        .map((w) => w[0]?.toUpperCase() ?? '')
        .join('')
    : '';

  return (
    <div className="min-h-screen bg-[#141416] text-[#FAFAFA]">
      {/* Top Dev Preview Control Bar (Desktop Only — Mobile Toggle Removed) */}
      <div className="sticky top-0 z-40 border-b border-white/10 bg-[#141416]/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2.5 px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#111111]">
              Hướng A · Editorial Minimalism
            </span>
            <div className="flex flex-wrap items-center gap-1">
              {SCREEN_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setScreen(tab.id)}
                  className={`rounded-full px-2.5 py-1 text-[11.5px] font-medium transition-colors ${
                    screen === tab.id
                      ? 'bg-white/20 text-white'
                      : 'text-white/60 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setDarkMode((v) => !v)}
              title="Đổi Sáng / Tối"
              className="inline-flex h-7 items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-2.5 text-[11.5px] text-white/85 hover:border-white/40"
            >
              {darkMode ? <Sun size={12} /> : <Moon size={12} />}
              <span>{darkMode ? 'Nền sáng' : 'Nền tối'}</span>
            </button>

            <a
              href="/"
              className="inline-flex h-7 items-center gap-1 rounded-full border border-white/15 px-2.5 text-[11.5px] text-white/80 no-underline hover:border-white/40 hover:text-white"
            >
              <ArrowLeft size={12} />
              <span>App hiện tại</span>
            </a>
          </div>
        </div>
      </div>

      {/* Live Preview Shell */}
      <div className="mx-auto max-w-7xl px-4 py-6">
        <div
          className="mx-auto w-full overflow-hidden rounded-2xl border border-white/10 shadow-2xl"
          style={{ backgroundColor: t.bg, color: t.fg }}
        >
          {/* Minimalist App Navbar (With Login/Logout, Profile & Admin Access) */}
          <nav
            className="flex items-center justify-between px-8 py-4"
            style={{ borderBottom: `1px solid ${t.line}` }}
          >
            <div className="flex items-center gap-8">
              <button
                type="button"
                onClick={() => setScreen('home')}
                className="border-0 bg-transparent p-0 text-[15px] font-bold tracking-[-0.03em]"
                style={{ color: t.fg }}
              >
                SPC.
              </button>
              <div className="flex items-center gap-6 text-[13px]">
                {(
                  [
                    ['home', 'Trang chủ'],
                    ['storefront', 'Gian hàng'],
                    ['configurator', 'Tư vấn cấu hình'],
                    ['workbench', 'Tự lắp thủ công'],
                    ['saved', 'Đã lưu'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setScreen(id)}
                    className="border-0 bg-transparent p-0 font-medium transition-colors"
                    style={{ color: screen === id ? t.fg : t.muted }}
                  >
                    {label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setScreen('admin')}
                  className="border-0 bg-transparent p-0 font-medium transition-colors"
                  style={{ color: screen === 'admin' ? t.fg : t.muted }}
                >
                  Quản trị
                </button>
              </div>
            </div>

            <div className="flex items-center gap-4 text-[13px]" style={{ color: t.fg2 }}>
              <button
                type="button"
                onClick={() => setScreen('cart')}
                className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 font-medium"
                style={{
                  backgroundColor: screen === 'cart' ? t.surface : 'transparent',
                  color: t.fg,
                  border: `1px solid ${t.line}`,
                }}
              >
                <ShoppingBag size={14} strokeWidth={1.75} />
                <span>Giỏ hàng</span>
                <span className="mono text-xs font-semibold">({cartCount})</span>
              </button>

              {/* Login / User Account Dropdown (Profile, Orders, Admin, Logout) */}
              {user ? (
                <div className="relative" ref={userMenuRef}>
                  <button
                    type="button"
                    onClick={() => setUserMenuOpen((v) => !v)}
                    className="inline-flex items-center gap-2 rounded-full py-1 pr-2.5 pl-1 text-[12.5px] font-medium"
                    style={{ backgroundColor: t.surface, color: t.fg, border: `1px solid ${t.line}` }}
                  >
                    <span
                      className="inline-flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-semibold"
                      style={{ backgroundColor: t.ctaBg, color: t.ctaFg }}
                    >
                      {initials}
                    </span>
                    <span className="max-w-[130px] truncate">{user.fullName}</span>
                    <ChevronDown size={13} style={{ color: t.muted }} />
                  </button>

                  {userMenuOpen && (
                    <div
                      className="absolute right-0 z-50 mt-2 w-60 rounded-xl p-1.5 shadow-xl"
                      style={{ backgroundColor: t.bg, border: `1px solid ${t.line}`, color: t.fg }}
                    >
                      <div className="px-3 py-2 text-[12px]" style={{ borderBottom: `1px solid ${t.line}` }}>
                        <div className="font-semibold">{user.fullName}</div>
                        <div className="mono text-[11px]" style={{ color: t.muted }}>{user.email}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setUserMenuOpen(false);
                          setProfileModalOpen(true);
                        }}
                        className="mt-1 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-[12.5px] hover:opacity-80"
                        style={{ backgroundColor: 'transparent', color: t.fg }}
                      >
                        <User size={13} />
                        <span>Thông tin tài khoản &amp; giao hàng</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setUserMenuOpen(false);
                          setScreen('admin');
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-[12.5px] hover:opacity-80"
                        style={{ backgroundColor: 'transparent', color: t.fg }}
                      >
                        <ShieldCheck size={13} />
                        <span>Khu vực Quản trị viên</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setUser(null);
                          setUserMenuOpen(false);
                          notify('Đã đăng xuất khỏi tài khoản');
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-[12.5px] hover:opacity-80"
                        style={{ backgroundColor: 'transparent', color: t.err }}
                      >
                        <LogOut size={13} />
                        <span>Đăng xuất</span>
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setAuthModalOpen(true)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-[12.5px] font-semibold"
                  style={{ backgroundColor: t.ctaBg, color: t.ctaFg }}
                >
                  <LogIn size={13} />
                  <span>Đăng nhập</span>
                </button>
              )}
            </div>
          </nav>

          {/* 1. HOME */}
          {screen === 'home' && (
            <div className="mx-auto flex min-h-[600px] max-w-2xl flex-col items-center justify-center px-6 py-20 text-center">
              <span
                className="mb-5 text-[11px] font-semibold uppercase tracking-[0.16em]"
                style={{ color: t.muted }}
              >
                SPC Hardware Studio
              </span>
              <h1
                className="m-0 text-[46px] font-semibold leading-[1.12] tracking-[-0.035em]"
                style={{ color: t.fg }}
              >
                Nói nhu cầu của bạn.
                <br />
                <span style={{ color: t.muted }}>Nhận ngay bộ PC ưng ý.</span>
              </h1>
              <p
                className="mt-5 mb-10 max-w-lg text-[15px] leading-relaxed"
                style={{ color: t.muted }}
              >
                Tự động cân đối ngân sách, kiểm chứng tương thích vật lý và ước lượng hiệu năng thực
                tế từ kho linh kiện thật.
              </p>

              <div
                className="flex w-full items-center gap-2 rounded-full p-2 pl-5"
                style={{ backgroundColor: t.surface, border: `1px solid ${t.line}` }}
              >
                <input
                  value={promptText}
                  onChange={(e) => setPromptText(e.target.value)}
                  placeholder="Ví dụ: PC 25 triệu chơi game 2K và dựng video 4K..."
                  className="w-full border-0 bg-transparent text-[14px] outline-none"
                  style={{ color: t.fg }}
                />
                <button
                  type="button"
                  onClick={() => setScreen('configurator')}
                  className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full px-5 text-[13px] font-medium transition-opacity hover:opacity-85"
                  style={{ backgroundColor: t.ctaBg, color: t.ctaFg }}
                >
                  <span>Tư vấn</span>
                  <ArrowRight size={14} />
                </button>
              </div>

              <div className="mt-6 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-[12.5px]">
                {[
                  'Gaming 2K khoảng 25 triệu',
                  'Thiết kế đồ họa kèm màn chuẩn màu 28tr',
                  'Văn phòng siêu êm không card rời 12tr',
                ].map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => {
                      setPromptText(q);
                      setScreen('configurator');
                    }}
                    className="border-0 bg-transparent p-0 underline-offset-4 hover:underline"
                    style={{ color: t.muted }}
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* 2. STOREFRONT (Full Filters + ProductDetailDialog) */}
          {screen === 'storefront' && (
            <MinimalStorefrontScreen
              t={t}
              onOpenDetail={(p) => setDetailProduct(p)}
              onSendToWorkbench={(p) => {
                setScreen('workbench');
                notify(`Đã đưa "${p.name}" vào Bàn Tự lắp`);
              }}
              onAddToCart={(p) => {
                setCartCount((c) => c + 1);
                notify(`Đã thêm "${p.name}" vào giỏ hàng`);
              }}
            />
          )}

          {/* 3. CONFIGURATOR (Chat + Version History Switcher + Enhanced Benchmark & Pros/Trade-offs) */}
          {screen === 'configurator' && (
            <div className="grid min-h-[660px] grid-cols-12">
              {/* Left 38%: Chat History */}
              <div
                className="col-span-5 flex flex-col justify-between p-7"
                style={{ borderRight: `1px solid ${t.line}` }}
              >
                <div className="flex flex-col gap-5">
                  <div>
                    <div
                      className="text-[11px] font-semibold uppercase tracking-[0.12em]"
                      style={{ color: t.muted }}
                    >
                      Trợ lý cấu hình
                    </div>
                    <h2 className="mt-1 mb-0 text-[18px] font-semibold tracking-[-0.02em]">
                      Hội thoại tư vấn theo phiên
                    </h2>
                  </div>

                  <div className="flex flex-col gap-4 text-[13px] leading-relaxed">
                    <div
                      className="ml-auto max-w-[85%] rounded-2xl px-4 py-2.5"
                      style={{ backgroundColor: t.surface, color: t.fg }}
                    >
                      Tôi cần máy chơi game 1080p mượt tầm 22 triệu.
                    </div>
                    <div className="max-w-[92%]" style={{ color: t.fg2 }}>
                      <p className="m-0">
                        Đã tạo{' '}
                        <button
                          type="button"
                          onClick={() => setActiveVersionId('v1-prev')}
                          className="border-0 bg-transparent p-0 font-semibold underline underline-offset-4"
                          style={{ color: t.fg }}
                        >
                          bản 21.590.000 ₫ (i5-12400F + RTX 4060)
                        </button>{' '}
                        ở bên phải.
                      </p>
                    </div>

                    <div
                      className="ml-auto max-w-[85%] rounded-2xl px-4 py-2.5"
                      style={{ backgroundColor: t.surface, color: t.fg }}
                    >
                      Tăng lên 26 triệu để chơi game 2K mượt, chạy êm và dễ nâng cấp sau nhé.
                    </div>
                    <div className="max-w-[92%] space-y-1.5" style={{ color: t.fg2 }}>
                      <p className="m-0">
                        Đã cập nhật lên{' '}
                        <button
                          type="button"
                          onClick={() => setActiveVersionId('v2-current')}
                          className="border-0 bg-transparent p-0 font-semibold underline underline-offset-4"
                          style={{ color: t.fg }}
                        >
                          bản hiện tại 26.440.000 ₫ (RX 7700 XT 12GB)
                        </button>
                        . Bạn có thể bấm các tab ở phía trên cấu hình để xem lại bản cũ bất cứ lúc nào.
                      </p>
                    </div>
                  </div>
                </div>

                <div className="mt-6">
                  <div className="mb-3 flex flex-wrap gap-2 text-[12px]">
                    <button
                      type="button"
                      onClick={() => setActiveVersionId('v1-prev')}
                      className="rounded-full px-3 py-1"
                      style={{
                        backgroundColor: t.surface,
                        color: t.fg2,
                        border: `1px solid ${t.line}`,
                      }}
                    >
                      Xem lại bản 21.5tr
                    </button>
                    {['Kèm màn hình 2K', 'Chuyển dùng iGPU'].map((chip) => (
                      <button
                        key={chip}
                        type="button"
                        onClick={() => notify(`Đã áp dụng gợi ý "${chip}"`)}
                        className="rounded-full px-3 py-1"
                        style={{
                          backgroundColor: t.surface,
                          color: t.fg2,
                          border: `1px solid ${t.line}`,
                        }}
                      >
                        {chip}
                      </button>
                    ))}
                  </div>
                  <div
                    className="flex items-center gap-2 rounded-full px-4 py-2"
                    style={{ backgroundColor: t.surface, border: `1px solid ${t.line}` }}
                  >
                    <input
                      placeholder="Nhập yêu cầu điều chỉnh..."
                      className="w-full border-0 bg-transparent text-[13px] outline-none"
                      style={{ color: t.fg }}
                    />
                    <button
                      type="button"
                      className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full"
                      style={{ backgroundColor: t.ctaBg, color: t.ctaFg }}
                      aria-label="Gửi"
                    >
                      <ArrowRight size={13} />
                    </button>
                  </div>
                </div>
              </div>

              {/* Right 62%: Version Switcher + Spec Sheet + Complete Benchmark & Evaluation */}
              <div className="col-span-7 p-8">
                {/* Version History Tabs (Solves #10: View older configs after chat updates) */}
                <div
                  className="mb-5 flex flex-wrap items-center justify-between gap-3 pb-3"
                  style={{ borderBottom: `1px solid ${t.line}` }}
                >
                  <div className="flex items-center gap-2 text-[12.5px]">
                    <History size={14} style={{ color: t.muted }} />
                    {CONFIG_VERSIONS.map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => setActiveVersionId(v.id)}
                        className="rounded-full px-3 py-1 text-[12px] font-medium transition-colors"
                        style={
                          activeVersionId === v.id
                            ? { backgroundColor: t.ctaBg, color: t.ctaFg }
                            : { backgroundColor: t.surface, color: t.fg2 }
                        }
                      >
                        {v.label}
                      </button>
                    ))}
                  </div>
                  <span className="text-[11.5px]" style={{ color: t.muted }}>
                    Yêu cầu: {activeVersion.promptSummary}
                  </span>
                </div>

                {/* Build Header & Actions (3-Row Left-Right Grid — never wraps awkwardly) */}
                <div className="pb-6">
                  {/* Row 1: Compatibility status (left) | Balance note (right) */}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                    <div className="flex items-center gap-2" style={{ color: t.ok }}>
                      <span className="inline-block h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: t.ok }} />
                      <span>Tương thích hoàn toàn · Sẵn kho</span>
                    </div>
                    <span className="text-right" style={{ color: t.muted }}>
                      {activeVersion.bottleneckNote}
                    </span>
                  </div>

                  {/* Row 2: Build title (left) | Total price (right) */}
                  <div className="mt-1.5 flex items-baseline justify-between gap-4">
                    <h2 className="m-0 min-w-0 text-[24px] font-semibold tracking-[-0.03em]">
                      {activeVersion.title}
                    </h2>
                    <div className="mono shrink-0 text-[26px] font-semibold tracking-[-0.03em]">
                      {formatVnd(activeVersion.priceVnd)}
                    </div>
                  </div>

                  {/* Row 3: Quick summary (left) | Action buttons (right) */}
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                    <span className="text-[12px]" style={{ color: t.muted }}>
                      {activeVersion.slots.length} lõi PC · {activeVersion.expansionSlots.length} mở rộng · {activeVersion.peripheralSlots.length} ngoại vi
                    </span>
                    <div className="flex flex-wrap items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          if (!user) {
                            setAuthModalOpen(true);
                          } else {
                            setSavedItems((prev) => [
                              {
                                id: `sb-${Date.now()}`,
                                name: activeVersion.title,
                                partsSummary: activeVersion.slots
                                  .slice(0, 4)
                                  .map((s) => s.name)
                                  .join(' · '),
                                fps: `${activeVersion.perf1080} 1080p · ${activeVersion.perf2k} 2K`,
                                price: activeVersion.priceVnd,
                                date: '25/12/2026',
                                status: 'Khớp giá kho',
                                notes: activeVersion.promptSummary,
                                slots: activeVersion.slots.map((s) => ({
                                  tier: 'CORE',
                                  cat: s.cat,
                                  name: s.name,
                                  price: s.price,
                                })),
                                scores: {
                                  sPerf: 84,
                                  sFit: 94,
                                  sValue: 86,
                                  sQuiet: 82,
                                  sUpgrade: 88,
                                  sOverall: 87,
                                },
                              },
                              ...prev,
                            ]);
                            notify(`Đã lưu "${activeVersion.title}" vào thư viện`);
                          }
                        }}
                        className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[12.5px] font-medium"
                        style={{ color: t.fg2, border: `1px solid ${t.line}` }}
                      >
                        <Bookmark size={13} />
                        <span>Lưu</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setScreen('workbench')}
                        className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[12.5px] font-medium"
                        style={{ color: t.fg2, border: `1px solid ${t.line}` }}
                      >
                        <Wrench size={13} />
                        <span>Sửa ở Tự lắp</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCartCount((c) => c + 1);
                          setScreen('cart');
                        }}
                        className="inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-[12.5px] font-semibold"
                        style={{ backgroundColor: t.ctaBg, color: t.ctaFg }}
                      >
                        <ShoppingBag size={13} />
                        <span>Thêm vào giỏ</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Typographic Benchmark (4 Balanced Metrics: 1080p, 2K, Render 4K, Watts/Noise) */}
                <div
                  className="grid grid-cols-4 gap-5 py-5"
                  style={{ borderTop: `1px solid ${t.line}`, borderBottom: `1px solid ${t.line}` }}
                >
                  <div>
                    <div className="text-[11px]" style={{ color: t.muted }}>Game 1080p</div>
                    <div className="mono mt-1 text-[21px] font-semibold tracking-[-0.02em]">
                      {activeVersion.perf1080}
                    </div>
                    <div className="mt-0.5 text-[11px]" style={{ color: t.ok }}>
                      {activeVersion.perf1080Note}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px]" style={{ color: t.muted }}>Game AAA 2K</div>
                    <div className="mono mt-1 text-[21px] font-semibold tracking-[-0.02em]">
                      {activeVersion.perf2k}
                    </div>
                    <div className="mt-0.5 text-[11px]" style={{ color: t.ok }}>
                      {activeVersion.perf2kNote}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px]" style={{ color: t.muted }}>Làm việc / 4K</div>
                    <div className="mono mt-1 text-[21px] font-semibold tracking-[-0.02em]">
                      {activeVersion.render4k}
                    </div>
                    <div className="mt-0.5 text-[11px]" style={{ color: t.muted }}>
                      {activeVersion.render4kNote}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px]" style={{ color: t.muted }}>Công suất &amp; Độ ồn</div>
                    <div className="mono mt-1 text-[21px] font-semibold tracking-[-0.02em]">
                      {activeVersion.powerNoise}
                    </div>
                    <div className="mt-0.5 text-[11px]" style={{ color: t.muted }}>
                      {activeVersion.powerNote}
                    </div>
                  </div>
                </div>

                {/* Compact Budget Bar + Review Dialog Trigger (No cluttered inline wall of text) */}
                <div className="py-4" style={{ borderBottom: `1px solid ${t.line}` }}>
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
                    <div className="flex flex-wrap items-baseline gap-2">
                      <span style={{ color: t.muted }}>Phân bổ ngân sách</span>
                      <span className="mono font-medium" style={{ color: t.fg }}>
                        {activeVersion.budgetSegments
                          .map((s) => `${s.key === 'gpu' ? 'GPU' : s.key === 'cpu' ? 'CPU' : 'Nền tảng'} ${s.pct}%`)
                          .join(' · ')}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setReviewDialogOpen(true)}
                      className="inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-[12px] font-medium transition-opacity hover:opacity-85"
                      style={{ backgroundColor: t.surface, color: t.fg, border: `1px solid ${t.line}` }}
                    >
                      <Sparkles size={12} />
                      <span>Xem chi tiết nhận xét</span>
                    </button>
                  </div>
                  <div
                    className="pointer-events-none flex h-1.5 w-full gap-0.5 overflow-hidden rounded-full"
                    aria-hidden="true"
                  >
                    {activeVersion.budgetSegments.map((seg) => (
                      <div
                        key={seg.key}
                        className="h-full"
                        style={{
                          width: `${seg.pct}%`,
                          backgroundColor: darkMode ? seg.shadeDark : seg.shadeLight,
                        }}
                      />
                    ))}
                  </div>
                </div>

                {/* 3-Tier Spec Sheet Tabs (Lõi PC / Mở rộng / Ngoại vi) */}
                <div
                  className="mt-4 flex items-center gap-6 text-[13px]"
                  style={{ borderBottom: `1px solid ${t.line}` }}
                >
                  {(
                    [
                      ['CORE', `Lõi PC (${activeVersion.slots.length})`],
                      ['EXPANSION', `Mở rộng (${activeVersion.expansionSlots.length})`],
                      ['PERIPHERAL', `Ngoại vi (${activeVersion.peripheralSlots.length})`],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setConfigTier(id)}
                      className="border-0 bg-transparent px-0 pt-0 pb-2.5 font-medium transition-colors"
                      style={{
                        color: configTier === id ? t.fg : t.muted,
                        borderBottom: configTier === id ? `1.5px solid ${t.fg}` : '1.5px solid transparent',
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {(() => {
                  const displayedSlots =
                    configTier === 'CORE'
                      ? activeVersion.slots
                      : configTier === 'EXPANSION'
                        ? activeVersion.expansionSlots
                        : activeVersion.peripheralSlots;

                  if (displayedSlots.length === 0) {
                    return (
                      <div
                        className="my-4 rounded-xl px-5 py-6 text-center text-[12.5px]"
                        style={{ backgroundColor: t.surface, color: t.muted }}
                      >
                        Chưa có món nào trong nhóm{' '}
                        <strong style={{ color: t.fg }}>
                          {configTier === 'EXPANSION' ? 'Mở rộng nội bộ' : 'Màn hình & Ngoại vi'}
                        </strong>
                        . Bạn có thể nhắn trực tiếp vào khung chat (VD:{' '}
                        <em>&ldquo;{configTier === 'EXPANSION' ? 'thêm ổ HDD 2TB' : 'thêm màn hình 2K'}&rdquo;</em>) hoặc bấm{' '}
                        <button
                          type="button"
                          onClick={() => setScreen('workbench')}
                          className="border-0 bg-transparent p-0 font-semibold underline underline-offset-4"
                          style={{ color: t.fg }}
                        >
                          Sửa ở Tự lắp
                        </button>
                        .
                      </div>
                    );
                  }

                  return (
                    <div className="mt-1">
                      {displayedSlots.map((s) => (
                        <div
                          key={`${configTier}-${s.cat}-${s.name}`}
                          className="grid grid-cols-[100px_minmax(0,1fr)_auto] items-baseline gap-4 py-2.5 text-[13px]"
                          style={{ borderBottom: `1px solid ${t.line}` }}
                        >
                          <span style={{ color: t.muted }}>{s.cat}</span>
                          <div className="min-w-0">
                            <span className="font-medium" style={{ color: t.fg }}>{s.name}</span>
                            <span className="ml-2 text-[12px]" style={{ color: t.muted }}>{s.spec}</span>
                          </div>
                          <span className="mono font-medium" style={{ color: t.fg }}>
                            {formatVnd(s.price)}
                          </span>
                        </div>
                      ))}
                    </div>
                  );
                })()}
              </div>
            </div>
          )}

          {/* 4. WORKBENCH */}
          {screen === 'workbench' && (
            <MinimalWorkbenchScreen
              t={t}
              onOpenDetail={(p) => setDetailProduct(p)}
              onGoCart={() => {
                setCartCount((c) => c + 1);
                setScreen('cart');
              }}
            />
          )}

          {/* 5. SAVED & COMPARE */}
          {screen === 'saved' && (
            <MinimalSavedScreen
              t={t}
              savedItems={savedItems}
              onUpdateSaved={(id, name, notes) => {
                setSavedItems((prev) =>
                  prev.map((x) => (x.id === id ? { ...x, name, notes } : x)),
                );
                notify('Đã cập nhật tên & ghi chú cấu hình');
              }}
              onDeleteSaved={(id) => {
                setSavedItems((prev) => prev.filter((x) => x.id !== id));
                notify('Đã xóa cấu hình khỏi thư viện');
              }}
              onAddToCart={(item) => {
                setCartCount((c) => c + 1);
                setScreen('cart');
                notify(`Đã đưa "${item.name}" vào giỏ hàng`);
              }}
              onOpenWorkbench={() => setScreen('workbench')}
            />
          )}

          {/* 6. CART, DELIVERY INFO & ORDERS */}
          {screen === 'cart' && (
            <MinimalCartOrdersScreen
              t={t}
              user={user}
              onOpenAuth={() => setAuthModalOpen(true)}
              onOpenProfile={() => setProfileModalOpen(true)}
            />
          )}

          {/* 7. ADMIN STUDIO */}
          {screen === 'admin' && <MinimalAdminScreen t={t} />}
        </div>
      </div>

      {/* Shared Minimalist Modals */}
      <PreviewProductDetailDialog
        t={t}
        product={detailProduct}
        onClose={() => setDetailProduct(null)}
        onAddToCart={(p, qty) => {
          setCartCount((c) => c + qty);
          setDetailProduct(null);
          notify(`Đã thêm ${qty}× ${p.name} vào giỏ hàng`);
        }}
        onSendToWorkbench={(p) => {
          setDetailProduct(null);
          setScreen('workbench');
          notify(`Đã đưa "${p.name}" vào Bàn Tự lắp`);
        }}
      />

      <PreviewAuthDialog
        t={t}
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onLoginSuccess={(u) => {
          setUser(u);
          notify(`Xin chào ${u.fullName}!`);
        }}
      />

      <PreviewBuildReviewDialog
        t={t}
        open={reviewDialogOpen}
        version={activeVersion}
        onClose={() => setReviewDialogOpen(false)}
      />

      <PreviewProfileDialog
        t={t}
        open={profileModalOpen}
        user={user}
        onClose={() => setProfileModalOpen(false)}
        onSave={(patch) => {
          setUser((prev) => (prev ? { ...prev, ...patch } : prev));
          notify('Đã lưu hồ sơ giao hàng');
        }}
      />

      {toast && (
        <div
          role="status"
          className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-full bg-[#111111] px-4 py-2 text-xs font-medium text-white shadow-lg"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
