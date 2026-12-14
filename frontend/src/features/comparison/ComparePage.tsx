import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Award, Eye, ShoppingBag, TrendingDown, Zap } from 'lucide-react';
import { apiRequest, ApiClientError } from '../../lib/api-client';
import { CATEGORY_SHORT, formatVnd, OBJECTIVE_LABELS } from '../../lib/format';
import type { BuildSnapshot, ComponentCategory, ScoreBreakdown } from '../../lib/types';
import { useAppStore } from '../../stores/app-store';
import { RadarScoreChart } from '../../components/RadarScoreChart';
import { PartThumbSm } from '../../components/ProductThumb';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

const SERIES_COLORS = [
  { color: '#e3af35', fill: 'rgba(227, 175, 53, 0.22)', bar: 'bg-[#e3af35]' },
  { color: '#60a5fa', fill: 'rgba(96, 165, 250, 0.18)', bar: 'bg-[#60a5fa]' },
  { color: '#4ade80', fill: 'rgba(74, 222, 128, 0.16)', bar: 'bg-[#4ade80]' },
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

const METRIC_ROWS: Array<{ key: keyof ScoreBreakdown; label: string }> = [
  { key: 'sPerf', label: 'Hiệu năng CPU/GPU' },
  { key: 'sFit', label: 'Độ phù hợp nhu cầu' },
  { key: 'sValue', label: 'Giá trị P/P thùng PC' },
  { key: 'sQuiet', label: 'Độ êm ái vận hành' },
  { key: 'sUpgrade', label: 'Khả năng nâng cấp' },
];

export function ComparePage() {
  const queryClient = useQueryClient();
  const { compareBuildIds, setActivePage, setActiveBuild, showToast } = useAppStore();
  const [onlyDiff, setOnlyDiff] = useState(false);

  const compareQuery = useQuery({
    queryKey: ['compare-builds', compareBuildIds],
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
    enabled: compareBuildIds.length >= 2,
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
      setActivePage('cart');
      showToast('Đã đưa bộ cấu hình đã chọn vào giỏ hàng');
    },
    onError: (err) => showToast(err instanceof ApiClientError ? err.message : 'Không thể xuất giỏ hàng'),
  });

  if (compareBuildIds.length < 2) {
    return (
      <Card className="items-center border-border p-10 text-center">
        <h2 className="mt-0 mb-2 text-[17px] font-semibold text-foreground">
          Chưa đủ 2 cấu hình để so sánh
        </h2>
        <p className="mt-0 mb-5 max-w-md text-sm text-muted-foreground">
          Hãy chạy mục &quot;Tư vấn cấu hình&quot; hoặc chọn từ danh sách &quot;Đã lưu&quot; rồi bấm So sánh.
        </p>
        <div className="flex flex-wrap justify-center gap-2.5">
          <Button type="button" onClick={() => setActivePage('configurator')}>
            Mở Tư vấn cấu hình
          </Button>
          <Button type="button" variant="outline" onClick={() => setActivePage('saved')}>
            Chọn từ Đã lưu
          </Button>
        </div>
      </Card>
    );
  }

  const data = compareQuery.data;
  const builds = data?.builds ?? [];
  const presentCats = data?.presentCategories ?? CORE_CATEGORIES;
  const diffSet = new Set(data?.differentCategories ?? []);
  const visibleCats = onlyDiff ? presentCats.filter((c) => diffSet.has(c)) : presentCats;

  let bestOverallIdx = 0;
  let bestPerfIdx = 0;
  let cheapestIdx = 0;
  builds.forEach((b, i) => {
    if (b.scores.sOverall > (builds[bestOverallIdx]?.scores.sOverall ?? -1)) bestOverallIdx = i;
    if (b.scores.sPerf > (builds[bestPerfIdx]?.scores.sPerf ?? -1)) bestPerfIdx = i;
    if (b.totalPriceVnd < (builds[cheapestIdx]?.totalPriceVnd ?? Infinity)) cheapestIdx = i;
  });

  const baseBuild = builds[0];
  const hasWorkloadMetrics = builds.some((b) => Boolean(b.scores.metrics));

  return (
    <div className="flex flex-col gap-5">
      {/* 1. Concrete Verdict & Winner Takeaways */}
      {builds.length >= 2 && data && (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <Card className="gap-1.5 border-border p-4">
            <div className="flex items-center gap-2 text-xs font-medium text-[var(--accent-text)]">
              <Award size={15} aria-hidden="true" />
              <span>Cân bằng tổng thể tốt nhất</span>
            </div>
            <div className="text-sm font-semibold text-foreground">
              Phương án #{bestOverallIdx + 1} · {OBJECTIVE_LABELS[builds[bestOverallIdx]!.objectivePolicy]}
            </div>
            <div className="mono text-xs text-muted-foreground">
              {builds[bestOverallIdx]!.scores.sOverall}/100 điểm · {formatVnd(builds[bestOverallIdx]!.totalPriceVnd)}
            </div>
          </Card>

          <Card className="gap-1.5 border-border p-4">
            <div className="flex items-center gap-2 text-xs font-medium text-blue-500">
              <Zap size={15} aria-hidden="true" />
              <span>Hiệu năng xử lý mạnh nhất</span>
            </div>
            <div className="text-sm font-semibold text-foreground">
              Phương án #{bestPerfIdx + 1} ·{' '}
              {builds[bestPerfIdx]!.slots.find((s) => s.category === 'GPU')?.name ??
                (builds[bestPerfIdx]!.useIgpu ? 'Đồ họa tích hợp CPU' : '')}
            </div>
            <div className="mono text-xs text-muted-foreground">
              Hiệu năng {builds[bestPerfIdx]!.scores.sPerf}/100 · Chênh giá tối đa {formatVnd(data.priceRangeVnd.delta)}
            </div>
          </Card>

          <Card className="gap-1.5 border-border p-4">
            <div className="flex items-center gap-2 text-xs font-medium text-[var(--ok)]">
              <TrendingDown size={15} aria-hidden="true" />
              <span>Chi phí tối ưu nhất</span>
            </div>
            <div className="text-sm font-semibold text-foreground">
              Phương án #{cheapestIdx + 1} · Tiết kiệm {formatVnd(data.priceRangeVnd.max - builds[cheapestIdx]!.totalPriceVnd)}
            </div>
            <div className="mono text-xs text-muted-foreground">
              Giá trị P/P: {builds[cheapestIdx]!.scores.sValue}/100 · {formatVnd(builds[cheapestIdx]!.totalPriceVnd)}
            </div>
          </Card>
        </div>
      )}

      {/* 2. Visual Radar + Side-by-Side Metric Bars */}
      <Card className="grid grid-cols-1 items-start gap-6 border-border p-5 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <h2 className="mt-0 mb-1.5 text-base font-semibold text-foreground">
            Biểu đồ Radar 5 trục ({builds.length} phương án)
          </h2>
          {data && (
            <p className="mt-0 mb-3 text-xs text-muted-foreground">
              Khoảng giá từ <strong className="mono text-foreground">{formatVnd(data.priceRangeVnd.min)}</strong> đến{' '}
              <strong className="mono text-foreground">{formatVnd(data.priceRangeVnd.max)}</strong> · Có{' '}
              <strong className="text-[var(--accent-text)]">
                {diffSet.size}/{presentCats.length} mục
              </strong>{' '}
              linh kiện khác nhau.
            </p>
          )}
          {builds.length > 0 && (
            <RadarScoreChart
              series={builds.map((b, idx) => ({
                label: `Phương án #${idx + 1} (${formatVnd(b.totalPriceVnd)})`,
                color: SERIES_COLORS[idx % 3]!.color,
                fill: SERIES_COLORS[idx % 3]!.fill,
                scores: b.scores,
              }))}
            />
          )}
        </div>

        <div className="flex flex-col gap-3.5 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="m-0 text-sm font-semibold text-foreground">
              Chi tiết chênh lệch từng chỉ số (0–100)
            </h3>
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-secondary px-3 py-1.5 text-xs font-medium text-foreground">
              <input
                type="checkbox"
                className="h-3.5 w-3.5 rounded accent-primary"
                checked={onlyDiff}
                onChange={(e) => setOnlyDiff(e.target.checked)}
              />
              <span>
                Chỉ hiện linh kiện khác nhau ({diffSet.size}/{presentCats.length})
              </span>
            </label>
          </div>

          <div className="flex flex-col gap-3">
            {METRIC_ROWS.map((row) => {
              const vals = builds.map((b) => Math.round(Number(b.scores[row.key] ?? 0)));
              const maxVal = Math.max(...vals);
              return (
                <div key={row.key} className="rounded-xl bg-secondary/70 p-3">
                  <div className="mb-2 flex items-center justify-between text-xs">
                    <span className="font-medium text-foreground">{row.label}</span>
                    <span className="mono text-[11px] text-muted-foreground">
                      Cao nhất: {maxVal}đ
                    </span>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    {builds.map((b, idx) => {
                      const v = Math.round(Number(b.scores[row.key] ?? 0));
                      const isMax = v === maxVal;
                      return (
                        <div key={b.id} className="flex items-center gap-2.5 text-xs">
                          <span className="w-24 shrink-0 text-muted-foreground">
                            Phương án #{idx + 1}
                          </span>
                          <div className="h-2 flex-1 overflow-hidden rounded-full bg-background">
                            <div
                              className={`h-full rounded-full ${SERIES_COLORS[idx % 3]!.bar}`}
                              style={{ width: `${v}%` }}
                            />
                          </div>
                          <span
                            className={`mono w-10 text-right font-semibold ${
                              isMax ? 'text-[var(--accent-text)]' : 'text-foreground'
                            }`}
                          >
                            {v}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </Card>

      {/* 3. Deterministic Workload Benchmark Comparison */}
      {hasWorkloadMetrics && (
        <Card className="border-border p-5">
          <h3 className="mt-0 mb-3 text-sm font-semibold text-foreground">
            Ước lượng hiệu năng thực tế theo tác vụ
          </h3>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-40">Chỉ số</TableHead>
                {builds.map((b, idx) => (
                  <TableHead key={b.id}>Phương án #{idx + 1}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow>
                <TableCell className="font-medium text-muted-foreground">Game 1080p High</TableCell>
                {builds.map((b) => (
                  <TableCell key={b.id} className="mono font-semibold text-foreground">
                    {b.scores.metrics ? `~${b.scores.metrics.fps1080p} FPS` : '—'}
                  </TableCell>
                ))}
              </TableRow>
              <TableRow>
                <TableCell className="font-medium text-muted-foreground">Game 2K AAA</TableCell>
                {builds.map((b) => (
                  <TableCell key={b.id} className="mono font-semibold text-foreground">
                    {b.scores.metrics ? `~${b.scores.metrics.fps2k} FPS` : '—'}
                  </TableCell>
                ))}
              </TableRow>
              <TableRow>
                <TableCell className="font-medium text-muted-foreground">Dựng phim / Render 4K</TableCell>
                {builds.map((b) => (
                  <TableCell key={b.id} className="mono font-semibold text-foreground">
                    {b.scores.metrics ? `${b.scores.metrics.render4kScore}/100` : '—'}
                  </TableCell>
                ))}
              </TableRow>
              <TableRow>
                <TableCell className="font-medium text-muted-foreground">Công suất & Độ ồn</TableCell>
                {builds.map((b) => (
                  <TableCell key={b.id} className="mono text-foreground">
                    {b.scores.metrics
                      ? `${b.scores.metrics.estimatedWatts}W · ${b.scores.metrics.noiseDb} dB`
                      : '—'}
                  </TableCell>
                ))}
              </TableRow>
            </TableBody>
          </Table>
        </Card>
      )}

      {/* 4. Component Diff Matrix across 3 Tiers */}
      <Card className="border-border p-5">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-28">Vị trí</TableHead>
              {builds.map((b, idx) => {
                const delta = baseBuild ? b.totalPriceVnd - baseBuild.totalPriceVnd : 0;
                const periphPrice = b.peripheralsTotalPriceVnd ?? 0;
                const pcPrice = b.pcTotalPriceVnd ?? b.totalPriceVnd - periphPrice;
                return (
                  <TableHead key={b.id}>
                    <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <span
                        className="inline-block h-2.5 w-2.5 rounded-full"
                        style={{ background: SERIES_COLORS[idx % 3]!.color }}
                      />
                      <span>Phương án #{idx + 1}</span>
                    </div>
                    <div className="mono mt-0.5 text-sm font-semibold text-[var(--accent-text)]">
                      {formatVnd(b.totalPriceVnd)}
                      {idx > 0 && delta !== 0 && (
                        <span className="ml-1.5 text-[11px] font-normal text-muted-foreground">
                          ({delta > 0 ? '+' : ''}{formatVnd(delta)})
                        </span>
                      )}
                    </div>
                    {periphPrice > 0 && (
                      <div className="mono text-[10.5px] font-normal text-muted-foreground">
                        PC {formatVnd(pcPrice)} + Ngoại vi {formatVnd(periphPrice)}
                      </div>
                    )}
                  </TableHead>
                );
              })}
            </TableRow>
          </TableHeader>
          <TableBody>
            {visibleCats.map((cat) => {
              const isDiff = diffSet.has(cat);
              return (
                <TableRow
                  key={cat}
                  className={isDiff ? 'bg-primary/[0.04]' : ''}
                >
                  <TableCell className="align-top">
                    <div className="font-semibold text-[var(--accent-text)]">{CATEGORY_SHORT[cat]}</div>
                    {isDiff && (
                      <span className="mt-1 inline-block rounded bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--accent-text)]">
                        Khác nhau
                      </span>
                    )}
                  </TableCell>
                  {builds.map((b, idx) => {
                    const catSlots = b.slots.filter((s) => s.category === cat);
                    const baseSum = (baseBuild?.slots.filter((s) => s.category === cat) ?? []).reduce(
                      (sum, s) => sum + s.priceVnd * (s.quantity ?? 1),
                      0,
                    );
                    const currentSum = catSlots.reduce(
                      (sum, s) => sum + s.priceVnd * (s.quantity ?? 1),
                      0,
                    );
                    const slotDelta = idx > 0 && catSlots.length > 0 ? currentSum - baseSum : 0;

                    return (
                      <TableCell key={b.id} className="align-top">
                        {catSlots.length > 0 ? (
                          <div className="flex flex-col gap-2">
                            {catSlots.map((slot) => (
                              <div key={slot.componentId} className="flex items-start gap-2.5">
                                <PartThumbSm
                                  category={slot.category}
                                  imageUrl={slot.imageUrl}
                                  alt={slot.name}
                                />
                                <div className="min-w-0">
                                  <div className="text-[13px] font-medium text-foreground">
                                    {slot.name}
                                    {(slot.quantity ?? 1) > 1 ? ` ×${slot.quantity}` : ''}
                                  </div>
                                  <div className="text-[11.5px] text-muted-foreground">{slot.specSummary}</div>
                                  <div className="mono mt-0.5 text-xs font-medium text-foreground">
                                    {formatVnd(slot.priceVnd * (slot.quantity ?? 1))}
                                    {slotDelta !== 0 && catSlots.length === 1 && (
                                      <span
                                        className={`ml-1.5 text-[11px] ${
                                          slotDelta > 0 ? 'text-[var(--warn)]' : 'text-[var(--ok)]'
                                        }`}
                                      >
                                        ({slotDelta > 0 ? '+' : ''}{formatVnd(slotDelta)})
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        ) : cat === 'GPU' && b.useIgpu ? (
                          <span className="text-xs font-medium text-muted-foreground">
                            Đồ họa tích hợp CPU
                          </span>
                        ) : (
                          '—'
                        )}
                      </TableCell>
                    );
                  })}
                </TableRow>
              );
            })}
            <TableRow>
              <TableCell className="font-medium text-muted-foreground">Thao tác</TableCell>
              {builds.map((b) => (
                <TableCell key={b.id}>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setActiveBuild(b.id);
                        setActivePage('configurator');
                      }}
                    >
                      <Eye size={13} />
                      <span>Xem chi tiết</span>
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      disabled={exportCartMutation.isPending}
                      onClick={() => exportCartMutation.mutate(b.id)}
                    >
                      <ShoppingBag size={13} />
                      <span>Đưa vào giỏ</span>
                    </Button>
                  </div>
                </TableCell>
              ))}
            </TableRow>
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}
