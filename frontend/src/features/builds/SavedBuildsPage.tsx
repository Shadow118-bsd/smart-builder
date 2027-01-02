import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BookmarkCheck,
  Check,
  Cpu,
  GitCompare,
  Printer,
  RefreshCw,
  ShoppingCart,
  Trash2,
  Wrench,
  Eye,
  LogIn,
} from 'lucide-react';
import { apiRequest, ApiClientError } from '../../lib/api-client';
import {
  CATEGORY_SHORT,
  formatVnd,
  getSlotGroup,
  OBJECTIVE_LABELS,
  TIER_LABELS,
} from '../../lib/format';
import type {
  BuildSnapshot,
  ComponentCategory,
  ComponentItem,
  RevalidateBuildResponse,
  SavedBuildItem,
  SlotGroup,
} from '../../lib/types';
import { useAppStore } from '../../stores/app-store';
import { PartThumbSm } from '../../components/ProductThumb';
import { StatusPill } from '../../components/StatusPill';
import { RadarScoreChart } from '../../components/RadarScoreChart';
import {
  PrintableDocumentDialog,
  type PrintableDocumentPayload,
} from '../../components/PrintableDocumentDialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

const SERIES_COLORS = [
  { color: '#e6aa3c', fill: 'rgba(230, 170, 60, 0.20)' },
  { color: '#60a5fa', fill: 'rgba(96, 165, 250, 0.16)' },
  { color: '#4ade80', fill: 'rgba(74, 222, 128, 0.16)' },
];

const CORE_CATEGORIES: ComponentCategory[] = [
  'CPU',
  'MAINBOARD',
  'RAM',
  'GPU',
  'SSD',
  'PSU',
  'CASE',
  'COOLER',
];

const TIER_ORDER: SlotGroup[] = ['CORE', 'EXPANSION', 'PERIPHERAL'];

export function SavedBuildsPage() {
  const queryClient = useQueryClient();
  const {
    user,
    compareBuildIds,
    setAuthModalOpen,
    openBuildInConfigurator,
    cloneBuildToWorkbench,
    toggleCompareBuild,
    setCompareBuilds,
    setActivePage,
    showToast,
  } = useAppStore();

  const [detailItemId, setDetailItemId] = useState<string | null>(null);
  const [printDoc, setPrintDoc] = useState<PrintableDocumentPayload | null>(null);
  const [editName, setEditName] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [revalidatedByBuildId, setRevalidatedByBuildId] = useState<
    Record<string, RevalidateBuildResponse>
  >({});
  const [pendingDeleteItem, setPendingDeleteItem] = useState<SavedBuildItem | null>(null);
  const [compareSheetOpen, setCompareSheetOpen] = useState(false);
  const [onlyDiff, setOnlyDiff] = useState(false);

  const savedQuery = useQuery({
    queryKey: ['saved-builds', user?.id],
    queryFn: ({ signal }) => apiRequest<{ items: SavedBuildItem[] }>('/builds/saved', { signal }),
    enabled: Boolean(user),
    staleTime: 15_000,
  });

  const allPartsQuery = useQuery({
    queryKey: ['catalog', 'all-for-clone'],
    queryFn: ({ signal }) => apiRequest<{ items: ComponentItem[] }>('/catalog/components', { signal }),
    staleTime: 60_000,
  });

  const compareQuery = useQuery({
    queryKey: ['saved-quick-compare', compareBuildIds],
    queryFn: ({ signal }) =>
      apiRequest<{
        builds: BuildSnapshot[];
        differentCategories: ComponentCategory[];
        presentCategories?: ComponentCategory[];
        priceRangeVnd: { min: number; max: number; delta: number };
      }>('/builds/compare', {
        method: 'POST',
        body: JSON.stringify({ buildIds: compareBuildIds }),
        signal,
      }),
    enabled: compareSheetOpen && compareBuildIds.length >= 2,
  });

  const renameMutation = useMutation({
    mutationFn: (payload: { savedId: string; customName: string; notes: string; expectedVersion: number }) =>
      apiRequest<SavedBuildItem>(`/builds/saved/${payload.savedId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          customName: payload.customName.trim(),
          notes: payload.notes.trim() || null,
          expectedVersion: payload.expectedVersion,
        }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['saved-builds'] });
      showToast('Đã lưu tên và ghi chú cấu hình');
    },
    onError: (err) => {
      showToast(err instanceof ApiClientError ? err.message : 'Không thể cập nhật cấu hình');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (savedItem: SavedBuildItem) =>
      apiRequest<{ deleted: true; id: string }>(`/builds/saved/${savedItem.id}`, {
        method: 'DELETE',
      }),
    onSuccess: (_res, deletedItem) => {
      void queryClient.invalidateQueries({ queryKey: ['saved-builds'] });
      if (compareBuildIds.includes(deletedItem.buildId)) {
        setCompareBuilds(compareBuildIds.filter((id) => id !== deletedItem.buildId));
      }
      if (detailItemId === deletedItem.id) {
        setDetailItemId(null);
      }
      setPendingDeleteItem(null);
      showToast(`Đã xóa cấu hình "${deletedItem.customName}"`);
    },
    onError: (err) => {
      showToast(err instanceof ApiClientError ? err.message : 'Không thể xóa cấu hình đã lưu');
    },
  });

  const revalidateMutation = useMutation({
    mutationFn: (buildId: string) =>
      apiRequest<RevalidateBuildResponse>(`/builds/${buildId}/revalidate`, { method: 'POST' }),
    onSuccess: (res, buildId) => {
      setRevalidatedByBuildId((prev) => ({ ...prev, [buildId]: res }));
      const changedCount = res.changedItemsCount ?? res.priceChanges.filter((p) => p.deltaVnd !== 0).length;
      if (!res.hasPriceChanges && !res.hasOutOfStock && res.isStillCompatible) {
        showToast('Giá và tình trạng kho vẫn khớp hoàn toàn hôm nay');
      } else if (res.hasOutOfStock) {
        showToast('Phát hiện có linh kiện tạm hết hàng trong kho');
      } else {
        showToast(`Đã kiểm tra xong: có ${changedCount} linh kiện vừa cập nhật giá mới`);
      }
    },
    onError: (err) => {
      showToast(err instanceof ApiClientError ? err.message : 'Không thể kiểm tra lại cấu hình');
    },
  });

  const exportCartMutation = useMutation({
    mutationFn: async (buildId: string) => {
      try {
        return await apiRequest(`/cart/from-build/${buildId}`, {
          method: 'POST',
          body: JSON.stringify({ acceptUpdatedPrices: false }),
        });
      } catch (err) {
        if (err instanceof ApiClientError && err.code === 'PRICE_CHANGED_RECONFIRM') {
          return apiRequest(`/cart/from-build/${buildId}`, {
            method: 'POST',
            body: JSON.stringify({ acceptUpdatedPrices: true }),
          });
        }
        throw err;
      }
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['cart'] });
      setCompareSheetOpen(false);
      setDetailItemId(null);
      setActivePage('cart');
      showToast('Đã đưa trọn bộ cấu hình vào giỏ hàng');
    },
    onError: (err) => showToast(err instanceof ApiClientError ? err.message : 'Không thể xuất giỏ hàng'),
  });

  if (!user) {
    return (
      <div className="mx-auto max-w-xl rounded-[14px] bg-card p-10 text-center">
        <div className="mb-3 inline-flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-text)]">
          <BookmarkCheck size={20} aria-hidden="true" />
        </div>
        <h1 className="mt-0 mb-1.5 text-lg font-semibold text-foreground">
          Đăng nhập để xem cấu hình đã lưu
        </h1>
        <p className="mx-auto mt-0 mb-5 max-w-md text-[13px] text-muted-foreground">
          Mỗi cấu hình bạn lưu từ Tư vấn AI hoặc Tự lắp thủ công sẽ giữ nguyên giá lịch sử, hỗ trợ
          kiểm tra lại giá hiện tại và so sánh song song.
        </p>
        <Button type="button" className="rounded-full" onClick={() => setAuthModalOpen(true)}>
          <LogIn size={15} aria-hidden="true" />
          <span>Đăng nhập ngay</span>
        </Button>
      </div>
    );
  }

  if (savedQuery.isLoading) {
    return (
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3" aria-busy="true">
        {Array.from({ length: 3 }).map((_, idx) => (
          <div key={idx} className="h-44 animate-pulse rounded-[14px] bg-card" />
        ))}
      </div>
    );
  }

  if (savedQuery.isError) {
    return (
      <div className="rounded-[14px] border border-[var(--err)]/40 bg-[var(--err-soft)] p-6 text-center" role="alert">
        <p className="mt-0 mb-3 text-sm text-[var(--err)]">
          Không tải được danh sách cấu hình đã lưu lúc này.
        </p>
        <Button type="button" variant="outline" onClick={() => void savedQuery.refetch()}>
          Thử tải lại
        </Button>
      </div>
    );
  }

  const items = savedQuery.data?.items ?? [];

  if (items.length === 0) {
    return (
      <div className="mx-auto max-w-xl rounded-[14px] bg-card p-10 text-center">
        <h1 className="mt-0 mb-1.5 text-lg font-semibold text-foreground">
          Bạn chưa lưu cấu hình PC nào
        </h1>
        <p className="mx-auto mt-0 mb-5 max-w-md text-[13px] text-muted-foreground">
          Hãy chạy Tư vấn cấu hình hoặc phối bộ máy ở Tự lắp thủ công rồi bấm &quot;Lưu cấu hình&quot;.
        </p>
        <div className="flex flex-wrap justify-center gap-2.5">
          <Button type="button" className="rounded-full" onClick={() => setActivePage('configurator')}>
            Đi tới Tư vấn cấu hình
          </Button>
          <Button type="button" variant="outline" className="rounded-full" onClick={() => setActivePage('workbench')}>
            Mở Tự lắp thủ công
          </Button>
        </div>
      </div>
    );
  }

  const detailItem = items.find((i) => i.id === detailItemId) ?? null;
  const detailReval = detailItem ? revalidatedByBuildId[detailItem.buildId] : undefined;

  const comparedBuilds = compareQuery.data?.builds ?? [];
  const presentCats = compareQuery.data?.presentCategories ?? CORE_CATEGORIES;
  const diffSet = new Set(compareQuery.data?.differentCategories ?? []);
  const visibleCats = onlyDiff ? presentCats.filter((c) => diffSet.has(c)) : presentCats;

  function openDetailModal(item: SavedBuildItem) {
    setDetailItemId(item.id);
    setEditName(item.customName);
    setEditNotes(item.notes ?? '');
  }

  return (
    <div className="mx-auto flex max-w-[1440px] flex-col gap-5 px-6 py-7 pb-16 lg:px-10">
      {/* Clean Hairline Header */}
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-border pb-4">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
            Thư viện cá nhân
          </div>
          <h1 className="mt-1 mb-0 text-[24px] font-semibold tracking-[-0.03em] text-foreground">
            Cấu hình đã lưu <span className="mono text-[16px] font-normal text-muted-foreground">({items.length})</span>
          </h1>
        </div>
        <button
          type="button"
          onClick={() => setActivePage('configurator')}
          className="inline-flex h-9 items-center rounded-full border-0 bg-primary px-4 text-[12.5px] font-semibold text-primary-foreground transition-opacity hover:opacity-85"
        >
          + Tạo cấu hình mới
        </button>
      </div>

      {/* Flat Hairline Saved Builds List (Matches MinimalSavedScreen 1:1) */}
      <div>
        {items.map((item) => {
          const isInCompare = compareBuildIds.includes(item.buildId);
          const reval = revalidatedByBuildId[item.buildId];
          const cpu = item.build.slots.find((s) => s.category === 'CPU')?.name ?? '';
          const gpuSlot = item.build.slots.find((s) => s.category === 'GPU');
          const gpuLabel = gpuSlot?.name ?? (item.build.useIgpu ? 'Đồ họa tích hợp CPU' : '');
          const totalItemsCount = item.build.slots.reduce((sum, s) => sum + (s.quantity ?? 1), 0);

          return (
            <article
              key={item.id}
              className="flex flex-col justify-between gap-4 border-b border-border py-5"
            >
              <div>
                {/* Top row: Title + Compare pill */}
                <div className="flex items-start justify-between gap-2.5">
                  <button
                    type="button"
                    onClick={() => openDetailModal(item)}
                    className="min-w-0 border-0 bg-transparent p-0 text-left"
                  >
                    <h2 className="m-0 truncate text-[15px] font-semibold text-foreground hover:text-[var(--accent-text)]">
                      {item.customName}
                    </h2>
                  </button>

                  <button
                    type="button"
                    onClick={() => toggleCompareBuild(item.buildId)}
                    aria-pressed={isInCompare}
                    className={`inline-flex h-6 shrink-0 items-center gap-1 rounded-full border px-2.5 text-[11px] font-medium transition-colors ${
                      isInCompare
                        ? 'border-primary bg-[var(--accent-soft)] text-[var(--accent-text)]'
                        : 'border-input bg-transparent text-muted-foreground hover:border-primary hover:text-foreground'
                    }`}
                  >
                    {isInCompare && <Check size={11} />}
                    <span>So sánh</span>
                  </button>
                </div>

                {/* 1-Line Hardware Summary */}
                <p className="mt-1.5 mb-0 truncate text-[12.5px] text-muted-foreground">
                  {[cpu, gpuLabel].filter(Boolean).join(' · ') || `${totalItemsCount} linh kiện`}
                </p>

                {/* Minimal Status Tags */}
                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <span className="rounded-[6px] bg-secondary px-2 py-0.5 text-[11px] font-medium text-[var(--fg-2)]">
                    {OBJECTIVE_LABELS[item.build.objectivePolicy]}
                  </span>
                  {item.build.useIgpu && (
                    <span className="inline-flex items-center gap-1 rounded-[6px] bg-secondary px-2 py-0.5 text-[11px] font-medium text-foreground">
                      <Cpu size={11} aria-hidden="true" />
                      <span>iGPU</span>
                    </span>
                  )}
                  {reval ? (
                    <span
                      className={`rounded-[6px] px-2 py-0.5 text-[11px] font-medium ${
                        reval.isStillCompatible && !reval.hasPriceChanges && !reval.hasOutOfStock
                          ? 'bg-[var(--ok-soft)] text-[var(--ok)]'
                          : 'bg-[var(--warn-soft)] text-[var(--warn)]'
                      }`}
                    >
                      {!reval.hasPriceChanges && !reval.hasOutOfStock
                        ? 'Khớp giá kho'
                        : reval.hasOutOfStock
                          ? 'Có món hết hàng'
                          : 'Giá vừa cập nhật'}
                    </span>
                  ) : (
                    <span className="rounded-[6px] bg-[var(--ok-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--ok)]">
                      {totalItemsCount} linh kiện
                    </span>
                  )}
                </div>
              </div>

              {/* Clean Hairline Footer: Price Left + 3 Compact Circular Icon Buttons Right */}
              <div className="flex items-center justify-between gap-2 border-t border-border/60 pt-3.5">
                <div>
                  <div className="mono text-[17px] font-bold tracking-tight text-[var(--accent-text)]">
                    {formatVnd(item.build.totalPriceVnd)}
                  </div>
                  <div className="text-[11px] text-muted-foreground">
                    Lưu {new Date(item.updatedAt).toLocaleDateString('vi-VN')}
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    title="Xóa cấu hình đã lưu"
                    aria-label={`Xóa ${item.customName}`}
                    onClick={() => setPendingDeleteItem(item)}
                    className="inline-flex h-[34px] w-[34px] items-center justify-center rounded-full border border-input bg-transparent text-muted-foreground transition-colors hover:border-[var(--err)]/50 hover:bg-[var(--err-soft)] hover:text-[var(--err)]"
                  >
                    <Trash2 size={14} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    title="Xem chi tiết, ghi chú & kiểm tra giá"
                    aria-label={`Xem chi tiết ${item.customName}`}
                    onClick={() => openDetailModal(item)}
                    className="inline-flex h-[34px] w-[34px] items-center justify-center rounded-full border border-input bg-transparent text-foreground transition-colors hover:border-primary hover:bg-secondary"
                  >
                    <Eye size={14} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    title="Thêm trọn bộ vào giỏ hàng"
                    aria-label={`Thêm ${item.customName} vào giỏ hàng`}
                    disabled={exportCartMutation.isPending}
                    onClick={() => exportCartMutation.mutate(item.buildId)}
                    className="inline-flex h-[34px] w-[34px] items-center justify-center rounded-full bg-primary text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-45"
                  >
                    <ShoppingCart size={14} aria-hidden="true" />
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {/* Centered Saved Build Detail Dialog (Opened by Eye Icon — MASTER.md §1.1) */}
      <Dialog open={Boolean(detailItem)} onOpenChange={(o) => !o && setDetailItemId(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto border-border bg-card text-card-foreground sm:max-w-[780px]">
          {detailItem && (
            <>
              <DialogHeader>
                <div className="flex flex-wrap items-start justify-between gap-3 pr-6">
                  <div>
                    <DialogTitle className="text-[18px]">{detailItem.customName}</DialogTitle>
                    <DialogDescription className="mt-1 text-[12.5px] text-muted-foreground">
                      {OBJECTIVE_LABELS[detailItem.build.objectivePolicy]} · Lưu lần #{detailItem.version} ·{' '}
                      {new Date(detailItem.updatedAt).toLocaleDateString('vi-VN')}
                    </DialogDescription>
                  </div>
                  <div className="text-right">
                    <div className="mono text-[20px] font-bold text-[var(--accent-text)]">
                      {formatVnd(detailItem.build.totalPriceVnd)}
                    </div>
                    <button
                      type="button"
                      disabled={revalidateMutation.isPending}
                      onClick={() => revalidateMutation.mutate(detailItem.buildId)}
                      className="mt-1 inline-flex items-center gap-1 rounded-full border border-input bg-secondary px-2.5 py-0.5 text-[11px] font-medium text-foreground transition-colors hover:border-primary"
                    >
                      <RefreshCw size={11} className={revalidateMutation.isPending ? 'animate-spin' : ''} />
                      <span>Kiểm tra giá hôm nay</span>
                    </button>
                  </div>
                </div>
              </DialogHeader>

              {/* Revalidation Result Banner */}
              {detailReval && (
                <div
                  className={`rounded-xl px-3.5 py-2.5 text-[12.5px] ${
                    detailReval.isStillCompatible && !detailReval.hasPriceChanges && !detailReval.hasOutOfStock
                      ? 'bg-[var(--ok-soft)] text-[var(--ok)]'
                      : 'bg-[var(--warn-soft)] text-[var(--warn)]'
                  }`}
                >
                  {!detailReval.hasPriceChanges && !detailReval.hasOutOfStock && detailReval.isStillCompatible ? (
                    <span>Giá và tồn kho các linh kiện đều giữ nguyên khớp với hôm nay.</span>
                  ) : (
                    <div className="flex flex-col gap-1">
                      {detailReval.hasPriceChanges && (
                        <span>
                          Tổng giá kho hôm nay:{' '}
                          <strong className="mono">{formatVnd(detailReval.currentTotalPriceVnd)}</strong>
                        </span>
                      )}
                      {detailReval.hasOutOfStock && (
                        <span>Có linh kiện hiện đang tạm hết hàng trong kho.</span>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Full 3-Tier Hairline Parts List */}
              <div className="mt-2 space-y-4">
                {TIER_ORDER.map((tier) => {
                  const tierSlots = detailItem.build.slots.filter(
                    (s) => (s.tier ?? getSlotGroup(s.category)) === tier,
                  );
                  if (tierSlots.length === 0 && !(tier === 'CORE' && detailItem.build.useIgpu)) {
                    return null;
                  }
                  return (
                    <div key={tier}>
                      <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-muted-foreground">
                        {TIER_LABELS[tier]}
                      </div>
                      <div className="border-t border-border">
                        {tierSlots.map((s) => (
                          <div
                            key={`${s.category}-${s.componentId}`}
                            className="grid grid-cols-[80px_minmax(0,1fr)_auto] items-center gap-3 border-b border-border/60 py-2 text-[12.5px] last:border-b-0"
                          >
                            <span className="font-semibold text-muted-foreground">
                              {CATEGORY_SHORT[s.category]}
                            </span>
                            <div className="flex min-w-0 items-center gap-2">
                              <PartThumbSm category={s.category} imageUrl={s.imageUrl} alt={s.name} />
                              <span className="truncate font-medium text-foreground">
                                {s.name}
                                {(s.quantity ?? 1) > 1 ? ` ×${s.quantity}` : ''}
                              </span>
                            </div>
                            <span className="mono shrink-0 font-medium text-foreground">
                              {formatVnd(s.priceVnd * (s.quantity ?? 1))}
                            </span>
                          </div>
                        ))}
                        {tier === 'CORE' && detailItem.build.useIgpu && (
                          <div className="grid grid-cols-[80px_minmax(0,1fr)_auto] items-center gap-3 border-t border-border/60 py-2 text-[12.5px]">
                            <span className="font-semibold text-muted-foreground">GPU</span>
                            <span className="text-foreground">Đồ họa tích hợp sẵn trên CPU</span>
                            <span className="mono text-[var(--ok)]">0 ₫</span>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Monochrome Benchmark Metrics */}
              {detailItem.build.scores.metrics && (
                <div className="mt-3 grid grid-cols-3 gap-3 border-t border-border pt-3.5 text-xs">
                  <div>
                    <div className="text-muted-foreground">Game 1080p</div>
                    <div className="mono mt-0.5 text-sm font-semibold text-foreground">
                      ~{detailItem.build.scores.metrics.fps1080p} FPS
                    </div>
                  </div>
                  <div>
                    <div className="text-muted-foreground">Game AAA 2K</div>
                    <div className="mono mt-0.5 text-sm font-semibold text-foreground">
                      ~{detailItem.build.scores.metrics.fps2k} FPS
                    </div>
                  </div>
                  <div>
                    <div className="text-muted-foreground">Tải &amp; Độ ồn</div>
                    <div className="mono mt-0.5 text-sm font-semibold text-foreground">
                      {detailItem.build.scores.metrics.estimatedWatts}W · ~{detailItem.build.scores.metrics.noiseDb} dB
                    </div>
                  </div>
                </div>
              )}

              {/* Inline Name & Notes Editor inside Dialog */}
              <div className="mt-3 rounded-xl bg-secondary/50 p-3.5">
                <div className="mb-2 text-[11.5px] font-semibold uppercase tracking-wide text-muted-foreground">
                  Tên &amp; Ghi chú cá nhân
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <Input
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    placeholder="Tên cấu hình"
                    aria-label="Tên cấu hình"
                    className="h-9 bg-card text-xs"
                  />
                  <div className="flex gap-2">
                    <Input
                      value={editNotes}
                      onChange={(e) => setEditNotes(e.target.value)}
                      placeholder="Ghi chú thêm..."
                      aria-label="Ghi chú cấu hình"
                      className="h-9 flex-1 bg-card text-xs"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={editName.trim().length < 2 || renameMutation.isPending}
                      onClick={() =>
                        renameMutation.mutate({
                          savedId: detailItem.id,
                          customName: editName,
                          notes: editNotes,
                          expectedVersion: detailItem.version,
                        })
                      }
                    >
                      <Check size={13} />
                      <span>Lưu</span>
                    </Button>
                  </div>
                </div>
              </div>

              <DialogFooter className="mt-3 flex flex-wrap items-center justify-between gap-2 sm:justify-between">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="text-[var(--err)] hover:border-[var(--err)]/50 hover:bg-[var(--err-soft)]"
                  onClick={() => setPendingDeleteItem(detailItem)}
                >
                  <Trash2 size={13} />
                  <span>Xóa cấu hình</span>
                </Button>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setDetailItemId(null);
                      openBuildInConfigurator(detailItem.build);
                    }}
                  >
                    Mở ở Tư vấn
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      setPrintDoc({
                        kind: 'quote',
                        title: detailItem.customName,
                        subtitle: detailItem.notes ?? `Định hướng: ${OBJECTIVE_LABELS[detailItem.build.objectivePolicy]}`,
                        createdAt: detailItem.updatedAt,
                        rows: detailItem.build.slots.map((s) => ({
                          category: s.category,
                          name: s.name,
                          quantity: s.quantity ?? 1,
                          unitPriceVnd: s.priceVnd,
                        })),
                        totalVnd: detailItem.build.totalPriceVnd,
                      })
                    }
                  >
                    <Printer size={13} />
                    <span>In báo giá</span>
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setDetailItemId(null);
                      cloneBuildToWorkbench(detailItem.build, allPartsQuery.data?.items ?? []);
                    }}
                  >
                    <Wrench size={13} />
                    <span>Sửa ở Tự lắp</span>
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={exportCartMutation.isPending}
                    onClick={() => exportCartMutation.mutate(detailItem.buildId)}
                  >
                    <ShoppingCart size={13} />
                    <span>Thêm vào giỏ hàng</span>
                  </Button>
                </div>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Confirm Delete AlertDialog (BR-010) */}
      <Dialog
        open={Boolean(pendingDeleteItem)}
        onOpenChange={(open) => {
          if (!open && !deleteMutation.isPending) setPendingDeleteItem(null);
        }}
      >
        <DialogContent
          role="alertdialog"
          className="border-border bg-card text-card-foreground sm:max-w-[440px]"
        >
          <DialogHeader>
            <DialogTitle>Xác nhận xóa cấu hình đã lưu?</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Cấu hình{' '}
              <strong className="text-foreground">{pendingDeleteItem?.customName}</strong> sẽ bị gỡ
              khỏi danh sách Đã lưu của bạn. Thao tác này không thể hoàn tác.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="mt-2 gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={deleteMutation.isPending}
              onClick={() => setPendingDeleteItem(null)}
            >
              Giữ lại
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={deleteMutation.isPending}
              onClick={() => {
                if (pendingDeleteItem) deleteMutation.mutate(pendingDeleteItem);
              }}
            >
              {deleteMutation.isPending ? 'Đang xóa...' : 'Xác nhận xóa'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Floating Compare Tray (.u293-tr) */}
      {compareBuildIds.length >= 2 && (
        <div className="fixed bottom-5 left-1/2 z-40 flex -translate-x-1/2 items-center gap-3 rounded-full border border-input bg-card px-4 py-2 shadow-[var(--shadow-md)]">
          <span className="text-[12.5px] font-medium text-foreground">
            Đã chọn <strong className="mono">{compareBuildIds.length}</strong> cấu hình
          </span>
          <button
            type="button"
            onClick={() => setCompareBuilds([])}
            className="border-0 bg-transparent px-2 text-[12px] text-muted-foreground hover:text-foreground"
          >
            Bỏ chọn
          </button>
          <button
            type="button"
            onClick={() => setCompareSheetOpen(true)}
            className="inline-flex h-8 items-center gap-1.5 rounded-full bg-primary px-3.5 text-[12.5px] font-semibold text-primary-foreground transition-opacity hover:opacity-90"
          >
            <GitCompare size={13} aria-hidden="true" />
            <span>So sánh ngay</span>
          </button>
        </div>
      )}

      {/* Quick Compare Sheet Dialog */}
      <Dialog open={compareSheetOpen} onOpenChange={setCompareSheetOpen}>
        <DialogContent className="max-h-[88vh] overflow-y-auto border-border bg-card text-card-foreground sm:max-w-[960px]">
          <DialogHeader>
            <div className="flex flex-wrap items-center justify-between gap-3 pr-6">
              <div>
                <DialogTitle>So sánh cấu hình đã lưu</DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground">
                  Đối chiếu hiệu năng thực tế, chênh lệch giá và linh kiện khác nhau ngay tại chỗ.
                </DialogDescription>
              </div>
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-border bg-secondary px-3 py-1 text-xs font-medium text-foreground">
                <Switch checked={onlyDiff} onCheckedChange={setOnlyDiff} />
                <span>
                  Chỉ hiện điểm khác biệt ({diffSet.size}/{presentCats.length})
                </span>
              </label>
            </div>
          </DialogHeader>

          {compareQuery.isLoading ? (
            <div className="py-10 text-center text-sm text-muted-foreground" role="status" aria-busy="true">
              Đang tổng hợp dữ liệu so sánh...
            </div>
          ) : comparedBuilds.length >= 2 ? (
            <div className="flex flex-col gap-5">
              <div className="grid grid-cols-1 items-center gap-4 rounded-xl bg-secondary p-4 lg:grid-cols-12">
                <div className="lg:col-span-5">
                  <RadarScoreChart
                    series={comparedBuilds.map((b, idx) => ({
                      label: `#${idx + 1} (${formatVnd(b.totalPriceVnd)})`,
                      color: SERIES_COLORS[idx % 3]!.color,
                      fill: SERIES_COLORS[idx % 3]!.fill,
                      scores: b.scores,
                    }))}
                  />
                </div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 lg:col-span-7">
                  {comparedBuilds.map((b, idx) => (
                    <div key={b.id} className="flex flex-col justify-between rounded-xl bg-card p-3.5">
                      <div>
                        <StatusPill tone="info" label={`Phương án #${idx + 1}`} />
                        <div className="mono mt-2 text-base font-bold text-[var(--accent-text)]">
                          {formatVnd(b.totalPriceVnd)}
                        </div>
                        <div className="mono text-xs text-muted-foreground">
                          Tổng điểm: {b.scores.sOverall}/100
                        </div>
                        {b.scores.metrics && (
                          <div className="mono mt-1 text-[11px] text-muted-foreground">
                            1080p ~{b.scores.metrics.fps1080p} FPS · 2K ~{b.scores.metrics.fps2k} FPS
                          </div>
                        )}
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        className="mt-3 w-full rounded-full"
                        disabled={exportCartMutation.isPending}
                        onClick={() => exportCartMutation.mutate(b.id)}
                      >
                        Đưa vào giỏ
                      </Button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="overflow-x-auto border-t border-border">
                <table className="w-full border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-border">
                      <th className="p-3 text-left font-medium text-muted-foreground">Linh kiện</th>
                      {comparedBuilds.map((b, idx) => (
                        <th key={b.id} className="p-3 text-left font-semibold text-foreground">
                          Phương án #{idx + 1}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {visibleCats.map((cat) => {
                      const isDiff = diffSet.has(cat);
                      return (
                        <tr
                          key={cat}
                          className={`border-b border-border/70 last:border-b-0 ${
                            isDiff ? 'bg-[var(--col-hl)]' : ''
                          }`}
                        >
                          <td className="p-3 font-semibold text-[var(--accent-text)]">
                            {CATEGORY_SHORT[cat]}
                          </td>
                          {comparedBuilds.map((b) => {
                            const catSlots = b.slots.filter((s) => s.category === cat);
                            return (
                              <td key={b.id} className="p-3">
                                {catSlots.length > 0 ? (
                                  <div className="flex flex-col gap-1">
                                    {catSlots.map((slot) => (
                                      <div key={slot.componentId}>
                                        <div className="font-medium text-foreground">
                                          {slot.name}
                                          {(slot.quantity ?? 1) > 1 ? ` ×${slot.quantity}` : ''}
                                        </div>
                                        <div className="mono text-[11px] text-muted-foreground">
                                          {formatVnd(slot.priceVnd * (slot.quantity ?? 1))}
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                ) : cat === 'GPU' && b.useIgpu ? (
                                  <span className="font-medium text-muted-foreground">
                                    Đồ họa tích hợp CPU
                                  </span>
                                ) : (
                                  <span className="text-muted-foreground">—</span>
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      <PrintableDocumentDialog document={printDoc} onClose={() => setPrintDoc(null)} />
    </div>
  );
}
