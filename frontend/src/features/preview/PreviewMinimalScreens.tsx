import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Download,
  Eye,
  EyeOff,
  GitCompare,
  Package,
  Pencil,
  Plus,
  QrCode,
  RefreshCw,
  RotateCcw,
  Search,
  ShoppingBag,
  Sparkles,
  Trash2,
  Truck,
  Upload,
  X,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { formatVnd } from '../../lib/format';
import {
  PreviewCompareBuildsDialog,
  PreviewComparePartsDialog,
  PreviewConfirmDialog,
  PreviewConflictDialog,
  PreviewSavedDetailDialog,
} from './PreviewMinimalDialogs';
import {
  CONFIG_VERSIONS,
  INITIAL_WORKLOADS,
  PREVIEW_PRODUCTS,
  type DirectionATokens,
  type PreviewProduct,
  type PreviewUser,
  type PreviewWorkloadRow,
  type SavedBuildSample,
} from './PreviewMinimalTypes';

/* ================= 2. STOREFRONT (FULL 3-TIER + CATEGORY/BRAND/PRICE/SORT/STOCK FILTERS) ================= */
const STOREFRONT_CATS = [
  ['ALL', 'Tất cả'],
  ['CPU', 'CPU'],
  ['MAINBOARD', 'Mainboard'],
  ['RAM', 'RAM'],
  ['GPU', 'GPU'],
  ['SSD', 'SSD'],
  ['PSU', 'Nguồn'],
  ['CASE', 'Vỏ máy'],
  ['COOLER', 'Tản nhiệt'],
  ['HDD', 'HDD'],
  ['CASE_FAN', 'Quạt case'],
  ['EXPANSION_CARD', 'Card mở rộng'],
  ['MONITOR', 'Màn hình'],
  ['KEYBOARD', 'Bàn phím'],
  ['MOUSE', 'Chuột'],
  ['AUDIO', 'Âm thanh'],
] as const;

export function MinimalStorefrontScreen({
  t,
  onOpenDetail,
  onSendToWorkbench,
  onAddToCart,
}: {
  t: DirectionATokens;
  onOpenDetail: (p: PreviewProduct) => void;
  onSendToWorkbench: (p: PreviewProduct) => void;
  onAddToCart: (p: PreviewProduct) => void;
}) {
  const [tierFilter, setTierFilter] = useState<'ALL' | 'CORE' | 'EXPANSION' | 'PERIPHERAL'>('ALL');
  const [catFilter, setCatFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [brandFilter, setBrandFilter] = useState('ALL');
  const [priceRange, setPriceRange] = useState('ALL');
  const [sortBy, setSortBy] = useState<'DEFAULT' | 'PRICE_ASC' | 'PRICE_DESC'>('DEFAULT');
  const [inStockOnly, setInStockOnly] = useState(true);

  const brands = Array.from(new Set(PREVIEW_PRODUCTS.map((p) => p.brand)));

  const filtered = PREVIEW_PRODUCTS.filter((p) => {
    if (tierFilter !== 'ALL' && p.tier !== tierFilter) return false;
    if (catFilter !== 'ALL' && p.category !== catFilter) return false;
    if (brandFilter !== 'ALL' && p.brand !== brandFilter) return false;
    if (inStockOnly && p.stock <= 0) return false;
    if (priceRange === 'UNDER_3' && p.price >= 3_000_000) return false;
    if (priceRange === '3_10' && (p.price < 3_000_000 || p.price > 10_000_000)) return false;
    if (priceRange === 'OVER_10' && p.price <= 10_000_000) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      if (!p.name.toLowerCase().includes(q) && !p.shortSpec.toLowerCase().includes(q)) return false;
    }
    return true;
  }).sort((a, b) => {
    if (sortBy === 'PRICE_ASC') return a.price - b.price;
    if (sortBy === 'PRICE_DESC') return b.price - a.price;
    return 0;
  });

  return (
    <div className="mx-auto max-w-6xl px-8 py-9">
      {/* Minimalist Filter Row 1 */}
      <div
        className="flex flex-wrap items-center justify-between gap-4 pb-4"
        style={{ borderBottom: `1px solid ${t.line}` }}
      >
        <div className="flex flex-wrap items-center gap-6 text-[13.5px]">
          {(
            [
              ['ALL', `Tất cả (${PREVIEW_PRODUCTS.length})`],
              ['CORE', 'Lõi PC'],
              ['EXPANSION', 'Mở rộng nội bộ'],
              ['PERIPHERAL', 'Màn hình & Ngoại vi'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setTierFilter(id);
                setCatFilter('ALL');
              }}
              className="border-0 bg-transparent p-0 font-medium transition-colors"
              style={{
                color: tierFilter === id ? t.fg : t.muted,
                borderBottom: tierFilter === id ? `1.5px solid ${t.fg}` : '1.5px solid transparent',
                paddingBottom: '4px',
              }}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Search + Brand + Price + Sort + In Stock */}
        <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
          <div
            className="flex h-8 items-center gap-2 rounded-full px-3"
            style={{ backgroundColor: t.surface, border: `1px solid ${t.line}` }}
          >
            <Search size={13} style={{ color: t.muted }} />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm CPU, VGA, màn hình..."
              className="w-40 border-0 bg-transparent text-[12.5px] outline-none"
              style={{ color: t.fg }}
            />
          </div>

          <select
            value={brandFilter}
            onChange={(e) => setBrandFilter(e.target.value)}
            className="h-8 rounded-full px-3 text-[12.5px] outline-none"
            style={{ backgroundColor: t.surface, color: t.fg, border: `1px solid ${t.line}` }}
          >
            <option value="ALL">Mọi hãng</option>
            {brands.map((b) => (
              <option key={b} value={b}>{b}</option>
            ))}
          </select>

          <select
            value={priceRange}
            onChange={(e) => setPriceRange(e.target.value)}
            className="h-8 rounded-full px-3 text-[12.5px] outline-none"
            style={{ backgroundColor: t.surface, color: t.fg, border: `1px solid ${t.line}` }}
          >
            <option value="ALL">Mọi tầm giá</option>
            <option value="UNDER_3">Dưới 3 triệu</option>
            <option value="3_10">3 – 10 triệu</option>
            <option value="OVER_10">Trên 10 triệu</option>
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            className="h-8 rounded-full px-3 text-[12.5px] outline-none"
            style={{ backgroundColor: t.surface, color: t.fg, border: `1px solid ${t.line}` }}
          >
            <option value="DEFAULT">Mặc định</option>
            <option value="PRICE_ASC">Giá tăng dần</option>
            <option value="PRICE_DESC">Giá giảm dần</option>
          </select>

          <label
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-3 text-[12px]"
            style={{ backgroundColor: t.surface, color: t.fg2, border: `1px solid ${t.line}` }}
          >
            <button
              type="button"
              role="checkbox"
              aria-checked={inStockOnly}
              onClick={() => setInStockOnly((v) => !v)}
              className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] p-0 transition-colors"
              style={{
                backgroundColor: inStockOnly ? t.ctaBg : t.bg,
                border: `1px solid ${inStockOnly ? t.ctaBg : '#C7C7CC'}`,
                color: t.ctaFg,
              }}
            >
              {inStockOnly && <Check size={11} strokeWidth={3} />}
            </button>
            <span>Còn hàng</span>
          </label>
        </div>
      </div>

      {/* Category Sub-strip (Clean whisper-quiet pills) */}
      <div className="mt-3 mb-8 flex flex-wrap items-center gap-1.5">
        {STOREFRONT_CATS.map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setCatFilter(id)}
            className="rounded-full px-2.5 py-1 text-[11.5px] font-medium transition-colors"
            style={
              catFilter === id
                ? { backgroundColor: t.ctaBg, color: t.ctaFg }
                : { color: t.muted }
            }
          >
            {label}
          </button>
        ))}
      </div>

      {/* Clean Gallery Grid (Click image or title to open ProductDetailDialog) */}
      {filtered.length === 0 ? (
        <div className="py-16 text-center text-[14px]" style={{ color: t.muted }}>
          Không tìm thấy linh kiện phù hợp với bộ lọc hiện tại.
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-x-8 gap-y-12">
          {filtered.map((item) => (
            <article key={item.sku} className="group flex flex-col">
              <button
                type="button"
                onClick={() => onOpenDetail(item)}
                className="mb-4 flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-xl border-0 p-6 transition-transform duration-300 group-hover:scale-[1.01]"
                style={{ backgroundColor: t.imgPedestal }}
              >
                <img
                  src={item.img}
                  alt={item.name}
                  className="max-h-full max-w-full object-contain"
                />
              </button>
              <button
                type="button"
                onClick={() => onOpenDetail(item)}
                className="border-0 bg-transparent p-0 text-left text-[15px] font-semibold tracking-[-0.015em] hover:underline"
                style={{ color: t.fg }}
              >
                {item.name}
              </button>
              <p className="mt-1 mb-2.5 text-[12.5px]" style={{ color: t.muted }}>
                {item.shortSpec}
              </p>
              <div className="mt-auto flex items-center justify-between pt-1">
                <span className="mono text-[14.5px] font-semibold">{formatVnd(item.price)}</span>
                <div className="flex items-center gap-4 text-[12.5px]">
                  <button
                    type="button"
                    onClick={() => onSendToWorkbench(item)}
                    className="border-0 bg-transparent p-0 underline-offset-4 hover:underline"
                    style={{ color: t.muted }}
                  >
                    Lắp thử
                  </button>
                  <button
                    type="button"
                    onClick={() => onAddToCart(item)}
                    className="border-0 bg-transparent p-0 font-medium underline-offset-4 hover:underline"
                    style={{ color: t.fg }}
                  >
                    Thêm giỏ
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

/* ================= 4. WORKBENCH (IMAGE 6 HEADER + CHECKBOX COMPARE + EYE DETAIL + CONFLICT DIALOG) ================= */
const WB_COOLER_CANDIDATES = [
  {
    sku: 'CLR-ID-SE214',
    name: 'ID-COOLING SE-214-XT ARGB',
    brand: 'ID-COOLING',
    spec: 'Tháp khí 150mm · LGA1700/AM5',
    specs: [
      ['Loại tản', 'Tháp khí đơn 4 ống đồng'],
      ['Chiều cao', '150 mm'],
      ['Socket hỗ trợ', 'LGA1700 · AM4 · AM5'],
      ['Độ ồn tối đa', '~26.6 dBA'],
    ] as Array<[string, string]>,
    price: 450_000,
    img: '/assets/parts/products/clr-id-se214.webp',
  },
  {
    sku: 'CLR-TR-PA120',
    name: 'Thermalright Peerless Assassin 120 SE',
    brand: 'Thermalright',
    spec: 'Tháp đôi 155mm · Êm ái',
    specs: [
      ['Loại tản', 'Tháp khí đôi 6 ống đồng'],
      ['Chiều cao', '155 mm'],
      ['Socket hỗ trợ', 'LGA1700 · AM4 · AM5'],
      ['Độ ồn tối đa', '~25.6 dBA'],
    ] as Array<[string, string]>,
    price: 950_000,
    img: '/assets/parts/products/clr-tr-pa120.webp',
  },
  {
    sku: 'CLR-DC-LS520',
    name: 'DeepCool LS520 SE 240mm AIO',
    brand: 'DeepCool',
    spec: 'Tản nước 240mm · Mát & êm',
    specs: [
      ['Loại tản', 'Tản nước All-in-One 240mm'],
      ['Radiator', '240 mm (2×120mm)'],
      ['Socket hỗ trợ', 'LGA1700 · AM4 · AM5'],
      ['Độ ồn tối đa', '~28 dBA'],
    ] as Array<[string, string]>,
    price: 2_190_000,
    img: '/assets/parts/products/clr-dc-ls520.webp',
  },
];

const WB_CORE_SLOTS = [
  { cat: 'CPU', name: 'Intel Core i5-13400F', spec: 'LGA1700 · 65W', price: 4_290_000, status: 'ok' as const },
  { cat: 'Mainboard', name: 'MSI PRO B760M-A WIFI DDR4', spec: 'LGA1700 · Wi-Fi tích hợp', price: 3_290_000, status: 'ok' as const },
  { cat: 'RAM', name: 'Corsair Vengeance LPX 32GB', spec: '2×16GB · DDR4 3200MHz', price: 1_790_000, status: 'ok' as const },
  { cat: 'Card đồ họa', name: 'ASRock Radeon RX 7700 XT 12GB', spec: '12GB VRAM · Dài 266mm', price: 11_290_000, status: 'ok' as const },
  { cat: 'SSD', name: 'WD Black SN770 1TB NVMe', spec: 'PCIe Gen4 · 1TB', price: 1_890_000, status: 'ok' as const },
  { cat: 'Nguồn', name: 'Cooler Master MWE 650W V2', spec: '650W · 80+ Bronze', price: 1_550_000, status: 'ok' as const },
  { cat: 'Vỏ máy', name: 'Xigmatek NYX 3F mATX', spec: 'mATX · GPU tối đa 280mm', price: 790_000, status: 'warn' as const },
  { cat: 'Tản nhiệt', name: '', spec: 'Chưa chọn — bấm chọn từ cột trái', price: 0, status: 'empty' as const },
];

const WB_CONFLICTS = [
  {
    id: 'c1',
    level: 'warn' as const,
    slotLabel: 'Vỏ máy (Xigmatek NYX 3F mATX)',
    message: 'Khoảng trống GPU (266/280mm) khá sát khi gắn kèm quạt hút phía trước.',
    suggestion: 'Cân nhắc đổi sang DeepCool CH370 hoặc Montech Air 100 (hỗ trợ GPU tới 320mm).',
  },
  {
    id: 'c2',
    level: 'warn' as const,
    slotLabel: 'Công suất nguồn (650W)',
    message: 'Tải đỉnh ~380W (58% nguồn) — đang tối ưu, nhưng nên giữ mức 750W nếu sau này nâng GPU dòng XX80.',
    suggestion: 'Có thể giữ nguyên 650W hoặc nâng Corsair RM750e (+1.140.000 ₫).',
  },
];

export function MinimalWorkbenchScreen({
  t,
  onOpenDetail,
  onGoCart,
}: {
  t: DirectionATokens;
  onOpenDetail: (p: PreviewProduct) => void;
  onGoCart: () => void;
}) {
  const [tier, setTier] = useState<'CORE' | 'EXPANSION' | 'PERIPHERAL'>('CORE');
  const [onlyCompatible, setOnlyCompatible] = useState(true);
  const [wbSearch, setWbSearch] = useState('');
  const [wbBrand, setWbBrand] = useState('ALL');
  const [wbSort, setWbSort] = useState<'ASC' | 'DESC'>('ASC');
  const [useIgpu, setUseIgpu] = useState(false);
  const [selectedCooler, setSelectedCooler] = useState<string | null>(null);
  const [checkedCompare, setCheckedCompare] = useState<string[]>([]);
  const [comparePartsOpen, setComparePartsOpen] = useState(false);
  const [conflictDialogOpen, setConflictDialogOpen] = useState(false);

  const filledCount = (useIgpu ? 7 : 7) + (selectedCooler ? 1 : 0);
  const totalPrice =
    WB_CORE_SLOTS.reduce((s, x) => s + (useIgpu && x.cat === 'Card đồ họa' ? 0 : x.price), 0) +
    (selectedCooler ? WB_COOLER_CANDIDATES.find((c) => c.name === selectedCooler)?.price ?? 0 : 0);

  const visibleCands = WB_COOLER_CANDIDATES.filter((c) => {
    if (wbBrand !== 'ALL' && c.brand !== wbBrand) return false;
    if (wbSearch.trim() && !c.name.toLowerCase().includes(wbSearch.trim().toLowerCase())) return false;
    return true;
  }).sort((a, b) => (wbSort === 'ASC' ? a.price - b.price : b.price - a.price));

  function toggleCompareCand(name: string) {
    setCheckedCompare((prev) =>
      prev.includes(name) ? prev.filter((x) => x !== name) : [...prev, name].slice(-2),
    );
  }

  function openCandidateDetail(c: (typeof WB_COOLER_CANDIDATES)[number]) {
    onOpenDetail({
      sku: c.sku,
      name: c.name,
      brand: c.brand,
      tier: 'CORE',
      category: 'COOLER',
      categoryLabel: 'Tản nhiệt CPU',
      shortSpec: c.spec,
      specs: c.specs,
      price: c.price,
      stock: 10,
      img: c.img,
      compatibleNote: 'Tương thích Socket LGA1700 của CPU Intel Core i5-13400F.',
    });
  }

  const comparePair = WB_COOLER_CANDIDATES.filter((c) => checkedCompare.includes(c.name));

  return (
    <div>
      {/* Compact Single-Line Workbench Top Bar */}
      <div
        className="flex flex-wrap items-center justify-end gap-3 px-6 py-2.5"
        style={{ borderBottom: `1px solid ${t.line}` }}
      >

        <div
          className="inline-flex items-center gap-1 rounded-full p-1 text-[12px]"
          style={{ backgroundColor: t.surface, border: `1px solid ${t.line}` }}
        >
          <select
            className="h-7 rounded-full border-0 bg-transparent px-2.5 text-[12px] font-medium outline-none"
            style={{ color: t.fg }}
            defaultValue="gaming_2k_aaa"
          >
            <option value="gaming_2k_aaa">Gaming 2K AAA</option>
            <option value="graphic_design_2d">Thiết kế Đồ họa 2D</option>
            <option value="3d_render_ai">3D Kiến trúc &amp; AI Local</option>
            <option value="office_igpu">Văn phòng (iGPU)</option>
          </select>
          <span className="h-3.5 w-[1px]" style={{ backgroundColor: t.line }} />
          <select
            className="h-7 rounded-full border-0 bg-transparent px-2.5 text-[12px] font-medium outline-none"
            style={{ color: t.fg }}
            defaultValue="26000000"
          >
            <option value="26000000">26 triệu</option>
            <option value="20000000">20 triệu</option>
            <option value="35000000">35 triệu</option>
          </select>
          <button
            type="button"
            onClick={() => setSelectedCooler('Thermalright Peerless Assassin 120 SE')}
            className="inline-flex h-7 items-center gap-1.5 rounded-full px-3 font-semibold"
            style={{ backgroundColor: t.ctaBg, color: t.ctaFg }}
          >
            <Sparkles size={11} />
            <span>Gợi ý tự động</span>
          </button>
        </div>
      </div>

      {/* 38 / 62 Workspace */}
      <div className="grid min-h-[580px] grid-cols-12">
        {/* Left 38%: Full Image 6 Picker Controls (Title, Toggle, Search+Brand+Sort, Compare 2 Items BELOW Search) */}
        <div className="col-span-5 flex flex-col p-6" style={{ borderRight: `1px solid ${t.line}` }}>
          <div className="mb-3 flex items-start justify-between gap-2">
            <div>
              <div className="text-[12px] font-semibold" style={{ color: t.fg }}>
                Chọn Tản nhiệt (COOLER)
              </div>
              <div className="text-[12px]" style={{ color: t.muted }}>
                Chọn món phù hợp
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOnlyCompatible((v) => !v)}
              className="inline-flex items-center gap-2 rounded-full px-2.5 py-1 text-[11.5px] font-medium"
              style={{
                backgroundColor: onlyCompatible ? t.ctaBg : t.surface,
                color: onlyCompatible ? t.ctaFg : t.fg2,
                border: `1px solid ${t.line}`,
              }}
            >
              <span>Chỉ món hợp</span>
              <span className="text-[10px] opacity-80">{onlyCompatible ? 'Bật' : 'Tắt'}</span>
            </button>
          </div>

          {/* Search + Brand + Sort Row */}
          <div className="flex flex-wrap items-center gap-2">
            <div
              className="flex h-8 min-w-[140px] flex-1 items-center gap-2 rounded-full px-3"
              style={{ backgroundColor: t.surface, border: `1px solid ${t.line}` }}
            >
              <Search size={13} style={{ color: t.muted }} />
              <input
                value={wbSearch}
                onChange={(e) => setWbSearch(e.target.value)}
                placeholder="Tìm tản nhiệt..."
                className="w-full border-0 bg-transparent text-[12.5px] outline-none"
                style={{ color: t.fg }}
              />
            </div>
            <select
              value={wbBrand}
              onChange={(e) => setWbBrand(e.target.value)}
              className="h-8 rounded-full px-2.5 text-[12px] outline-none"
              style={{ backgroundColor: t.surface, color: t.fg, border: `1px solid ${t.line}` }}
            >
              <option value="ALL">Mọi hãng</option>
              <option value="ID-COOLING">ID-COOLING</option>
              <option value="Thermalright">Thermalright</option>
              <option value="DeepCool">DeepCool</option>
            </select>
            <select
              value={wbSort}
              onChange={(e) => setWbSort(e.target.value as 'ASC' | 'DESC')}
              className="h-8 rounded-full px-2.5 text-[12px] outline-none"
              style={{ backgroundColor: t.surface, color: t.fg, border: `1px solid ${t.line}` }}
            >
              <option value="ASC">Giá tăng</option>
              <option value="DESC">Giá giảm</option>
            </select>
          </div>

          {/* Compare 2 Items Button Directly Below Search Row */}
          <div className="mt-2.5 mb-3 flex items-center justify-between text-[12px]">
            <span style={{ color: t.muted }}>Hiển thị {visibleCands.length}/3</span>
            <button
              type="button"
              disabled={checkedCompare.length !== 2}
              onClick={() => setComparePartsOpen(true)}
              className="inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-[12px] font-medium disabled:opacity-45"
              style={
                checkedCompare.length === 2
                  ? { backgroundColor: t.ctaBg, color: t.ctaFg }
                  : { backgroundColor: t.surface, color: t.fg2, border: `1px solid ${t.line}` }
              }
            >
              <GitCompare size={12} />
              <span>So sánh 2 món ({checkedCompare.length}/2)</span>
            </button>
          </div>

          {/* Candidate List WITH Checkbox (for Compare 2) + Eye Icon (for Detail Dialog) */}
          <div style={{ borderTop: `1px solid ${t.line}` }}>
            {visibleCands.map((c) => {
              const isPicked = selectedCooler === c.name;
              const isChecked = checkedCompare.includes(c.name);
              return (
                <div
                  key={c.sku}
                  className="flex items-center justify-between gap-2.5 py-3"
                  style={{ borderBottom: `1px solid ${t.line}` }}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={isChecked}
                      aria-label={`Chọn ${c.name} để so sánh`}
                      onClick={() => toggleCompareCand(c.name)}
                      className="inline-flex h-4 w-4 shrink-0 cursor-pointer items-center justify-center rounded-[4px] p-0 transition-colors"
                      style={{
                        backgroundColor: isChecked ? t.ctaBg : t.bg,
                        border: `1px solid ${isChecked ? t.ctaBg : '#C7C7CC'}`,
                        color: t.ctaFg,
                      }}
                    >
                      {isChecked && <Check size={11} strokeWidth={3} />}
                    </button>
                    <button
                      type="button"
                      onClick={() => openCandidateDetail(c)}
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border-0 p-1"
                      style={{ backgroundColor: t.imgPedestal }}
                    >
                      <img src={c.img} alt={c.name} className="max-h-full max-w-full object-contain" />
                    </button>
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => openCandidateDetail(c)}
                        className="block max-w-full truncate border-0 bg-transparent p-0 text-left text-[13px] font-medium hover:underline"
                        style={{ color: t.fg }}
                      >
                        {c.name}
                      </button>
                      <div className="truncate text-[11.5px]" style={{ color: t.muted }}>{c.spec}</div>
                      <div className="mono text-[12px] font-semibold" style={{ color: t.fg }}>
                        {formatVnd(c.price)}
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      title="Xem thông số chi tiết"
                      aria-label={`Xem thông số ${c.name}`}
                      onClick={() => openCandidateDetail(c)}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-full"
                      style={{ color: t.fg2, border: `1px solid ${t.line}` }}
                    >
                      <Eye size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedCooler(isPicked ? null : c.name)}
                      className="h-8 rounded-full px-3 text-[12px] font-medium"
                      style={
                        isPicked
                          ? { backgroundColor: t.surface, color: t.fg, border: `1px solid ${t.line}` }
                          : { backgroundColor: t.ctaBg, color: t.ctaFg }
                      }
                    >
                      {isPicked ? 'Đã lắp' : 'Lắp'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right 62%: Flat 3-Tab Spec Sheet + Single-Line Conflict Dialog Trigger */}
        <div className="col-span-7 flex flex-col justify-between p-8">
          <div>
            <div
              className="flex flex-wrap items-center justify-between gap-3 pb-4"
              style={{ borderBottom: `1px solid ${t.line}` }}
            >
              <div className="flex items-center gap-6 text-[13.5px]">
                {(
                  [
                    ['CORE', 'Lõi PC'],
                    ['EXPANSION', 'Mở rộng'],
                    ['PERIPHERAL', 'Ngoại vi'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setTier(id)}
                    className="border-0 bg-transparent p-0 font-medium"
                    style={{
                      color: tier === id ? t.fg : t.muted,
                      borderBottom: tier === id ? `1.5px solid ${t.fg}` : '1.5px solid transparent',
                      paddingBottom: '4px',
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <span className="text-[12px]" style={{ color: t.muted }}>
                Tích 2 món bên trái để so sánh
              </span>
            </div>

            {tier === 'CORE' ? (
              <div>
                {WB_CORE_SLOTS.map((slot) => {
                  const isGpu = slot.cat === 'Card đồ họa';
                  const isCooler = slot.cat === 'Tản nhiệt';
                  const displayName =
                    isGpu && useIgpu
                      ? 'Dùng đồ họa tích hợp sẵn trên CPU'
                      : isCooler && selectedCooler
                        ? selectedCooler
                        : slot.name;
                  const displayPrice =
                    isGpu && useIgpu
                      ? 0
                      : isCooler && selectedCooler
                        ? WB_COOLER_CANDIDATES.find((c) => c.name === selectedCooler)?.price ?? 0
                        : slot.price;

                  return (
                    <div
                      key={slot.cat}
                      className="grid grid-cols-[100px_minmax(0,1fr)_auto] items-center gap-3 py-2.5 text-[13px]"
                      style={{ borderBottom: `1px solid ${t.line}` }}
                    >
                      <span style={{ color: t.muted }}>{slot.cat}</span>
                      <div className="min-w-0">
                        {displayName ? (
                          <>
                            <div className="truncate font-medium" style={{ color: t.fg }}>
                              {displayName}
                            </div>
                            <div className="truncate text-[11.5px]" style={{ color: t.muted }}>
                              {isGpu && useIgpu ? 'Miễn trừ card đồ họa rời' : slot.spec}
                            </div>
                          </>
                        ) : (
                          <span className="italic" style={{ color: t.muted }}>
                            {slot.spec}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2.5">
                        {isGpu && (
                          <button
                            type="button"
                            onClick={() => setUseIgpu((v) => !v)}
                            className="rounded-full px-2.5 py-0.5 text-[11px] font-medium"
                            style={{
                              backgroundColor: useIgpu ? t.ctaBg : t.surface,
                              color: useIgpu ? t.ctaFg : t.fg2,
                              border: `1px solid ${t.line}`,
                            }}
                          >
                            Dùng iGPU
                          </button>
                        )}
                        {slot.status === 'warn' && (
                          <button
                            type="button"
                            onClick={() => setConflictDialogOpen(true)}
                            title="Bấm xem chi tiết cảnh báo"
                            className="inline-flex h-6 w-6 items-center justify-center rounded-full"
                            style={{ backgroundColor: t.warnBg, color: t.warn }}
                          >
                            <AlertTriangle size={12} />
                          </button>
                        )}
                        <span
                          className="mono text-[13px] font-medium"
                          style={{ color: displayPrice ? t.fg : t.muted }}
                        >
                          {displayPrice > 0 ? formatVnd(displayPrice) : isGpu && useIgpu ? '0 ₫' : '—'}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="py-12 text-center text-[13px]" style={{ color: t.muted }}>
                Chưa chọn linh kiện nhóm {tier === 'EXPANSION' ? 'Mở rộng nội bộ' : 'Màn hình & Ngoại vi'}.
              </div>
            )}
          </div>

          {/* Single-Line Compact Conflict Trigger + Minimalist Live Benchmark + Total Bar */}
          <div className="mt-5 space-y-4">
            <button
              type="button"
              onClick={() => setConflictDialogOpen(true)}
              className="flex w-full items-center justify-between gap-3 rounded-xl px-3.5 py-2 text-left text-[12px]"
              style={{ backgroundColor: t.warnBg, color: t.warn }}
            >
              <span className="inline-flex items-center gap-2 truncate font-medium">
                <AlertTriangle size={13} className="shrink-0" />
                Có {WB_CONFLICTS.length} lưu ý tối ưu phần cứng (Vỏ máy &amp; Nguồn)
              </span>
              <span className="shrink-0 font-semibold underline">
                Xem chi tiết ({WB_CONFLICTS.length})
              </span>
            </button>

            <div className="flex flex-wrap items-baseline justify-between gap-4 pt-3" style={{ borderTop: `1px solid ${t.line}` }}>
              <div className="flex items-baseline gap-6">
                <div>
                  <div className="text-[11px]" style={{ color: t.muted }}>Valorant 1080p</div>
                  <div className="mono text-[17px] font-semibold">{useIgpu ? '~75 FPS' : '~285 FPS'}</div>
                </div>
                <div>
                  <div className="text-[11px]" style={{ color: t.muted }}>AAA 2K High</div>
                  <div className="mono text-[17px] font-semibold">{useIgpu ? '~24 FPS' : '~82 FPS'}</div>
                </div>
                <div>
                  <div className="text-[11px]" style={{ color: t.muted }}>Công suất &amp; Độ ồn</div>
                  <div className="mono text-[17px] font-semibold">{useIgpu ? '145W · 29 dB' : '380W · 34 dB'}</div>
                </div>
              </div>
              <span className="text-[12px] font-medium" style={{ color: t.ok }}>
                {selectedCooler ? 'Đủ 8/8 · Tương thích hoàn toàn' : 'Tạm tính (7/8 món)'}
              </span>
            </div>

            <div className="flex items-center justify-between gap-3 pt-3" style={{ borderTop: `1px solid ${t.line}` }}>
              <div>
                <div className="text-[11.5px]" style={{ color: t.muted }}>Tổng tạm tính</div>
                <div className="mono text-[22px] font-semibold tracking-[-0.02em]">
                  {formatVnd(totalPrice)}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  className="h-9 rounded-full px-4 text-[12.5px] font-medium"
                  style={{ color: t.fg2, border: `1px solid ${t.line}` }}
                >
                  Lưu cấu hình
                </button>
                <button
                  type="button"
                  onClick={onGoCart}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full px-5 text-[12.5px] font-semibold"
                  style={{ backgroundColor: t.ctaBg, color: t.ctaFg }}
                >
                  <ShoppingBag size={13} />
                  <span>Thêm vào giỏ</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <PreviewComparePartsDialog
        t={t}
        open={comparePartsOpen}
        parts={comparePair}
        onClose={() => setComparePartsOpen(false)}
        onSelectPart={(name) => setSelectedCooler(name)}
      />

      <PreviewConflictDialog
        t={t}
        open={conflictDialogOpen}
        items={WB_CONFLICTS}
        onClose={() => setConflictDialogOpen(false)}
      />
    </div>
  );
}

/* ================= 5. SAVED BUILDS (COMPARE IN DIALOG + EYE DETAIL + CONFIRM DELETE) ================= */
export function MinimalSavedScreen({
  t,
  savedItems,
  onUpdateSaved,
  onDeleteSaved,
  onAddToCart,
  onOpenWorkbench,
}: {
  t: DirectionATokens;
  savedItems: SavedBuildSample[];
  onUpdateSaved: (id: string, name: string, notes: string) => void;
  onDeleteSaved: (id: string) => void;
  onAddToCart: (item: SavedBuildSample) => void;
  onOpenWorkbench: () => void;
}) {
  const [selectedCompare, setSelectedCompare] = useState<string[]>(['sb1', 'sb2']);
  const [compareDialogOpen, setCompareDialogOpen] = useState(false);
  const [detailItem, setDetailItem] = useState<SavedBuildSample | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<SavedBuildSample | null>(null);

  function toggleCompare(id: string) {
    setSelectedCompare((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id].slice(-3),
    );
  }

  const comparedList = savedItems.filter((s) => selectedCompare.includes(s.id));

  return (
    <div className="mx-auto max-w-5xl px-8 py-10">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-[0.12em]" style={{ color: t.muted }}>
            Thư viện cá nhân
          </div>
          <h1 className="mt-1 mb-0 text-[26px] font-semibold tracking-[-0.03em]">
            Cấu hình đã lưu ({savedItems.length})
          </h1>
        </div>
        <button
          type="button"
          disabled={comparedList.length < 2}
          onClick={() => setCompareDialogOpen(true)}
          className="inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-[12.5px] font-medium disabled:opacity-45"
          style={{ backgroundColor: t.ctaBg, color: t.ctaFg }}
        >
          <GitCompare size={13} />
          <span>So sánh {comparedList.length} cấu hình</span>
        </button>
      </div>

      {/* Hairline List — Does NOT get pushed down when comparing */}
      <div style={{ borderTop: `1px solid ${t.line}` }}>
        {savedItems.map((item) => {
          const isSel = selectedCompare.includes(item.id);
          return (
            <div
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-4 py-6"
              style={{ borderBottom: `1px solid ${t.line}` }}
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setDetailItem(item)}
                    className="border-0 bg-transparent p-0 text-left text-[16px] font-semibold tracking-[-0.015em] hover:underline"
                    style={{ color: t.fg }}
                  >
                    {item.name}
                  </button>
                  <span className="text-[12px]" style={{ color: t.ok }}>· {item.status}</span>
                </div>
                <p className="mt-1.5 mb-1 text-[13px]" style={{ color: t.fg2 }}>
                  {item.partsSummary}
                </p>
                <div className="flex flex-wrap items-center gap-4 text-[12px]" style={{ color: t.muted }}>
                  <span>{item.fps}</span>
                  <span>Lưu ngày {item.date}</span>
                  <span>{item.slots.length} linh kiện</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="mono mr-2 text-[18px] font-semibold">{formatVnd(item.price)}</div>
                <button
                  type="button"
                  onClick={() => toggleCompare(item.id)}
                  className="inline-flex h-8 items-center gap-1 rounded-full px-3 text-[12px] font-medium"
                  style={
                    isSel
                      ? { backgroundColor: t.ctaBg, color: t.ctaFg }
                      : { color: t.fg2, border: `1px solid ${t.line}` }
                  }
                >
                  {isSel && <Check size={12} />}
                  <span>So sánh</span>
                </button>
                <button
                  type="button"
                  title="Xem đầy đủ linh kiện, sửa ghi chú & kiểm tra giá"
                  aria-label={`Xem chi tiết ${item.name}`}
                  onClick={() => setDetailItem(item)}
                  className="inline-flex h-8 items-center gap-1 rounded-full px-3 text-[12px] font-medium"
                  style={{ color: t.fg, border: `1px solid ${t.line}` }}
                >
                  <Eye size={13} />
                  <span>Chi tiết</span>
                </button>
                <button
                  type="button"
                  title="Xóa cấu hình"
                  aria-label={`Xóa ${item.name}`}
                  onClick={() => setConfirmDelete(item)}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full"
                  style={{ color: t.err, border: `1px solid ${t.line}` }}
                >
                  <Trash2 size={13} />
                </button>
                <button
                  type="button"
                  onClick={() => onAddToCart(item)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-[12px] font-semibold"
                  style={{ backgroundColor: t.ctaBg, color: t.ctaFg }}
                >
                  <ShoppingBag size={12} />
                  <span>Đặt mua</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <PreviewSavedDetailDialog
        t={t}
        item={detailItem}
        onClose={() => setDetailItem(null)}
        onUpdate={onUpdateSaved}
        onAddToCart={onAddToCart}
        onOpenWorkbench={onOpenWorkbench}
      />

      <PreviewCompareBuildsDialog
        t={t}
        open={compareDialogOpen}
        builds={comparedList}
        onClose={() => setCompareDialogOpen(false)}
      />

      <PreviewConfirmDialog
        t={t}
        open={Boolean(confirmDelete)}
        title="Xác nhận xóa cấu hình đã lưu?"
        description={`Cấu hình "${confirmDelete?.name ?? ''}" sẽ bị xóa khỏi thư viện cá nhân. Thao tác này không thể hoàn tác.`}
        confirmLabel="Xác nhận xóa"
        onCancel={() => setConfirmDelete(null)}
        onConfirm={() => {
          if (confirmDelete) {
            onDeleteSaved(confirmDelete.id);
            setConfirmDelete(null);
          }
        }}
      />
    </div>
  );
}

/* ================= 6. CART + DELIVERY INFO (SYNCED WITH PROFILE) + 6-STATUS ORDERS ================= */
const ORDER_STEPS = [
  { key: 'PENDING_CONFIRMATION', label: 'Chờ xác nhận', time: '14:20' },
  { key: 'CONFIRMED', label: 'Đã xác nhận', time: '14:25' },
  { key: 'ASSEMBLING', label: 'Đang lắp ráp', time: '15:10' },
  { key: 'SHIPPING', label: 'Đang giao', time: 'Dự kiến mai' },
  { key: 'DELIVERED', label: 'Đã giao', time: '—' },
];

export function MinimalCartOrdersScreen({
  t,
  user,
  onOpenAuth,
  onOpenProfile,
}: {
  t: DirectionATokens;
  user: PreviewUser | null;
  onOpenAuth: () => void;
  onOpenProfile: () => void;
}) {
  const [subTab, setSubTab] = useState<'cart' | 'orders'>('cart');
  const [paymentMethod, setPaymentMethod] = useState<'VIETQR' | 'COD'>('VIETQR');
  const [recipientName, setRecipientName] = useState(user?.fullName ?? '');
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [address, setAddress] = useState(user?.defaultAddress ?? '');
  const [orderNote, setOrderNote] = useState('Giao giờ hành chính, test kỹ trước khi đóng thùng.');
  const [orderStatus, setOrderStatus] = useState<'PENDING_CONFIRMATION' | 'CONFIRMED' | 'ASSEMBLING' | 'CANCELLED'>('ASSEMBLING');
  const [cancelConfirmOpen, setCancelConfirmOpen] = useState(false);
  const [expandedBundle, setExpandedBundle] = useState(false);
  const [sepayStage, setSepayStage] = useState<'idle' | 'awaiting' | 'paid'>('idle');
  const [sepayCountdown, setSepayCountdown] = useState(600);
  const [checkingSepay, setCheckingSepay] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  useEffect(() => {
    if (user) {
      setRecipientName(user.fullName);
      setPhone(user.phone);
      setAddress(user.defaultAddress);
    }
  }, [user]);

  useEffect(() => {
    if (sepayStage !== 'awaiting') return;
    const timer = window.setInterval(() => {
      setSepayCountdown((sec) => (sec > 0 ? sec - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [sepayStage]);

  function copySepayText(key: string, val: string) {
    if (navigator.clipboard) {
      void navigator.clipboard.writeText(val).catch(() => {});
    }
    setCopiedField(key);
    window.setTimeout(() => setCopiedField((cur) => (cur === key ? null : cur)), 1600);
  }

  function handleCheckSepayNow() {
    setCheckingSepay(true);
    window.setTimeout(() => setCheckingSepay(false), 750);
  }

  function handleSimulateSepayPaid() {
    setSepayStage('paid');
    setOrderStatus('CONFIRMED');
    setSubTab('orders');
  }

  const sepayMins = String(Math.floor(sepayCountdown / 60)).padStart(2, '0');
  const sepaySecs = String(sepayCountdown % 60).padStart(2, '0');
  const sepayPct = Math.max(0, Math.min(100, (sepayCountdown / 600) * 100));

  return (
    <div className="mx-auto max-w-5xl px-8 py-10">
      <div
        className="mb-8 flex items-center gap-6 pb-4 text-[14px]"
        style={{ borderBottom: `1px solid ${t.line}` }}
      >
        <button
          type="button"
          onClick={() => {
            setSepayStage('idle');
            setSubTab('cart');
          }}
          className="border-0 bg-transparent p-0 font-semibold"
          style={{ color: subTab === 'cart' ? t.fg : t.muted }}
        >
          Giỏ hàng (2)
        </button>
        <button
          type="button"
          onClick={() => {
            setSepayStage('idle');
            setSubTab('orders');
          }}
          className="border-0 bg-transparent p-0 font-semibold"
          style={{ color: subTab === 'orders' ? t.fg : t.muted }}
        >
          Đơn hàng (1)
        </button>
      </div>

      {subTab === 'cart' && sepayStage === 'awaiting' ? (
        <div
          className="mx-auto max-w-3xl overflow-hidden rounded-2xl"
          style={{ backgroundColor: t.bg, border: `1px solid ${t.line}` }}
        >
          {/* Thin countdown bar */}
          <div className="h-1 w-full" style={{ backgroundColor: t.surface }}>
            <div
              className="h-full transition-[width] duration-700 ease-linear"
              style={{ width: `${sepayPct}%`, backgroundColor: t.ctaBg }}
            />
          </div>

          <div
            className="flex flex-wrap items-center justify-between gap-3 px-6 py-4"
            style={{ borderBottom: `1px solid ${t.line}` }}
          >
            <div>
              <h2 className="m-0 text-[18px] font-semibold tracking-[-0.02em]">
                Thanh toán chuyển khoản SePay VietQR
              </h2>
              <p className="mt-0.5 mb-0 text-[12.5px]" style={{ color: t.muted }}>
                Mã đơn <span className="mono font-semibold" style={{ color: t.fg }}>#SPC-2026-0194</span> · Tạm giữ kho 10 phút, tự động xác nhận qua SePay Webhook
              </p>
            </div>
            <span
              className="mono inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-semibold"
              style={{
                backgroundColor: sepayCountdown > 0 ? t.warnBg : t.errBg,
                color: sepayCountdown > 0 ? t.warn : t.err,
              }}
            >
              <Clock size={13} />
              <span>{sepayCountdown > 0 ? `Giữ kho ${sepayMins}:${sepaySecs}` : 'Hết hạn giữ kho'}</span>
            </span>
          </div>

          <div className="grid grid-cols-1 gap-8 p-6 md:grid-cols-[230px_minmax(0,1fr)]">
            <div
              className="flex flex-col items-center justify-center rounded-xl p-4 text-center"
              style={{ backgroundColor: '#FFFFFF', border: `1px solid ${t.line}`, color: '#111111' }}
            >
              <div className="grid h-44 w-44 place-items-center rounded-lg border border-black/10 bg-neutral-50">
                <QrCode size={132} strokeWidth={1.3} className="text-neutral-900" />
              </div>
              <div className="mt-2.5 text-[11px] font-semibold text-neutral-800">
                qr.sepay.vn · VietQR 24/7
              </div>
              <div className="mt-0.5 text-[10.5px] text-neutral-500">
                Quét bằng App Ngân hàng bất kỳ
              </div>
            </div>

            <div className="flex flex-col justify-between gap-4">
              <div className="text-[13px]" style={{ borderTop: `1px solid ${t.line}` }}>
                {[
                  { key: 'bank', label: 'Ngân hàng thụ hưởng', value: 'MBBank · Quân Đội (từ .env)', copyVal: 'MBBank' },
                  { key: 'acc', label: 'Số tài khoản', value: 'SEPAY_ACCOUNT_NUMBER', copyVal: '098765432100', mono: true },
                  { key: 'holder', label: 'Chủ tài khoản', value: 'SEPAY_ACCOUNT_NAME', copyVal: 'SMART PC BUILDER' },
                  { key: 'amt', label: 'Số tiền chính xác', value: '32.130.000 ₫', copyVal: '32130000', mono: true, strong: true },
                  { key: 'des', label: 'Nội dung chuyển khoản', value: 'SPC20260194', copyVal: 'SPC20260194', mono: true, strong: true },
                ].map((row) => (
                  <div
                    key={row.key}
                    className="flex items-center justify-between gap-3 py-2.5"
                    style={{ borderBottom: `1px solid ${t.line}` }}
                  >
                    <span style={{ color: t.muted }}>{row.label}</span>
                    <div className="flex items-center gap-2">
                      <span
                        className={`${row.mono ? 'mono' : ''} ${row.strong ? 'font-semibold' : 'font-medium'}`}
                        style={{ color: t.fg }}
                      >
                        {row.value}
                      </span>
                      <button
                        type="button"
                        onClick={() => copySepayText(row.key, row.copyVal)}
                        title="Sao chép"
                        aria-label={`Sao chép ${row.label}`}
                        className="inline-flex h-6 w-6 items-center justify-center rounded-full border-0 p-0"
                        style={{ backgroundColor: t.surface, color: copiedField === row.key ? t.ok : t.muted }}
                      >
                        {copiedField === row.key ? <Check size={11} /> : <Copy size={11} />}
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div
                className="flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-[12px]"
                style={{ backgroundColor: t.surface, color: t.fg2 }}
              >
                <span
                  className="inline-block h-2 w-2 shrink-0 animate-pulse rounded-full"
                  style={{ backgroundColor: t.ok }}
                />
                <span>Đang lắng nghe thông báo từ SePay (tự động kiểm tra mỗi 5 giây)...</span>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleCheckSepayNow}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-[12.5px] font-medium"
                  style={{ color: t.fg, border: `1px solid ${t.line}`, backgroundColor: t.bg }}
                >
                  <RefreshCw size={13} className={checkingSepay ? 'animate-spin' : ''} />
                  <span>{checkingSepay ? 'Đang kiểm tra...' : 'Kiểm tra thanh toán ngay'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleSimulateSepayPaid}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-[12px] font-semibold"
                  style={{ backgroundColor: t.ctaBg, color: t.ctaFg }}
                >
                  <Check size={13} />
                  <span>Mô phỏng Webhook SePay báo đã nhận tiền</span>
                </button>
              </div>
              <div className="text-[11px]" style={{ color: t.muted }}>
                * Thông tin tài khoản ở trên là placeholder minh họa; khi nối môi trường thật sẽ lấy trực tiếp từ <code>SEPAY_BANK_CODE</code>, <code>SEPAY_ACCOUNT_NUMBER</code>, <code>SEPAY_ACCOUNT_NAME</code> trên Backend.
              </div>
            </div>
          </div>
        </div>
      ) : subTab === 'cart' ? (
        <div className="grid grid-cols-12 gap-10">
          {/* Left 7: Clean Cart Items */}
          <div className="col-span-7">
            <div style={{ borderTop: `1px solid ${t.line}` }}>
              {/* Bundle item with expandable details */}
              <div className="py-5" style={{ borderBottom: `1px solid ${t.line}` }}>
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <div className="text-[14.5px] font-medium">
                      Bộ PC Gaming 2K AAA (8 linh kiện lõi)
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-3 text-[12px]" style={{ color: t.muted }}>
                      <span>Đã kiểm chứng tương thích 100%</span>
                      <button
                        type="button"
                        onClick={() => setExpandedBundle((v) => !v)}
                        className="inline-flex items-center gap-1 border-0 bg-transparent p-0 font-medium underline-offset-4 hover:underline"
                        style={{ color: t.fg2 }}
                      >
                        <span>{expandedBundle ? 'Ẩn chi tiết' : 'Xem 8 linh kiện'}</span>
                        {expandedBundle ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center gap-4">
                    <div className="mono text-[15px] font-semibold">{formatVnd(26_440_000)}</div>
                    <button
                      type="button"
                      title="Gỡ khỏi giỏ"
                      aria-label="Gỡ Bộ PC Gaming 2K AAA"
                      className="inline-flex h-7 w-7 items-center justify-center rounded-full border-0 bg-transparent hover:opacity-75"
                      style={{ color: t.muted }}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>

                {expandedBundle && (
                  <div
                    className="mt-4 rounded-xl px-4 py-2"
                    style={{ backgroundColor: t.surface, border: `1px solid ${t.line}` }}
                  >
                    {CONFIG_VERSIONS[0]!.slots.map((s) => (
                      <div
                        key={s.cat}
                        className="grid grid-cols-[90px_minmax(0,1fr)_auto] items-baseline gap-3 py-2 text-[12.5px]"
                        style={{ borderBottom: `1px solid ${t.line}` }}
                      >
                        <span style={{ color: t.muted }}>{s.cat}</span>
                        <div className="min-w-0 truncate">
                          <span className="font-medium" style={{ color: t.fg }}>
                            {s.name}
                          </span>
                          <span className="ml-2 text-[11.5px]" style={{ color: t.muted }}>
                            {s.spec}
                          </span>
                        </div>
                        <span className="mono font-medium" style={{ color: t.fg }}>
                          {formatVnd(s.price)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Standalone peripheral item */}
              <div
                className="flex items-center justify-between gap-4 py-5"
                style={{ borderBottom: `1px solid ${t.line}` }}
              >
                <div>
                  <div className="text-[14.5px] font-medium">
                    ASUS TUF VG27AQ3A 27" 2K 180Hz
                  </div>
                  <div className="mt-0.5 text-[12px]" style={{ color: t.muted }}>
                    Màn hình · Ngoại vi
                  </div>
                </div>
                <div className="flex items-center gap-4">
                  <div className="mono text-[15px] font-semibold">{formatVnd(5_690_000)}</div>
                  <button
                    type="button"
                    title="Gỡ khỏi giỏ"
                    aria-label="Gỡ ASUS TUF VG27AQ3A 27 inch"
                    className="inline-flex h-7 w-7 items-center justify-center rounded-full border-0 bg-transparent hover:opacity-75"
                    style={{ color: t.muted }}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Right 5: Delivery Info + Summary + Payment */}
          <div className="col-span-5 h-fit space-y-5 rounded-2xl p-6" style={{ backgroundColor: t.surface }}>
            {/* Delivery Information (Moved to right checkout column) */}
            <div>
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <span className="text-[13.5px] font-semibold">Thông tin giao hàng</span>
                {user ? (
                  <button
                    type="button"
                    onClick={onOpenProfile}
                    className="border-0 bg-transparent p-0 text-[11.5px] font-medium underline-offset-4 hover:underline"
                    style={{ color: t.fg2 }}
                  >
                    Sửa hồ sơ
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onOpenAuth}
                    className="border-0 bg-transparent p-0 text-[11.5px] font-semibold underline-offset-4 hover:underline"
                    style={{ color: t.fg }}
                  >
                    Đăng nhập
                  </button>
                )}
              </div>

              <div className="space-y-2 text-[12.5px]">
                <div className="grid grid-cols-2 gap-2">
                  <input
                    value={recipientName}
                    onChange={(e) => setRecipientName(e.target.value)}
                    placeholder="Họ tên người nhận *"
                    className="h-9 w-full rounded-lg px-3 outline-none"
                    style={{ backgroundColor: t.bg, color: t.fg, border: `1px solid ${t.line}` }}
                  />
                  <input
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="Số điện thoại *"
                    className="h-9 w-full rounded-lg px-3 outline-none"
                    style={{ backgroundColor: t.bg, color: t.fg, border: `1px solid ${t.line}` }}
                  />
                </div>
                <input
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Địa chỉ giao hàng *"
                  className="h-9 w-full rounded-lg px-3 outline-none"
                  style={{ backgroundColor: t.bg, color: t.fg, border: `1px solid ${t.line}` }}
                />
                <input
                  value={orderNote}
                  onChange={(e) => setOrderNote(e.target.value)}
                  placeholder="Ghi chú giao hàng (tùy chọn)"
                  className="h-9 w-full rounded-lg px-3 outline-none"
                  style={{ backgroundColor: t.bg, color: t.fg, border: `1px solid ${t.line}` }}
                />
              </div>
            </div>

            {/* Payment Method */}
            <div className="grid grid-cols-2 gap-2 pt-4 text-[12px]" style={{ borderTop: `1px solid ${t.line}` }}>
              <button
                type="button"
                onClick={() => setPaymentMethod('VIETQR')}
                className="rounded-xl p-2.5 text-left font-medium"
                style={{
                  backgroundColor: t.bg,
                  border: paymentMethod === 'VIETQR' ? `1.5px solid ${t.fg}` : `1px solid ${t.line}`,
                  color: t.fg,
                }}
              >
                Chuyển khoản VietQR
                <div className="mt-0.5 text-[11px] font-normal" style={{ color: t.muted }}>
                  Giữ kho 10 phút
                </div>
              </button>
              <button
                type="button"
                onClick={() => setPaymentMethod('COD')}
                className="rounded-xl p-2.5 text-left font-medium"
                style={{
                  backgroundColor: t.bg,
                  border: paymentMethod === 'COD' ? `1.5px solid ${t.fg}` : `1px solid ${t.line}`,
                  color: t.fg,
                }}
              >
                Thanh toán COD
                <div className="mt-0.5 text-[11px] font-normal" style={{ color: t.muted }}>
                  Khi nhận máy
                </div>
              </button>
            </div>

            {/* Summary */}
            <div className="space-y-2 pt-4 text-[13px]" style={{ color: t.fg2, borderTop: `1px solid ${t.line}` }}>
              <div className="flex justify-between">
                <span>Tạm tính</span>
                <span className="mono">32.130.000 ₫</span>
              </div>
              <div className="flex justify-between">
                <span>Lắp ráp &amp; kiểm thử</span>
                <span style={{ color: t.ok }}>Miễn phí</span>
              </div>
              <div
                className="flex justify-between pt-2.5 text-[16px] font-semibold"
                style={{ color: t.fg, borderTop: `1px solid ${t.line}` }}
              >
                <span>Tổng cộng</span>
                <span className="mono">32.130.000 ₫</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                if (!user) {
                  onOpenAuth();
                } else if (paymentMethod === 'VIETQR') {
                  setSepayCountdown(600);
                  setSepayStage('awaiting');
                } else {
                  setSepayStage('idle');
                  setOrderStatus('PENDING_CONFIRMATION');
                  setSubTab('orders');
                }
              }}
              className="h-10 w-full rounded-full text-[13px] font-semibold"
              style={{ backgroundColor: t.ctaBg, color: t.ctaFg }}
            >
              {user ? 'Xác nhận đặt đơn' : 'Đăng nhập để đặt đơn'}
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-8">
          {sepayStage === 'paid' && (
            <div
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-3 text-[13px]"
              style={{ backgroundColor: t.okBg, color: t.ok }}
            >
              <span className="inline-flex items-center gap-2 font-medium">
                <Check size={15} />
                SePay đã xác nhận thanh toán thành công · Đơn tự động chuyển sang Đã xác nhận
              </span>
              <span className="mono text-[11.5px] opacity-85">PAID · VietQR</span>
            </div>
          )}

          <div className="pb-6" style={{ borderBottom: `1px solid ${t.line}` }}>
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 text-[12px]" style={{ color: t.muted }}>
                  <span className="mono font-semibold" style={{ color: t.fg }}>#SPC-2026-0194</span>
                  <span>· Đặt ngày 24/12/2026 · {recipientName || 'Nguyễn Minh Phúc'} ({phone || '0909 123 456'})</span>
                </div>
                <h2 className="mt-1.5 mb-0 text-[20px] font-semibold tracking-[-0.02em]">
                  {orderStatus === 'CANCELLED'
                    ? 'Đơn hàng đã hủy (đã hoàn tồn kho)'
                    : orderStatus === 'CONFIRMED'
                      ? 'Đã xác nhận thanh toán · Chờ kỹ thuật viên lắp ráp'
                      : orderStatus === 'PENDING_CONFIRMATION'
                        ? 'Chờ xác nhận đơn COD'
                        : 'Đang lắp ráp & kiểm thử vận hành'}
                </h2>
              </div>
              <div className="flex items-center gap-3">
                <span className="mono text-[18px] font-semibold">32.130.000 ₫</span>
                {orderStatus !== 'CANCELLED' && (
                  <button
                    type="button"
                    onClick={() => setCancelConfirmOpen(true)}
                    className="h-8 rounded-full px-3.5 text-[12px] font-medium"
                    style={{ color: t.err, border: `1px solid ${t.line}` }}
                  >
                    Hủy đơn
                  </button>
                )}
              </div>
            </div>

            {orderStatus !== 'CANCELLED' && (
              <div className="mt-8 grid grid-cols-5 gap-4">
                {ORDER_STEPS.map((st, idx) => {
                  const activeIdx =
                    orderStatus === 'PENDING_CONFIRMATION'
                      ? 0
                      : orderStatus === 'CONFIRMED'
                        ? 1
                        : 2;
                  const done = idx <= activeIdx;
                  const current = idx === activeIdx;
                  return (
                    <div key={st.key} className="flex flex-col gap-1.5">
                      <div
                        className="h-[2.5px] w-full rounded-full"
                        style={{ backgroundColor: done ? t.fg : t.line }}
                      />
                      <div className="mt-1 flex items-center gap-1.5 text-[12.5px] font-medium">
                        {current && (
                          <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ backgroundColor: t.ok }} />
                        )}
                        <span style={{ color: done ? t.fg : t.muted }}>{st.label}</span>
                      </div>
                      <span className="mono text-[11px]" style={{ color: t.muted }}>{st.time}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 text-[13px]" style={{ color: t.fg2 }}>
            <span className="inline-flex items-center gap-2">
              <Package size={15} style={{ color: t.muted }} />
              Giao tới: {address || '268 Lý Thường Kiệt, Quận 10, TP.HCM'}
            </span>
            <span className="inline-flex items-center gap-2" style={{ color: t.muted }}>
              <Truck size={15} />
              Dự kiến bàn giao vận chuyển trong 24h
            </span>
          </div>

          <PreviewConfirmDialog
            t={t}
            open={cancelConfirmOpen}
            title="Xác nhận hủy đơn hàng #SPC-2026-0194?"
            description="Đơn hàng đang ở trạng thái chuẩn bị lắp ráp. Nếu hủy, hệ thống sẽ hoàn toàn bộ linh kiện về kho."
            confirmLabel="Xác nhận hủy đơn"
            onCancel={() => setCancelConfirmOpen(false)}
            onConfirm={() => {
              setOrderStatus('CANCELLED');
              setCancelConfirmOpen(false);
            }}
          />
        </div>
      )}
    </div>
  );
}

/* ================= 7. ADMIN STUDIO (INVENTORY 3-TIER + ORDERS 6-STATUS) ================= */
interface AdminInventoryRow {
  sku: string;
  name: string;
  cat: string;
  stock: number;
  price: number;
  hidden?: boolean;
}

const INITIAL_ADMIN_ROWS: AdminInventoryRow[] = [
  { sku: 'CPU-INT-13400F', name: 'Intel Core i5-13400F', cat: 'CPU · Lõi PC', stock: 12, price: 4_290_000 },
  { sku: 'GPU-AMD-7700XT-12G', name: 'ASRock Radeon RX 7700 XT 12GB', cat: 'GPU · Lõi PC', stock: 8, price: 11_290_000 },
  { sku: 'MON-DELL-27QHD-SRGB', name: 'Dell UltraSharp U2724D 27" 2K', cat: 'Màn hình · Ngoại vi', stock: 3, price: 7_490_000 },
];

const SAMPLE_IMPORT_JSON = `[
  {
    "externalSku": "CPU-INT-12100",
    "name": "Intel Core i3-12100",
    "brand": "Intel",
    "category": "CPU",
    "priceVnd": 2890000,
    "stockQuantity": 10
  },
  {
    "externalSku": "MON-LG-24MR400",
    "name": "LG 24MR400-B 23.8\\" FHD IPS 100Hz",
    "brand": "LG",
    "category": "MONITOR",
    "priceVnd": 2290000,
    "stockQuantity": 14
  }
]`;

const SAMPLE_IMPORT_CSV = `externalSku,name,brand,category,priceVnd,stockQuantity
CPU-INT-12100,Intel Core i3-12100,Intel,CPU,2890000,10
MON-LG-24MR400,LG 24MR400-B 23.8 FHD IPS 100Hz,LG,MONITOR,2290000,14`;

const REVENUE_SERIES_7D = {
  labels: ['19/12', '20/12', '21/12', '22/12', '23/12', '24/12', '25/12'],
  bundles: [26.4, 52.8, 0, 32.1, 48.2, 26.4, 32.1],
  singles: [4.2, 7.5, 6.8, 11.2, 3.6, 5.7, 8.9],
  totalVnd: 265_900_000,
  orderCount: 14,
};

const REVENUE_SERIES_30D = {
  labels: ['26/11', '01/12', '06/12', '11/12', '16/12', '21/12', '25/12'],
  bundles: [95, 112, 84, 146, 128, 162, 185],
  singles: [24, 31, 18, 29, 35, 28, 42],
  totalVnd: 1_119_000_000,
  orderCount: 52,
};

export function MinimalAdminScreen({ t }: { t: DirectionATokens }) {
  const [adminTab, setAdminTab] = useState<'overview' | 'inventory' | 'workloads' | 'orders'>('overview');
  const [chartRange, setChartRange] = useState<'7d' | '30d'>('7d');
  const [rows, setRows] = useState<AdminInventoryRow[]>(INITIAL_ADMIN_ROWS);
  const [showHiddenRows, setShowHiddenRows] = useState(false);
  const [editItem, setEditItem] = useState<AdminInventoryRow | null>(null);
  const [editName, setEditName] = useState('');
  const [editStock, setEditStock] = useState(0);
  const [editPrice, setEditPrice] = useState(0);
  const [addDialogOpen, setAddDialogOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newSku, setNewSku] = useState('');
  const [newBrand, setNewBrand] = useState('Intel');
  const [newTier, setNewTier] = useState<'Lõi PC' | 'Mở rộng' | 'Ngoại vi'>('Lõi PC');
  const [newCat, setNewCat] = useState('CPU');
  const [newPrice, setNewPrice] = useState(2_990_000);
  const [newStock, setNewStock] = useState(10);
  const [newImageUrl, setNewImageUrl] = useState('/assets/parts/products/cpu-int-12400f.webp');
  const [aiExtractOpen, setAiExtractOpen] = useState(false);
  const [rawSpecText, setRawSpecText] = useState('');
  const [aiExtractDone, setAiExtractDone] = useState(false);
  const [importDialogOpen, setImportDialogOpen] = useState(false);
  const [importFormat, setImportFormat] = useState<'JSON' | 'CSV'>('JSON');
  const [importPayload, setImportPayload] = useState(SAMPLE_IMPORT_JSON);
  const [importFileName, setImportFileName] = useState<string | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [confirmHideRow, setConfirmHideRow] = useState<AdminInventoryRow | null>(null);

  // Workload CRUD State (no hardcoded WORKLOAD_LABELS)
  const [workloads, setWorkloads] = useState<PreviewWorkloadRow[]>(INITIAL_WORKLOADS);
  const [workloadDialogOpen, setWorkloadDialogOpen] = useState(false);
  const [editingWorkloadId, setEditingWorkloadId] = useState<string | null>(null);
  const [wlForm, setWlForm] = useState<PreviewWorkloadRow>({
    id: '',
    name: '',
    description: '',
    alphaCpu: 0.5,
    betaPerf: 0.5,
    betaFit: 0.25,
    betaValue: 0.25,
    minRamGb: 16,
    minVramGb: 8,
    minSsdGb: 512,
  });
  const [wlError, setWlError] = useState<string | null>(null);
  const [confirmDeleteWorkload, setConfirmDeleteWorkload] = useState<PreviewWorkloadRow | null>(null);

  const activeRows = rows.filter((r) => !r.hidden);
  const hiddenCount = rows.filter((r) => r.hidden).length;
  const visibleRows = showHiddenRows ? rows : activeRows;

  function openEdit(row: AdminInventoryRow) {
    setEditItem(row);
    setEditName(row.name);
    setEditStock(row.stock);
    setEditPrice(row.price);
  }

  function saveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editItem) return;
    setRows((prev) =>
      prev.map((r) =>
        r.sku === editItem.sku
          ? { ...r, name: editName.trim() || r.name, stock: Math.max(0, editStock), price: Math.max(0, editPrice) }
          : r,
      ),
    );
    setEditItem(null);
  }

  function handleRunAiExtract() {
    setNewName('Intel Core i5-14400F (10 nhân 16 luồng, LGA1700)');
    setNewSku('CPU-INT-14400F');
    setNewBrand('Intel');
    setNewTier('Lõi PC');
    setNewCat('CPU');
    setNewPrice(5_190_000);
    setNewStock(12);
    setAiExtractDone(true);
  }

  function handleAddSubmit(e: React.FormEvent) {
    e.preventDefault();
    const sku = newSku.trim() || `SKU-${Date.now()}`;
    const name = newName.trim() || 'Linh kiện mới';
    setRows((prev) => [
      { sku, name, cat: `${newCat} · ${newTier}`, stock: Math.max(0, newStock), price: Math.max(0, newPrice) },
      ...prev,
    ]);
    setNewName('');
    setNewSku('');
    setNewPrice(2_990_000);
    setNewStock(10);
    setRawSpecText('');
    setAiExtractDone(false);
    setAiExtractOpen(false);
    setAddDialogOpen(false);
  }

  function openCreateWorkload() {
    setEditingWorkloadId(null);
    setWlError(null);
    setWlForm({
      id: '',
      name: '',
      description: '',
      alphaCpu: 0.5,
      betaPerf: 0.5,
      betaFit: 0.25,
      betaValue: 0.25,
      minRamGb: 16,
      minVramGb: 8,
      minSsdGb: 512,
    });
    setWorkloadDialogOpen(true);
  }

  function openEditWorkload(wl: PreviewWorkloadRow) {
    setEditingWorkloadId(wl.id);
    setWlError(null);
    setWlForm({ ...wl });
    setWorkloadDialogOpen(true);
  }

  function handleSaveWorkload(e: React.FormEvent) {
    e.preventDefault();
    const slug = wlForm.id.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_');
    if (!slug) {
      setWlError('Mã định danh (slug) không được để trống.');
      return;
    }
    if (!wlForm.name.trim()) {
      setWlError('Tên nhu cầu không được để trống.');
      return;
    }
    if (!editingWorkloadId && workloads.some((w) => w.id === slug)) {
      setWlError(`Mã "${slug}" đã tồn tại. Vui lòng chọn mã khác.`);
      return;
    }
    const nextRow: PreviewWorkloadRow = {
      ...wlForm,
      id: editingWorkloadId ?? slug,
      name: wlForm.name.trim(),
      description: wlForm.description.trim() || 'Cấu hình tối ưu theo trọng số quản trị viên.',
    };
    if (editingWorkloadId) {
      setWorkloads((prev) => prev.map((w) => (w.id === editingWorkloadId ? nextRow : w)));
    } else {
      setWorkloads((prev) => [...prev, nextRow]);
    }
    setWorkloadDialogOpen(false);
  }

  const series = chartRange === '7d' ? REVENUE_SERIES_7D : REVENUE_SERIES_30D;
  const chartW = 680;
  const chartH = 180;
  const padX = 28;
  const padY = 18;
  const maxVal = Math.max(1, ...series.bundles, ...series.singles) * 1.15;
  const toPts = (vals: number[]) =>
    vals.map((v, i) => ({
      x: vals.length <= 1 ? chartW / 2 : padX + (i * (chartW - padX * 2)) / (vals.length - 1),
      y: chartH - padY - (v / maxVal) * (chartH - padY * 2),
    }));
  const bundlePts = toPts(series.bundles);
  const singlePts = toPts(series.singles);
  const mkLine = (pts: Array<{ x: number; y: number }>) =>
    pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const mkArea = (pts: Array<{ x: number; y: number }>) =>
    `${mkLine(pts)} L ${pts[pts.length - 1]!.x.toFixed(1)} ${chartH - padY} L ${pts[0]!.x.toFixed(1)} ${chartH - padY} Z`;

  async function handleImportFile(file: File) {
    const text = await file.text();
    const isCsv = file.name.toLowerCase().endsWith('.csv') || file.type === 'text/csv';
    setImportFormat(isCsv ? 'CSV' : 'JSON');
    setImportPayload(text);
    setImportFileName(file.name);
  }

  function handleDownloadSample() {
    const isCsv = importFormat === 'CSV';
    const content = isCsv ? SAMPLE_IMPORT_CSV : SAMPLE_IMPORT_JSON;
    const blob = new Blob([content], { type: isCsv ? 'text/csv;charset=utf-8' : 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = isCsv ? 'mau-linh-kien.csv' : 'mau-linh-kien.json';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  function handleImportSubmit(e: React.FormEvent) {
    e.preventDefault();
    const imported: AdminInventoryRow[] = [
      { sku: 'CPU-INT-12100', name: 'Intel Core i3-12100', cat: 'CPU · Lõi PC', stock: 10, price: 2_890_000 },
      { sku: 'MON-LG-24MR400', name: 'LG 24MR400-B 23.8" FHD IPS 100Hz', cat: 'Màn hình · Ngoại vi', stock: 14, price: 2_290_000 },
    ];
    setRows((prev) => {
      const existingSkus = new Set(prev.map((r) => r.sku));
      const fresh = imported.filter((item) => !existingSkus.has(item.sku));
      return [...fresh, ...prev];
    });
    setImportDialogOpen(false);
  }

  return (
    <div className="mx-auto max-w-5xl px-8 py-10">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-[0.12em]" style={{ color: t.muted }}>
            Khu vực quản trị viên
          </div>
          <h1 className="mt-1 mb-0 text-[24px] font-semibold tracking-[-0.03em]">
            Quản trị SPC Hardware Studio
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ['overview', 'Tổng quan'],
              ['inventory', 'Kho linh kiện'],
              ['workloads', `Nhu cầu (${workloads.length})`],
              ['orders', 'Đơn hàng'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setAdminTab(id)}
              className="h-8 rounded-full px-3.5 text-[12px] font-medium"
              style={
                adminTab === id
                  ? { backgroundColor: t.ctaBg, color: t.ctaFg }
                  : { color: t.fg2, border: `1px solid ${t.line}` }
              }
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* 4 Flat Hairline KPIs (K1) */}
      <div
        className="mb-8 grid grid-cols-4 gap-6 py-5"
        style={{ borderTop: `1px solid ${t.line}`, borderBottom: `1px solid ${t.line}` }}
      >
        <div>
          <div className="text-[11.5px]" style={{ color: t.muted }}>Doanh thu hiệu lực</div>
          <div className="mono mt-1 text-[22px] font-semibold">{formatVnd(series.totalVnd)}</div>
          <div className="mt-0.5 text-[11px]" style={{ color: t.ok }}>+14,2% so với kỳ trước</div>
        </div>
        <div>
          <div className="text-[11.5px]" style={{ color: t.muted }}>Đơn chờ duyệt</div>
          <div className="mono mt-1 text-[22px] font-semibold">3</div>
          <div className="mt-0.5 text-[11px]" style={{ color: t.muted }}>VietQR &amp; COD</div>
        </div>
        <div>
          <div className="text-[11.5px]" style={{ color: t.muted }}>Sắp hết hàng (≤ 5)</div>
          <div className="mono mt-1 text-[22px] font-semibold">
            {activeRows.filter((r) => r.stock <= 5).length + 1}
          </div>
          <div className="mt-0.5 text-[11px]" style={{ color: t.muted }}>
            Trên {51 + activeRows.length} SKU đang bán
          </div>
        </div>
        <div>
          <div className="text-[11.5px]" style={{ color: t.muted }}>Giá trị đơn TB</div>
          <div className="mono mt-1 text-[22px] font-semibold">
            {formatVnd(Math.round(series.totalVnd / Math.max(1, series.orderCount)))}
          </div>
          <div className="mt-0.5 text-[11px]" style={{ color: t.muted }}>
            {series.orderCount} đơn hiệu lực
          </div>
        </div>
      </div>

      {adminTab === 'overview' ? (
        <div className="space-y-8">
          <div className="pb-6" style={{ borderBottom: `1px solid ${t.line}` }}>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="m-0 text-[16px] font-semibold tracking-[-0.015em]">
                  Dòng doanh thu
                </h2>
                <div className="mt-0.5 flex items-center gap-4 text-[11.5px]" style={{ color: t.muted }}>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="inline-block h-2 w-2 rounded-full" style={{ backgroundColor: t.fg }} />
                    Bộ PC đồng bộ
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="inline-block h-2 w-2 rounded-full" style={{ backgroundColor: t.muted }} />
                    Linh kiện lẻ
                  </span>
                </div>
              </div>
              <div className="inline-flex rounded-full p-1 text-[12px]" style={{ backgroundColor: t.surface }}>
                {(['7d', '30d'] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setChartRange(r)}
                    className="h-7 rounded-full px-3.5 font-medium"
                    style={
                      chartRange === r
                        ? { backgroundColor: t.bg, color: t.fg }
                        : { color: t.muted }
                    }
                  >
                    {r === '7d' ? '7 ngày' : '30 ngày'}
                  </button>
                ))}
              </div>
            </div>

            <svg viewBox={`0 0 ${chartW} ${chartH + 22}`} className="h-[200px] w-full" role="img" aria-label="Biểu đồ doanh thu">
              {[0.25, 0.5, 0.75, 1].map((ratio) => {
                const y = chartH - padY - ratio * (chartH - padY * 2);
                return (
                  <line
                    key={ratio}
                    x1={padX}
                    x2={chartW - padX}
                    y1={y}
                    y2={y}
                    stroke={t.line}
                    strokeDasharray="3 4"
                  />
                );
              })}
              <path d={mkArea(bundlePts)} fill={t.fg} fillOpacity="0.06" />
              <path d={mkLine(bundlePts)} fill="none" stroke={t.fg} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              <path d={mkLine(singlePts)} fill="none" stroke={t.muted} strokeWidth="1.5" strokeDasharray="4 4" strokeLinecap="round" strokeLinejoin="round" />
              {series.labels.map((lb, idx) => (
                <text
                  key={lb}
                  x={bundlePts[idx]!.x}
                  y={chartH + 10}
                  textAnchor="middle"
                  fill={t.muted}
                  fontSize="11"
                >
                  {lb}
                </text>
              ))}
            </svg>
          </div>

          <div>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="m-0 text-[16px] font-semibold tracking-[-0.015em]">Đơn hàng gần đây</h2>
              <button
                type="button"
                onClick={() => setAdminTab('orders')}
                className="border-0 bg-transparent p-0 text-[12px] font-medium underline-offset-4 hover:underline"
                style={{ color: t.fg2 }}
              >
                Xem tất cả đơn →
              </button>
            </div>
            <table className="w-full border-collapse text-left text-[13px]">
              <thead>
                <tr style={{ borderBottom: `1px solid ${t.line}`, color: t.muted }}>
                  <th className="py-2.5 pr-4 font-medium">Mã đơn</th>
                  <th className="py-2.5 pr-4 font-medium">Khách hàng</th>
                  <th className="py-2.5 pr-4 font-medium">Thanh toán</th>
                  <th className="py-2.5 pr-4 font-medium">Tổng tiền</th>
                  <th className="py-2.5 text-right font-medium">Trạng thái</th>
                </tr>
              </thead>
              <tbody>
                {[
                  { code: '#SPC-2026-0194', customer: 'Nguyễn Minh Phúc', pay: 'SePay VietQR · Đã nhận', total: 32_130_000, status: 'Đang lắp ráp' },
                  { code: '#SPC-2026-0193', customer: 'Trần Gia Huy', pay: 'COD · Chờ thu', total: 14_640_000, status: 'Chờ xác nhận' },
                ].map((o) => (
                  <tr key={o.code} style={{ borderBottom: `1px solid ${t.line}` }}>
                    <td className="mono py-3 pr-4 font-semibold">{o.code}</td>
                    <td className="py-3 pr-4">{o.customer}</td>
                    <td className="py-3 pr-4" style={{ color: t.muted }}>{o.pay}</td>
                    <td className="mono py-3 pr-4 font-medium">{formatVnd(o.total)}</td>
                    <td className="py-3 text-right font-medium" style={{ color: t.ok }}>{o.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : adminTab === 'inventory' ? (
        <div>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex cursor-pointer items-center gap-2 text-[12.5px]" style={{ color: t.fg2 }}>
              <button
                type="button"
                role="checkbox"
                aria-checked={showHiddenRows}
                onClick={() => setShowHiddenRows((v) => !v)}
                className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] p-0 transition-colors"
                style={{
                  backgroundColor: showHiddenRows ? t.ctaBg : t.bg,
                  border: `1px solid ${showHiddenRows ? t.ctaBg : '#C7C7CC'}`,
                  color: t.ctaFg,
                }}
              >
                {showHiddenRows && <Check size={11} strokeWidth={3} />}
              </button>
              <span>Hiện cả linh kiện đã ẩn ({hiddenCount})</span>
            </label>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setImportDialogOpen(true)}
                className="h-8 rounded-full px-3.5 text-[12px] font-medium"
                style={{ color: t.fg2, border: `1px solid ${t.line}` }}
              >
                Nhập hàng loạt (JSON / CSV)
              </button>
              <button
                type="button"
                onClick={() => setAddDialogOpen(true)}
                className="h-8 rounded-full px-4 text-[12px] font-semibold"
                style={{ backgroundColor: t.ctaBg, color: t.ctaFg }}
              >
                + Thêm linh kiện mới
              </button>
            </div>
          </div>
          <table className="w-full border-collapse text-left text-[13px]">
            <thead>
              <tr style={{ borderBottom: `1px solid ${t.line}`, color: t.muted }}>
                <th className="py-3 pr-4 font-medium">Linh kiện</th>
                <th className="py-3 pr-4 font-medium">Nhóm</th>
                <th className="py-3 pr-4 font-medium">Tồn kho</th>
                <th className="py-3 pr-4 font-medium">Giá bán</th>
                <th className="py-3 text-right font-medium">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {visibleRows.map((row) => (
                <tr
                  key={row.sku}
                  style={{
                    borderBottom: `1px solid ${t.line}`,
                    opacity: row.hidden ? 0.55 : 1,
                  }}
                >
                  <td className="py-3.5 pr-4 font-medium">
                    <span>{row.name}</span>
                    {row.hidden && (
                      <span
                        className="ml-2 rounded-full px-2 py-0.5 text-[10.5px] font-medium"
                        style={{ backgroundColor: t.surface, color: t.muted }}
                      >
                        Đã ẩn
                      </span>
                    )}
                  </td>
                  <td className="py-3.5 pr-4" style={{ color: t.muted }}>{row.cat}</td>
                  <td className="mono py-3.5 pr-4">{row.stock}</td>
                  <td className="mono py-3.5 pr-4 font-medium">{formatVnd(row.price)}</td>
                  <td className="py-3.5 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEdit(row)}
                        title="Sửa linh kiện"
                        className="inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[11.5px] font-medium"
                        style={{ color: t.fg, border: `1px solid ${t.line}` }}
                      >
                        <Pencil size={11} />
                        <span>Sửa</span>
                      </button>
                      {row.hidden ? (
                        <button
                          type="button"
                          onClick={() =>
                            setRows((prev) =>
                              prev.map((r) => (r.sku === row.sku ? { ...r, hidden: false } : r)),
                            )
                          }
                          title="Hiện lại trên gian hàng"
                          className="inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[11.5px] font-medium"
                          style={{ color: t.ok, border: `1px solid ${t.line}` }}
                        >
                          <RotateCcw size={11} />
                          <span>Hiện lại</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmHideRow(row)}
                          title="Ẩn khỏi gian hàng (giữ toàn vẹn lịch sử đơn hàng)"
                          className="inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[11.5px] font-medium"
                          style={{ color: t.fg2, border: `1px solid ${t.line}` }}
                        >
                          <EyeOff size={11} />
                          <span>Ẩn</span>
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* Add Component Dialog (with K2 AI extract-spec accordion) */}
          <Dialog open={addDialogOpen} onOpenChange={setAddDialogOpen}>
            <DialogContent
              style={{ backgroundColor: t.bg, color: t.fg, borderColor: t.line }}
              className="max-h-[90vh] overflow-y-auto sm:max-w-[560px]"
            >
              <DialogHeader>
                <DialogTitle className="text-[18px] font-semibold">Thêm linh kiện mới</DialogTitle>
                <DialogDescription className="text-[12.5px]" style={{ color: t.muted }}>
                  Khai báo thông tin hoặc dùng AI tự bóc tách thông số từ mô tả thô.
                </DialogDescription>
              </DialogHeader>

              {/* K2: AI Spec Extractor Accordion */}
              <div className="rounded-xl" style={{ backgroundColor: t.surface, border: `1px solid ${t.line}` }}>
                <button
                  type="button"
                  onClick={() => setAiExtractOpen((v) => !v)}
                  className="flex w-full items-center justify-between gap-2 border-0 bg-transparent px-3.5 py-2.5 text-left text-[12.5px] font-medium"
                  style={{ color: t.fg }}
                >
                  <span className="inline-flex items-center gap-2">
                    <Sparkles size={13} style={{ color: t.muted }} />
                    <span>Dán mô tả thô để AI tự điền thông số (extract-spec)</span>
                  </span>
                  {aiExtractOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                </button>
                {aiExtractOpen && (
                  <div className="space-y-2 px-3.5 pb-3.5">
                    <textarea
                      rows={3}
                      value={rawSpecText}
                      onChange={(e) => setRawSpecText(e.target.value)}
                      placeholder="VD: Intel Core i5-14400F, Socket LGA1700, 10 nhân 16 luồng, TDP 65W, giá 5.190.000đ..."
                      className="w-full rounded-lg p-2.5 text-[12px] outline-none"
                      style={{ backgroundColor: t.bg, color: t.fg, border: `1px solid ${t.line}` }}
                    />
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11.5px]" style={{ color: aiExtractDone ? t.ok : t.muted }}>
                        {aiExtractDone ? 'Đã điền mẫu tự động xuống các ô bên dưới' : 'Hỗ trợ cả mô tả ngắn từ web hãng/đại lý'}
                      </span>
                      <button
                        type="button"
                        onClick={handleRunAiExtract}
                        className="inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-[11.5px] font-semibold"
                        style={{ backgroundColor: t.ctaBg, color: t.ctaFg }}
                      >
                        <Sparkles size={11} />
                        <span>Trích xuất tự động</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <form id="adminAddForm" onSubmit={handleAddSubmit} className="space-y-3 py-1 text-[13px]">
                <div className="grid grid-cols-2 gap-3">
                  <div className="col-span-2">
                    <label className="mb-1 block text-[12px]" style={{ color: t.muted }}>
                      Tên linh kiện *
                    </label>
                    <input
                      required
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      placeholder="VD: Intel Core i3-12100"
                      className="h-9 w-full rounded-lg px-3 outline-none"
                      style={{ backgroundColor: t.surface, color: t.fg, border: `1px solid ${t.line}` }}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[12px]" style={{ color: t.muted }}>
                      Mã SKU *
                    </label>
                    <input
                      required
                      value={newSku}
                      onChange={(e) => setNewSku(e.target.value)}
                      placeholder="CPU-INT-12100"
                      className="mono h-9 w-full rounded-lg px-3 outline-none"
                      style={{ backgroundColor: t.surface, color: t.fg, border: `1px solid ${t.line}` }}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[12px]" style={{ color: t.muted }}>
                      Hãng sản xuất
                    </label>
                    <input
                      value={newBrand}
                      onChange={(e) => setNewBrand(e.target.value)}
                      className="h-9 w-full rounded-lg px-3 outline-none"
                      style={{ backgroundColor: t.surface, color: t.fg, border: `1px solid ${t.line}` }}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[12px]" style={{ color: t.muted }}>
                      Nhóm (Tầng)
                    </label>
                    <select
                      value={newTier}
                      onChange={(e) => setNewTier(e.target.value as 'Lõi PC' | 'Mở rộng' | 'Ngoại vi')}
                      className="h-9 w-full rounded-lg px-3 outline-none"
                      style={{ backgroundColor: t.surface, color: t.fg, border: `1px solid ${t.line}` }}
                    >
                      <option value="Lõi PC">Lõi PC</option>
                      <option value="Mở rộng">Mở rộng</option>
                      <option value="Ngoại vi">Ngoại vi</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[12px]" style={{ color: t.muted }}>
                      Danh mục
                    </label>
                    <select
                      value={newCat}
                      onChange={(e) => setNewCat(e.target.value)}
                      className="h-9 w-full rounded-lg px-3 outline-none"
                      style={{ backgroundColor: t.surface, color: t.fg, border: `1px solid ${t.line}` }}
                    >
                      <option value="CPU">CPU</option>
                      <option value="Mainboard">Mainboard</option>
                      <option value="RAM">RAM</option>
                      <option value="GPU">GPU</option>
                      <option value="SSD">SSD</option>
                      <option value="PSU">Nguồn (PSU)</option>
                      <option value="Case">Vỏ máy (Case)</option>
                      <option value="Cooler">Tản nhiệt</option>
                      <option value="HDD">HDD</option>
                      <option value="Màn hình">Màn hình</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[12px]" style={{ color: t.muted }}>
                      Giá bán (VND)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={newPrice}
                      onChange={(e) => setNewPrice(Number(e.target.value))}
                      className="mono h-9 w-full rounded-lg px-3 outline-none"
                      style={{ backgroundColor: t.surface, color: t.fg, border: `1px solid ${t.line}` }}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[12px]" style={{ color: t.muted }}>
                      Tồn kho ban đầu
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={newStock}
                      onChange={(e) => setNewStock(Number(e.target.value))}
                      className="mono h-9 w-full rounded-lg px-3 outline-none"
                      style={{ backgroundColor: t.surface, color: t.fg, border: `1px solid ${t.line}` }}
                    />
                  </div>
                  <div className="col-span-2">
                    <label className="mb-1 block text-[12px]" style={{ color: t.muted }}>
                      URL hình ảnh
                    </label>
                    <input
                      value={newImageUrl}
                      onChange={(e) => setNewImageUrl(e.target.value)}
                      placeholder="/assets/parts/products/..."
                      className="mono h-9 w-full rounded-lg px-3 text-[12px] outline-none"
                      style={{ backgroundColor: t.surface, color: t.fg, border: `1px solid ${t.line}` }}
                    />
                  </div>
                </div>
              </form>
              <DialogFooter className="gap-2">
                <button
                  type="button"
                  onClick={() => setAddDialogOpen(false)}
                  className="h-9 rounded-full px-4 text-[12.5px] font-medium"
                  style={{ color: t.fg2, border: `1px solid ${t.line}` }}
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  form="adminAddForm"
                  className="h-9 rounded-full px-5 text-[12.5px] font-semibold"
                  style={{ backgroundColor: t.ctaBg, color: t.ctaFg }}
                >
                  Thêm vào kho
                </button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          {/* Batch Import (JSON / CSV) Dialog */}
          <Dialog open={importDialogOpen} onOpenChange={setImportDialogOpen}>
            <DialogContent
              style={{ backgroundColor: t.bg, color: t.fg, borderColor: t.line }}
              className="sm:max-w-[580px]"
            >
              <DialogHeader>
                <DialogTitle className="text-[18px] font-semibold">Nhập hàng loạt (JSON / CSV)</DialogTitle>
                <DialogDescription className="text-[12.5px]" style={{ color: t.muted }}>
                  Tải file .json / .csv từ máy hoặc dán trực tiếp dữ liệu bên dưới để xem trước trước khi nhập.
                </DialogDescription>
              </DialogHeader>
              <form id="adminImportForm" onSubmit={handleImportSubmit} className="space-y-3 py-1 text-[13px]">
                {/* Format Toggle + Download Sample */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex rounded-full p-1 text-[12px]" style={{ backgroundColor: t.surface }}>
                    {(['JSON', 'CSV'] as const).map((fmt) => (
                      <button
                        key={fmt}
                        type="button"
                        onClick={() => {
                          setImportFormat(fmt);
                          if (!importFileName) {
                            setImportPayload(fmt === 'JSON' ? SAMPLE_IMPORT_JSON : SAMPLE_IMPORT_CSV);
                          }
                        }}
                        className="h-7 rounded-full px-4 font-medium"
                        style={
                          importFormat === fmt
                            ? { backgroundColor: t.bg, color: t.fg }
                            : { color: t.muted }
                        }
                      >
                        {fmt}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={handleDownloadSample}
                    className="inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[12px] font-medium"
                    style={{ color: t.fg2, border: `1px solid ${t.line}` }}
                  >
                    <Download size={13} />
                    <span>Tải file mẫu (.{importFormat.toLowerCase()})</span>
                  </button>
                </div>

                {/* Upload / Drag-and-Drop Zone */}
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDraggingFile(true);
                  }}
                  onDragLeave={() => setIsDraggingFile(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDraggingFile(false);
                    const file = e.dataTransfer.files?.[0];
                    if (file) void handleImportFile(file);
                  }}
                  className="flex items-center justify-between gap-3 rounded-xl px-4 py-3 transition-colors"
                  style={{
                    backgroundColor: t.surface,
                    border: `1.5px dashed ${isDraggingFile ? t.fg : t.line}`,
                  }}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".json,.csv,text/csv,application/json"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void handleImportFile(file);
                      e.target.value = '';
                    }}
                  />
                  <div className="flex min-w-0 items-center gap-2.5 text-[12.5px]">
                    <Upload size={16} className="shrink-0" style={{ color: t.muted }} />
                    {importFileName ? (
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="truncate font-medium" style={{ color: t.fg }}>
                          {importFileName}
                        </span>
                        <button
                          type="button"
                          title="Bỏ chọn file"
                          aria-label="Bỏ chọn file"
                          onClick={() => {
                            setImportFileName(null);
                            setImportPayload(importFormat === 'JSON' ? SAMPLE_IMPORT_JSON : SAMPLE_IMPORT_CSV);
                          }}
                          className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-0 bg-transparent"
                          style={{ color: t.muted }}
                        >
                          <X size={12} />
                        </button>
                      </div>
                    ) : (
                      <span className="truncate" style={{ color: t.muted }}>
                        Kéo-thả file <strong style={{ color: t.fg }}>.json</strong> hoặc{' '}
                        <strong style={{ color: t.fg }}>.csv</strong> vào đây
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="h-7 shrink-0 rounded-full px-3 text-[12px] font-medium"
                    style={{ backgroundColor: t.bg, color: t.fg, border: `1px solid ${t.line}` }}
                  >
                    Chọn file
                  </button>
                </div>

                <div>
                  <label className="mb-1 block text-[12px]" style={{ color: t.muted }}>
                    Nội dung xem trước / dán trực tiếp ({importFormat})
                  </label>
                  <textarea
                    rows={8}
                    value={importPayload}
                    onChange={(e) => {
                      setImportPayload(e.target.value);
                      if (importFileName) setImportFileName(null);
                    }}
                    className="mono w-full rounded-xl p-3 text-[12px] leading-relaxed outline-none"
                    style={{ backgroundColor: t.surface, color: t.fg, border: `1px solid ${t.line}` }}
                  />
                </div>
              </form>
              <DialogFooter className="gap-2">
                <button
                  type="button"
                  onClick={() => setImportDialogOpen(false)}
                  className="h-9 rounded-full px-4 text-[12.5px] font-medium"
                  style={{ color: t.fg2, border: `1px solid ${t.line}` }}
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  form="adminImportForm"
                  className="h-9 rounded-full px-5 text-[12.5px] font-semibold"
                  style={{ backgroundColor: t.ctaBg, color: t.ctaFg }}
                >
                  Nhập vào kho
                </button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          {/* Edit Component Dialog */}
          <Dialog open={Boolean(editItem)} onOpenChange={(o) => !o && setEditItem(null)}>
            <DialogContent
              style={{ backgroundColor: t.bg, color: t.fg, borderColor: t.line }}
              className="sm:max-w-[460px]"
            >
              <DialogHeader>
                <DialogTitle className="text-[18px] font-semibold">Sửa thông tin linh kiện</DialogTitle>
                <DialogDescription className="mono text-[12px]" style={{ color: t.muted }}>
                  SKU: {editItem?.sku}
                </DialogDescription>
              </DialogHeader>
              <form id="adminEditForm" onSubmit={saveEdit} className="space-y-3 py-1 text-[13px]">
                <div>
                  <label className="mb-1 block text-[12px]" style={{ color: t.muted }}>
                    Tên linh kiện
                  </label>
                  <input
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="h-9 w-full rounded-lg px-3 outline-none"
                    style={{ backgroundColor: t.surface, color: t.fg, border: `1px solid ${t.line}` }}
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-[12px]" style={{ color: t.muted }}>
                      Giá bán (VND)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={editPrice}
                      onChange={(e) => setEditPrice(Number(e.target.value))}
                      className="mono h-9 w-full rounded-lg px-3 outline-none"
                      style={{ backgroundColor: t.surface, color: t.fg, border: `1px solid ${t.line}` }}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[12px]" style={{ color: t.muted }}>
                      Tồn kho
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={editStock}
                      onChange={(e) => setEditStock(Number(e.target.value))}
                      className="mono h-9 w-full rounded-lg px-3 outline-none"
                      style={{ backgroundColor: t.surface, color: t.fg, border: `1px solid ${t.line}` }}
                    />
                  </div>
                </div>
              </form>
              <DialogFooter className="gap-2">
                <button
                  type="button"
                  onClick={() => setEditItem(null)}
                  className="h-9 rounded-full px-4 text-[12.5px] font-medium"
                  style={{ color: t.fg2, border: `1px solid ${t.line}` }}
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  form="adminEditForm"
                  className="h-9 rounded-full px-5 text-[12.5px] font-semibold"
                  style={{ backgroundColor: t.ctaBg, color: t.ctaFg }}
                >
                  Lưu thay đổi
                </button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          {/* Confirm Hide Dialog (Soft-delete only per B3: A / BR-006) */}
          <PreviewConfirmDialog
            t={t}
            open={Boolean(confirmHideRow)}
            title="Xác nhận ẩn linh kiện khỏi gian hàng?"
            description={`Linh kiện "${confirmHideRow?.name ?? ''}" sẽ ngừng hiển thị với người mua và không tham gia tối ưu cấu hình mới. Lịch sử đơn hàng và cấu hình cũ vẫn được giữ nguyên (có thể Hiện lại bất cứ lúc nào).`}
            confirmLabel="Xác nhận ẩn"
            onCancel={() => setConfirmHideRow(null)}
            onConfirm={() => {
              if (!confirmHideRow) return;
              setRows((prev) =>
                prev.map((r) => (r.sku === confirmHideRow.sku ? { ...r, hidden: true } : r)),
              );
              setConfirmHideRow(null);
            }}
          />
        </div>
      ) : adminTab === 'workloads' ? (
        <div>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div className="text-[12.5px]" style={{ color: t.muted }}>
              Quản lý động toàn bộ nhu cầu sử dụng — Tư vấn &amp; Tự lắp đọc trực tiếp từ API (không hardcode nhãn).
            </div>
            <button
              type="button"
              onClick={openCreateWorkload}
              className="inline-flex h-8 items-center gap-1.5 rounded-full px-4 text-[12px] font-semibold"
              style={{ backgroundColor: t.ctaBg, color: t.ctaFg }}
            >
              <Plus size={13} />
              <span>Thêm nhu cầu mới</span>
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-[13px]">
              <thead>
                <tr style={{ borderBottom: `1px solid ${t.line}`, color: t.muted }}>
                  <th className="py-3 pr-4 font-medium">Tên &amp; mô tả</th>
                  <th className="py-3 pr-4 font-medium">Mã (slug)</th>
                  <th className="py-3 pr-4 font-medium">Tỷ trọng CPU / GPU</th>
                  <th className="py-3 pr-4 font-medium">Tối thiểu (RAM / VRAM / SSD)</th>
                  <th className="py-3 pr-4 font-medium">Trọng số (Perf / Fit / Val)</th>
                  <th className="py-3 text-right font-medium">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {workloads.map((wl) => {
                  const cpuPct = Math.round(wl.alphaCpu * 100);
                  const gpuPct = 100 - cpuPct;
                  return (
                    <tr key={wl.id} style={{ borderBottom: `1px solid ${t.line}` }}>
                      <td className="py-3.5 pr-4">
                        <div className="font-medium">{wl.name}</div>
                        <div className="mt-0.5 max-w-[260px] truncate text-[11.5px]" style={{ color: t.muted }}>
                          {wl.description}
                        </div>
                      </td>
                      <td className="mono py-3.5 pr-4 text-[12px]" style={{ color: t.muted }}>
                        {wl.id}
                      </td>
                      <td className="mono py-3.5 pr-4 text-[12px]">
                        CPU {cpuPct}% / GPU {gpuPct}%
                      </td>
                      <td className="mono py-3.5 pr-4 text-[12px]" style={{ color: t.fg2 }}>
                        {wl.minRamGb}G / {wl.minVramGb}G / {wl.minSsdGb >= 1000 ? `${wl.minSsdGb / 1000}TB` : `${wl.minSsdGb}G`}
                      </td>
                      <td className="mono py-3.5 pr-4 text-[12px]" style={{ color: t.muted }}>
                        {wl.betaPerf.toFixed(2)} / {wl.betaFit.toFixed(2)} / {wl.betaValue.toFixed(2)}
                      </td>
                      <td className="py-3.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditWorkload(wl)}
                            className="inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[11.5px] font-medium"
                            style={{ color: t.fg, border: `1px solid ${t.line}` }}
                          >
                            <Pencil size={11} />
                            <span>Sửa</span>
                          </button>
                          <button
                            type="button"
                            disabled={workloads.length <= 1}
                            onClick={() => setConfirmDeleteWorkload(wl)}
                            title={workloads.length <= 1 ? 'Phải giữ tối thiểu 1 nhu cầu' : 'Xóa nhu cầu'}
                            className="inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[11.5px] font-medium disabled:opacity-40"
                            style={{ color: t.err, border: `1px solid ${t.line}` }}
                          >
                            <Trash2 size={11} />
                            <span>Xóa</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Workload Create / Edit Dialog */}
          <Dialog open={workloadDialogOpen} onOpenChange={setWorkloadDialogOpen}>
            <DialogContent
              style={{ backgroundColor: t.bg, color: t.fg, borderColor: t.line }}
              className="max-h-[90vh] overflow-y-auto sm:max-w-[560px]"
            >
              <DialogHeader>
                <DialogTitle className="text-[18px] font-semibold">
                  {editingWorkloadId ? 'Sửa nhu cầu sử dụng (Workload)' : 'Thêm nhu cầu sử dụng mới'}
                </DialogTitle>
                <DialogDescription className="text-[12.5px]" style={{ color: t.muted }}>
                  Cấu hình trọng số tối ưu hóa và ngưỡng phần cứng tối thiểu cho bộ chấm điểm.
                </DialogDescription>
              </DialogHeader>
              <form id="adminWorkloadForm" onSubmit={handleSaveWorkload} className="space-y-3.5 py-1 text-[13px]">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-[12px]" style={{ color: t.muted }}>
                      Tên hiển thị *
                    </label>
                    <input
                      required
                      value={wlForm.name}
                      onChange={(e) => setWlForm((p) => ({ ...p, name: e.target.value }))}
                      placeholder="VD: Stream & Quay dựng"
                      className="h-9 w-full rounded-lg px-3 outline-none"
                      style={{ backgroundColor: t.surface, color: t.fg, border: `1px solid ${t.line}` }}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[12px]" style={{ color: t.muted }}>
                      Mã định danh (slug) *
                    </label>
                    <input
                      required
                      disabled={Boolean(editingWorkloadId)}
                      value={wlForm.id}
                      onChange={(e) => setWlForm((p) => ({ ...p, id: e.target.value }))}
                      placeholder="stream_content"
                      className="mono h-9 w-full rounded-lg px-3 outline-none disabled:opacity-60"
                      style={{ backgroundColor: t.surface, color: t.fg, border: `1px solid ${t.line}` }}
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-[12px]" style={{ color: t.muted }}>
                    Mô tả ngắn
                  </label>
                  <textarea
                    rows={2}
                    value={wlForm.description}
                    onChange={(e) => setWlForm((p) => ({ ...p, description: e.target.value }))}
                    placeholder="Mô tả mục đích để hiển thị gợi ý cho người dùng..."
                    className="w-full rounded-lg p-2.5 text-[12.5px] outline-none"
                    style={{ backgroundColor: t.surface, color: t.fg, border: `1px solid ${t.line}` }}
                  />
                </div>

                <div className="rounded-xl p-3.5" style={{ backgroundColor: t.surface }}>
                  <div className="mb-1.5 flex items-center justify-between text-[12px]">
                    <span className="font-medium">Tỷ trọng CPU / GPU (alphaCpu)</span>
                    <span className="mono font-semibold">
                      CPU {Math.round(wlForm.alphaCpu * 100)}% / GPU {100 - Math.round(wlForm.alphaCpu * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.1}
                    max={0.9}
                    step={0.05}
                    value={wlForm.alphaCpu}
                    onChange={(e) => setWlForm((p) => ({ ...p, alphaCpu: Number(e.target.value) }))}
                    className="w-full accent-neutral-900"
                  />
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="mb-1 block text-[11.5px]" style={{ color: t.muted }}>betaPerf</label>
                    <input
                      type="number"
                      step={0.05}
                      min={0}
                      max={1}
                      value={wlForm.betaPerf}
                      onChange={(e) => setWlForm((p) => ({ ...p, betaPerf: Number(e.target.value) }))}
                      className="mono h-9 w-full rounded-lg px-3 outline-none"
                      style={{ backgroundColor: t.surface, color: t.fg, border: `1px solid ${t.line}` }}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11.5px]" style={{ color: t.muted }}>betaFit</label>
                    <input
                      type="number"
                      step={0.05}
                      min={0}
                      max={1}
                      value={wlForm.betaFit}
                      onChange={(e) => setWlForm((p) => ({ ...p, betaFit: Number(e.target.value) }))}
                      className="mono h-9 w-full rounded-lg px-3 outline-none"
                      style={{ backgroundColor: t.surface, color: t.fg, border: `1px solid ${t.line}` }}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11.5px]" style={{ color: t.muted }}>betaValue</label>
                    <input
                      type="number"
                      step={0.05}
                      min={0}
                      max={1}
                      value={wlForm.betaValue}
                      onChange={(e) => setWlForm((p) => ({ ...p, betaValue: Number(e.target.value) }))}
                      className="mono h-9 w-full rounded-lg px-3 outline-none"
                      style={{ backgroundColor: t.surface, color: t.fg, border: `1px solid ${t.line}` }}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="mb-1 block text-[11.5px]" style={{ color: t.muted }}>RAM tối thiểu (GB)</label>
                    <input
                      type="number"
                      min={4}
                      value={wlForm.minRamGb}
                      onChange={(e) => setWlForm((p) => ({ ...p, minRamGb: Number(e.target.value) }))}
                      className="mono h-9 w-full rounded-lg px-3 outline-none"
                      style={{ backgroundColor: t.surface, color: t.fg, border: `1px solid ${t.line}` }}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11.5px]" style={{ color: t.muted }}>VRAM tối thiểu (GB)</label>
                    <input
                      type="number"
                      min={0}
                      value={wlForm.minVramGb}
                      onChange={(e) => setWlForm((p) => ({ ...p, minVramGb: Number(e.target.value) }))}
                      className="mono h-9 w-full rounded-lg px-3 outline-none"
                      style={{ backgroundColor: t.surface, color: t.fg, border: `1px solid ${t.line}` }}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11.5px]" style={{ color: t.muted }}>SSD tối thiểu (GB)</label>
                    <input
                      type="number"
                      min={128}
                      step={128}
                      value={wlForm.minSsdGb}
                      onChange={(e) => setWlForm((p) => ({ ...p, minSsdGb: Number(e.target.value) }))}
                      className="mono h-9 w-full rounded-lg px-3 outline-none"
                      style={{ backgroundColor: t.surface, color: t.fg, border: `1px solid ${t.line}` }}
                    />
                  </div>
                </div>

                {wlError && (
                  <div className="rounded-xl px-3 py-2 text-[12px]" style={{ backgroundColor: t.errBg, color: t.err }}>
                    {wlError}
                  </div>
                )}
              </form>
              <DialogFooter className="gap-2">
                <button
                  type="button"
                  onClick={() => setWorkloadDialogOpen(false)}
                  className="h-9 rounded-full px-4 text-[12.5px] font-medium"
                  style={{ color: t.fg2, border: `1px solid ${t.line}` }}
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  form="adminWorkloadForm"
                  className="h-9 rounded-full px-5 text-[12.5px] font-semibold"
                  style={{ backgroundColor: t.ctaBg, color: t.ctaFg }}
                >
                  {editingWorkloadId ? 'Lưu cập nhật' : 'Tạo nhu cầu'}
                </button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          {/* Confirm Delete Workload Dialog */}
          <PreviewConfirmDialog
            t={t}
            open={Boolean(confirmDeleteWorkload)}
            title="Xác nhận xóa nhu cầu sử dụng?"
            description={`Nhu cầu "${confirmDeleteWorkload?.name ?? ''}" (${confirmDeleteWorkload?.id ?? ''}) sẽ bị xóa khỏi danh sách. Không thể xóa nếu chỉ còn 1 nhu cầu duy nhất.`}
            confirmLabel="Xác nhận xóa"
            onCancel={() => setConfirmDeleteWorkload(null)}
            onConfirm={() => {
              if (!confirmDeleteWorkload || workloads.length <= 1) {
                setConfirmDeleteWorkload(null);
                return;
              }
              setWorkloads((prev) => prev.filter((w) => w.id !== confirmDeleteWorkload.id));
              setConfirmDeleteWorkload(null);
            }}
          />
        </div>
      ) : (
        <table className="w-full border-collapse text-left text-[13px]">
          <thead>
            <tr style={{ borderBottom: `1px solid ${t.line}`, color: t.muted }}>
              <th className="py-3 pr-4 font-medium">Mã đơn</th>
              <th className="py-3 pr-4 font-medium">Khách hàng</th>
              <th className="py-3 pr-4 font-medium">Tổng tiền</th>
              <th className="py-3 pr-4 font-medium">Trạng thái</th>
              <th className="py-3 text-right font-medium">Chuyển bước</th>
            </tr>
          </thead>
          <tbody>
            {[
              { code: '#SPC-2026-0194', customer: 'Nguyễn Minh Phúc · 0909 123 456', total: 32_130_000, status: 'Đang lắp ráp', next: 'Xuất giao hàng (+Mã vận đơn)' },
              { code: '#SPC-2026-0193', customer: 'Trần Gia Huy · 0988 111 222', total: 14_640_000, status: 'Chờ xác nhận', next: 'Xác nhận đơn' },
            ].map((ord) => (
              <tr key={ord.code} style={{ borderBottom: `1px solid ${t.line}` }}>
                <td className="mono py-3.5 pr-4 font-semibold">{ord.code}</td>
                <td className="py-3.5 pr-4">{ord.customer}</td>
                <td className="mono py-3.5 pr-4 font-medium">{formatVnd(ord.total)}</td>
                <td className="py-3.5 pr-4" style={{ color: t.ok }}>{ord.status}</td>
                <td className="py-3.5 text-right">
                  <button
                    type="button"
                    className="h-8 rounded-full px-3.5 text-[11.5px] font-medium"
                    style={{ backgroundColor: t.ctaBg, color: t.ctaFg }}
                  >
                    {ord.next}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
