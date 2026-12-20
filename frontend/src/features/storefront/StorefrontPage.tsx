import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Eye, Search, ShoppingCart, SlidersHorizontal, Wrench } from 'lucide-react';
import { apiRequest, ApiClientError } from '../../lib/api-client';
import {
  CATEGORY_SHORT,
  formatVnd,
  partSpecLine,
} from '../../lib/format';
import type { ComponentCategory, ComponentItem } from '../../lib/types';
import { useAppStore } from '../../stores/app-store';
import { ProductThumb } from '../../components/ProductThumb';
import { ProductDetailDialog } from '../../components/ProductDetailDialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

type StoreGroupKey =
  | 'ALL'
  | 'CPU'
  | 'MAINBOARD'
  | 'RAM'
  | 'GPU'
  | 'STORAGE'
  | 'CHASSIS_PWR'
  | 'ADDON'
  | 'PERIPHERAL';

const STORE_GROUP_TABS: Array<{
  id: StoreGroupKey;
  label: string;
  categories?: ComponentCategory[];
}> = [
  { id: 'ALL', label: 'Tất cả' },
  { id: 'CPU', label: 'CPU', categories: ['CPU'] },
  { id: 'MAINBOARD', label: 'Mainboard', categories: ['MAINBOARD'] },
  { id: 'RAM', label: 'RAM', categories: ['RAM'] },
  { id: 'GPU', label: 'GPU', categories: ['GPU'] },
  { id: 'STORAGE', label: 'SSD / HDD', categories: ['SSD', 'HDD'] },
  { id: 'CHASSIS_PWR', label: 'PSU / Case / Tản', categories: ['PSU', 'CASE', 'COOLER'] },
  { id: 'ADDON', label: 'Quạt & Wi-Fi', categories: ['CASE_FAN', 'EXPANSION_CARD'] },
  { id: 'PERIPHERAL', label: 'Màn & Ngoại vi', categories: ['MONITOR', 'KEYBOARD', 'MOUSE', 'AUDIO'] },
];

const FACET_SELECT_CLS =
  'h-[34px] rounded-full border border-border/70 bg-card px-3.5 text-[12.5px] font-medium text-foreground outline-none transition-colors hover:border-input focus-visible:border-primary';

export function StorefrontPage() {
  const queryClient = useQueryClient();
  const { putWorkbenchPart, setActivePage, showToast } = useAppStore();

  const [groupKey, setGroupKey] = useState<StoreGroupKey>('ALL');
  const [brandFilter, setBrandFilter] = useState('ALL');
  const [priceRange, setPriceRange] = useState('ALL');
  const [sortBy, setSortBy] = useState<'default' | 'price-asc' | 'price-desc'>('default');
  const [searchText, setSearchText] = useState('');
  const [showOutOfStock, setShowOutOfStock] = useState(false);
  const [recentlyAddedId, setRecentlyAddedId] = useState<string | null>(null);
  const [detailPart, setDetailPart] = useState<ComponentItem | null>(null);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['catalog', 'storefront', searchText, showOutOfStock],
    queryFn: ({ signal }) => {
      const params = new URLSearchParams();
      if (searchText.trim()) params.set('q', searchText.trim());
      if (!showOutOfStock) params.set('inStockOnly', 'true');
      return apiRequest<{ items: ComponentItem[]; total: number }>(
        `/catalog/components?${params.toString()}`,
        { signal },
      );
    },
    staleTime: 20_000,
  });

  const addCartMutation = useMutation({
    mutationFn: ({ componentId, quantity = 1 }: { componentId: string; quantity?: number }) =>
      apiRequest('/cart/items', {
        method: 'POST',
        body: JSON.stringify({ componentId, quantity }),
      }),
    onSuccess: (_, vars) => {
      void queryClient.invalidateQueries({ queryKey: ['cart'] });
      setRecentlyAddedId(vars.componentId);
      setTimeout(() => {
        setRecentlyAddedId((curr) => (curr === vars.componentId ? null : curr));
      }, 1200);
      showToast('Đã thêm sản phẩm vào giỏ hàng');
    },
    onError: (err) => {
      showToast(err instanceof ApiClientError ? err.message : 'Không thể thêm vào giỏ hàng');
    },
  });

  const allItems = data?.items ?? [];

  const availableBrands = useMemo(() => {
    const set = new Set(allItems.map((i) => i.brand).filter(Boolean));
    return [...set].sort();
  }, [allItems]);

  const filteredItems = useMemo(() => {
    let list = [...allItems];
    const activeGroup = STORE_GROUP_TABS.find((t) => t.id === groupKey);
    if (activeGroup?.categories) {
      const allowed = new Set<ComponentCategory>(activeGroup.categories);
      list = list.filter((i) => allowed.has(i.category));
    }
    if (brandFilter !== 'ALL') {
      list = list.filter((i) => i.brand === brandFilter);
    }
    if (priceRange === '0-3000000') list = list.filter((i) => i.priceVnd < 3_000_000);
    else if (priceRange === '3000000-7000000')
      list = list.filter((i) => i.priceVnd >= 3_000_000 && i.priceVnd <= 7_000_000);
    else if (priceRange === '7000000-99999999') list = list.filter((i) => i.priceVnd > 7_000_000);

    if (sortBy === 'price-asc') list.sort((a, b) => a.priceVnd - b.priceVnd);
    else if (sortBy === 'price-desc') list.sort((a, b) => b.priceVnd - a.priceVnd);
    return list;
  }, [allItems, groupKey, brandFilter, priceRange, sortBy]);

  function handleTryInWorkbench(part: ComponentItem) {
    putWorkbenchPart(part);
    setActivePage('workbench');
    showToast(`Đã đưa "${part.name}" vào mục Tự lắp thủ công`);
  }

  function openDetail(part: ComponentItem) {
    setDetailPart(part);
  }

  return (
    <div className="flex flex-col pb-14">
      {/* Full-Bleed Shop Header Band (Exact match to preview.html .shop-header-band) */}
      <section
        className="w-full border-b border-border"
        style={{ background: 'var(--hero-band)' }}
      >
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-3.5 px-6 py-[22px]">
          <div>
            <h1 className="m-0 mb-1 text-2xl font-semibold tracking-[-0.02em] text-foreground">
              Gian hàng linh kiện chính hãng
            </h1>
            <div className="text-[13px] text-muted-foreground">
              Chọn lẻ linh kiện lõi, phụ kiện mở rộng hoặc bấm Lắp thử để kiểm tra khớp với cấu hình máy của bạn.
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="bg-secondary"
              onClick={() => setActivePage('workbench')}
            >
              Mở bàn Tự lắp
            </Button>
            <Button
              type="button"
              size="sm"
              className="font-semibold"
              onClick={() => setActivePage('configurator')}
            >
              Tư vấn theo nhu cầu
            </Button>
          </div>
        </div>
      </section>

      {/* Main Storefront Content on Canvas */}
      <div className="mx-auto mt-5 flex w-full max-w-[1400px] flex-col gap-5 px-6">
        {/* Filter Shell — Exact 2-Row Layout from preview.html:1510-1589 */}
        <div className="flex flex-col gap-2.5">
          {/* Row 1: 9 Grouped Category Tabs Inside Single .cat-tabs Pill Bar + Product Count Right */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div
              role="tablist"
              aria-label="Loại linh kiện"
              className="no-scrollbar inline-flex max-w-full items-center gap-0.5 overflow-x-auto rounded-full border border-border/60 bg-card p-1"
            >
              {STORE_GROUP_TABS.map((t) => {
                const active = groupKey === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setGroupKey(t.id)}
                    className={`h-[30px] shrink-0 rounded-full px-3.5 text-[12.5px] whitespace-nowrap transition-colors ${
                      active
                        ? 'bg-foreground font-semibold text-background'
                        : 'bg-transparent font-medium text-[var(--fg-2)] hover:text-foreground'
                    }`}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>

            <span className="mono text-[12.5px] text-muted-foreground">
              {filteredItems.length} sản phẩm
            </span>
          </div>

          {/* Row 2: Search + Brand + Price + Sort Left | Hiện sản phẩm hết hàng Right */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-1 flex-wrap items-center gap-2">
              <div className="relative min-w-[220px] flex-1 sm:max-w-[290px]">
                <Search
                  size={13}
                  className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  placeholder="Tìm tên linh kiện, mã hoặc hãng..."
                  aria-label="Tìm kiếm linh kiện"
                  className="h-[34px] rounded-full border-border/70 bg-card pl-9 text-[12.5px]"
                />
              </div>

              <select
                aria-label="Lọc theo hãng"
                value={brandFilter}
                onChange={(e) => setBrandFilter(e.target.value)}
                className={FACET_SELECT_CLS}
              >
                <option value="ALL">Mọi hãng</option>
                {availableBrands.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>

              <select
                aria-label="Lọc theo tầm giá"
                value={priceRange}
                onChange={(e) => setPriceRange(e.target.value)}
                className={FACET_SELECT_CLS}
              >
                <option value="ALL">Tầm giá</option>
                <option value="0-3000000">Dưới 3 triệu</option>
                <option value="3000000-7000000">3 – 7 triệu</option>
                <option value="7000000-99999999">Trên 7 triệu</option>
              </select>

              <select
                aria-label="Sắp xếp"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                className={FACET_SELECT_CLS}
              >
                <option value="default">Sắp xếp</option>
                <option value="price-asc">Giá tăng dần</option>
                <option value="price-desc">Giá giảm dần</option>
              </select>
            </div>

            <label className="inline-flex h-[34px] cursor-pointer items-center gap-2 rounded-full border border-border/70 bg-card px-3.5 text-[12.5px] font-medium text-[var(--fg-2)]">
              <input
                type="checkbox"
                className="h-3.5 w-3.5 rounded accent-primary"
                checked={showOutOfStock}
                onChange={(e) => setShowOutOfStock(e.target.checked)}
              />
              <span>Hiện sản phẩm hết hàng</span>
            </label>
          </div>
        </div>

        {/* Product Grid (.sku-card — borderless default, full-bleed 4:3 photo, hairline foot) */}
        {isLoading ? (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" aria-busy="true">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="h-72 animate-pulse rounded-2xl bg-card" />
            ))}
          </div>
        ) : isError ? (
          <div className="rounded-2xl border border-[var(--err)]/40 bg-[var(--err-soft)] p-8 text-center" role="alert">
            <p className="mt-0 mb-3 text-sm text-[var(--err)]">
              Không tải được danh sách linh kiện lúc này.
            </p>
            <Button type="button" variant="outline" onClick={() => void refetch()}>
              Thử tải lại
            </Button>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="rounded-2xl bg-card p-10 text-center">
            <SlidersHorizontal size={22} className="mx-auto mb-2 text-muted-foreground" />
            <div className="text-sm font-semibold text-foreground">
              Không tìm thấy sản phẩm khớp bộ lọc
            </div>
            <p className="mt-1 mb-4 text-xs text-muted-foreground">
              Thử đổi nhóm danh mục hoặc xóa bớt điều kiện tìm kiếm.
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setGroupKey('ALL');
                setBrandFilter('ALL');
                setPriceRange('ALL');
                setSearchText('');
              }}
            >
              Đặt lại bộ lọc
            </Button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {filteredItems.map((part) => {
              const added = recentlyAddedId === part.id;
              const lowStock = part.stockQuantity > 0 && part.stockQuantity <= 5;
              const outOfStock = part.stockQuantity <= 0;

              return (
                <article
                  key={part.id}
                  className="group flex flex-col justify-between overflow-hidden rounded-xl border border-transparent bg-card transition-colors hover:border-input"
                >
                  <div>
                    {/* Full-Bleed 4:3 Studio Photo (0 padding, hover circular eye pill) */}
                    <div onClick={() => openDetail(part)} className="relative cursor-pointer">
                      <ProductThumb
                        category={part.category}
                        imageUrl={part.imageUrl}
                        alt={part.name}
                      />
                      {lowStock && (
                        <span className="absolute top-2.5 left-2.5 rounded-md bg-[var(--warn-soft)] px-2 py-0.5 text-[10.5px] font-semibold text-[var(--warn)] backdrop-blur-sm">
                          Còn {part.stockQuantity}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openDetail(part);
                        }}
                        aria-label={`Xem chi tiết ${part.name}`}
                        title="Xem chi tiết linh kiện"
                        className="absolute right-2.5 bottom-2.5 inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/25 bg-[#0b0b0d]/80 text-[#f7f3ec] opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100"
                      >
                        <Eye size={14} aria-hidden="true" />
                      </button>
                    </div>

                    {/* Card Body */}
                    <div onClick={() => openDetail(part)} className="cursor-pointer px-3.5 pt-3 pb-2.5">
                      <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                        <span>{part.brand}</span>
                        <span>{CATEGORY_SHORT[part.category]}</span>
                      </div>
                      <h2 className="mt-1 mb-0.5 line-clamp-2 text-[14px] font-semibold leading-[1.35] text-foreground transition-colors group-hover:text-[var(--accent-text)]">
                        {part.name}
                      </h2>
                      <div className="line-clamp-1 text-xs text-muted-foreground">
                        {partSpecLine(part)}
                      </div>
                    </div>
                  </div>

                  {/* Hairline Footer */}
                  <div className="flex items-center justify-between gap-2 border-t border-border/50 px-3.5 pt-2.5 pb-3.5">
                    <div className="text-[15px] font-semibold tabular-nums text-[var(--accent-text)]">
                      {formatVnd(part.priceVnd)}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleTryInWorkbench(part)}
                        title="Lắp thử vào Tự lắp thủ công"
                        aria-label={`Lắp thử ${part.name}`}
                        className="inline-flex h-[30px] w-[30px] items-center justify-center rounded-full border border-input bg-transparent text-[var(--fg-2)] transition-colors hover:border-[var(--fg-2)] hover:bg-secondary hover:text-foreground"
                      >
                        <Wrench size={13} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        disabled={outOfStock || addCartMutation.isPending}
                        onClick={() => addCartMutation.mutate({ componentId: part.id, quantity: 1 })}
                        title={outOfStock ? 'Tạm hết hàng' : 'Thêm vào giỏ hàng'}
                        aria-label={`Thêm ${part.name} vào giỏ hàng`}
                        className={`inline-flex h-[30px] w-[30px] items-center justify-center rounded-full border transition-colors ${
                          added
                            ? 'border-[var(--ok)] bg-[var(--ok-soft)] text-[var(--ok)]'
                            : 'border-transparent bg-primary text-primary-foreground hover:opacity-90 disabled:opacity-40'
                        }`}
                      >
                        {added ? (
                          <Check size={13} aria-hidden="true" />
                        ) : (
                          <ShoppingCart size={13} aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Shared Centered 2-Column Product Overview Dialog (@shadcnstore/product-overview-6) */}
      <ProductDetailDialog
        part={detailPart}
        onClose={() => setDetailPart(null)}
        context="storefront"
        addingToCart={addCartMutation.isPending}
        onAddToCart={(part, quantity) =>
          addCartMutation.mutate({ componentId: part.id, quantity })
        }
        onMountInWorkbench={(part) => handleTryInWorkbench(part)}
      />
    </div>
  );
}
