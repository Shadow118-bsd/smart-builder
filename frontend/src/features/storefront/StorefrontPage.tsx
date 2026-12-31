import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Search, SlidersHorizontal } from 'lucide-react';
import { apiRequest, ApiClientError } from '../../lib/api-client';
import { formatVnd, getSlotGroup, partSpecLine } from '../../lib/format';
import type { ComponentCategory, ComponentItem, SlotGroup } from '../../lib/types';
import { useAppStore } from '../../stores/app-store';
import { ProductDetailDialog } from '../../components/ProductDetailDialog';
import { Button } from '@/components/ui/button';

const STOREFRONT_CATS: Array<{ id: 'ALL' | ComponentCategory; label: string }> = [
  { id: 'ALL', label: 'Tất cả' },
  { id: 'CPU', label: 'CPU' },
  { id: 'MAINBOARD', label: 'Mainboard' },
  { id: 'RAM', label: 'RAM' },
  { id: 'GPU', label: 'GPU' },
  { id: 'SSD', label: 'SSD' },
  { id: 'PSU', label: 'Nguồn' },
  { id: 'CASE', label: 'Vỏ máy' },
  { id: 'COOLER', label: 'Tản nhiệt' },
  { id: 'HDD', label: 'HDD' },
  { id: 'CASE_FAN', label: 'Quạt case' },
  { id: 'EXPANSION_CARD', label: 'Card mở rộng' },
  { id: 'MONITOR', label: 'Màn hình' },
  { id: 'KEYBOARD', label: 'Bàn phím' },
  { id: 'MOUSE', label: 'Chuột' },
  { id: 'AUDIO', label: 'Âm thanh' },
];

export function StorefrontPage() {
  const queryClient = useQueryClient();
  const { putWorkbenchPart, setActivePage, showToast } = useAppStore();

  const [tierFilter, setTierFilter] = useState<'ALL' | SlotGroup>('ALL');
  const [catFilter, setCatFilter] = useState<'ALL' | ComponentCategory>('ALL');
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
    if (tierFilter !== 'ALL') {
      list = list.filter((i) => (i.slotGroup ?? getSlotGroup(i.category)) === tierFilter);
    }
    if (catFilter !== 'ALL') {
      list = list.filter((i) => i.category === catFilter);
    }
    if (brandFilter !== 'ALL') {
      list = list.filter((i) => i.brand === brandFilter);
    }
    if (priceRange === '0-3000000') list = list.filter((i) => i.priceVnd < 3_000_000);
    else if (priceRange === '3000000-10000000')
      list = list.filter((i) => i.priceVnd >= 3_000_000 && i.priceVnd <= 10_000_000);
    else if (priceRange === '10000000-99999999') list = list.filter((i) => i.priceVnd > 10_000_000);

    if (sortBy === 'price-asc') list.sort((a, b) => a.priceVnd - b.priceVnd);
    else if (sortBy === 'price-desc') list.sort((a, b) => b.priceVnd - a.priceVnd);
    return list;
  }, [allItems, tierFilter, catFilter, brandFilter, priceRange, sortBy]);

  function handleTryInWorkbench(part: ComponentItem) {
    putWorkbenchPart(part);
    setActivePage('workbench');
    showToast(`Đã đưa "${part.name}" vào mục Tự lắp thủ công`);
  }

  return (
    <div className="mx-auto max-w-[1440px] px-6 py-6 lg:px-10">
      {/* Row 1: Minimalist Underline Tier Tabs + Right Filter Pills */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
        <div
          role="tablist"
          aria-label="Nhóm tầng linh kiện"
          className="flex flex-wrap items-center gap-6 text-[13.5px]"
        >
          {(
            [
              ['ALL', `Tất cả (${allItems.length})`],
              ['CORE', 'Lõi PC'],
              ['EXPANSION', 'Mở rộng nội bộ'],
              ['PERIPHERAL', 'Màn hình & Ngoại vi'],
            ] as const
          ).map(([id, label]) => {
            const active = tierFilter === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setTierFilter(id);
                  setCatFilter('ALL');
                }}
                className={`border-0 border-b-[1.5px] bg-transparent px-0 pt-0 pb-1 font-medium transition-colors ${
                  active
                    ? 'border-b-foreground text-foreground'
                    : 'border-b-transparent text-muted-foreground hover:text-foreground'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
          <div className="flex h-8 items-center gap-2 rounded-full border border-border bg-secondary px-3">
            <Search size={13} className="shrink-0 text-muted-foreground" aria-hidden="true" />
            <input
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Tìm CPU, VGA, màn hình..."
              aria-label="Tìm kiếm linh kiện"
              className="w-40 border-0 bg-transparent text-[12.5px] text-foreground placeholder:text-muted-foreground outline-none"
            />
          </div>

          <select
            aria-label="Lọc theo hãng"
            value={brandFilter}
            onChange={(e) => setBrandFilter(e.target.value)}
            className="h-8 rounded-full border border-border bg-secondary px-3 text-[12.5px] text-foreground outline-none"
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
            className="h-8 rounded-full border border-border bg-secondary px-3 text-[12.5px] text-foreground outline-none"
          >
            <option value="ALL">Mọi tầm giá</option>
            <option value="0-3000000">Dưới 3 triệu</option>
            <option value="3000000-10000000">3 – 10 triệu</option>
            <option value="10000000-99999999">Trên 10 triệu</option>
          </select>

          <select
            aria-label="Sắp xếp"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            className="h-8 rounded-full border border-border bg-secondary px-3 text-[12.5px] text-foreground outline-none"
          >
            <option value="default">Mặc định</option>
            <option value="price-asc">Giá tăng dần</option>
            <option value="price-desc">Giá giảm dần</option>
          </select>

          <label className="inline-flex h-8 cursor-pointer items-center gap-2 rounded-full border border-border bg-secondary px-3 text-[12px] text-[var(--fg-2)]">
            <input
              type="checkbox"
              className="h-3.5 w-3.5 rounded border border-input bg-background accent-primary"
              checked={showOutOfStock}
              onChange={(e) => setShowOutOfStock(e.target.checked)}
            />
            <span>Hiện hết hàng</span>
          </label>
        </div>
      </div>

      {/* Category Sub-strip (Single scrollable row — no orphan wrap) */}
      <div className="no-scrollbar mt-3 mb-7 flex items-center gap-1 overflow-x-auto flex-nowrap">
        {STOREFRONT_CATS.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            onClick={() => setCatFilter(id)}
            className={`shrink-0 whitespace-nowrap rounded-full border-0 px-2.5 py-1 text-[11.5px] font-medium transition-colors ${
              catFilter === id
                ? 'bg-primary text-primary-foreground'
                : 'bg-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Borderless 4-Column Gallery Grid */}
      {isLoading ? (
        <div className="grid grid-cols-1 gap-x-6 gap-y-9 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" aria-busy="true">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="space-y-3">
              <div className="aspect-[4/3] animate-pulse rounded-xl bg-secondary" />
              <div className="h-4 w-2/3 animate-pulse rounded bg-secondary" />
              <div className="h-3 w-1/2 animate-pulse rounded bg-secondary" />
            </div>
          ))}
        </div>
      ) : isError ? (
        <div className="rounded-xl bg-[var(--err-soft)] p-8 text-center" role="alert">
          <p className="mt-0 mb-3 text-sm text-[var(--err)]">
            Không tải được danh sách linh kiện lúc này.
          </p>
          <Button type="button" variant="outline" onClick={() => void refetch()}>
            Thử tải lại
          </Button>
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="py-16 text-center">
          <SlidersHorizontal size={20} className="mx-auto mb-2 text-muted-foreground" />
          <div className="text-[14px] font-medium text-foreground">
            Không tìm thấy linh kiện phù hợp với bộ lọc hiện tại.
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mt-4 rounded-full"
            onClick={() => {
              setTierFilter('ALL');
              setCatFilter('ALL');
              setBrandFilter('ALL');
              setPriceRange('ALL');
              setSearchText('');
            }}
          >
            Đặt lại bộ lọc
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-x-6 gap-y-9 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filteredItems.map((part) => {
            const added = recentlyAddedId === part.id;
            const outOfStock = part.stockQuantity <= 0;

            return (
              <article key={part.id} className="group flex flex-col">
                <button
                  type="button"
                  onClick={() => setDetailPart(part)}
                  className="mb-4 flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-xl border border-border/60 bg-[var(--img-backdrop)] p-4 transition-colors duration-200"
                >
                  <img
                    src={part.imageUrl}
                    alt={part.name}
                    loading="lazy"
                    className="part-cutout-img max-h-full max-w-full object-contain transition-transform duration-300 group-hover:scale-[1.04]"
                  />
                </button>

                <button
                  type="button"
                  onClick={() => setDetailPart(part)}
                  className="border-0 bg-transparent p-0 text-left text-[15px] font-semibold tracking-[-0.015em] text-foreground hover:underline"
                >
                  {part.name}
                </button>

                <p className="mt-1 mb-2.5 text-[12.5px] text-muted-foreground">
                  {partSpecLine(part)}
                </p>

                <div className="mt-auto flex items-center justify-between pt-1">
                  <span className="mono text-[14.5px] font-semibold text-foreground">
                    {formatVnd(part.priceVnd)}
                  </span>
                  <div className="flex items-center gap-4 text-[12.5px]">
                    <button
                      type="button"
                      onClick={() => handleTryInWorkbench(part)}
                      aria-label={`Lắp thử ${part.name}`}
                      className="border-0 bg-transparent p-0 text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                    >
                      Lắp thử
                    </button>
                    <button
                      type="button"
                      disabled={outOfStock || addCartMutation.isPending}
                      onClick={() => addCartMutation.mutate({ componentId: part.id, quantity: 1 })}
                      aria-label={`Thêm ${part.name} vào giỏ hàng`}
                      className={`border-0 bg-transparent p-0 font-medium underline-offset-4 hover:underline disabled:opacity-40 ${
                        added ? 'text-[var(--ok)]' : 'text-foreground'
                      }`}
                    >
                      {added ? 'Đã thêm' : outOfStock ? 'Hết hàng' : 'Thêm giỏ'}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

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
