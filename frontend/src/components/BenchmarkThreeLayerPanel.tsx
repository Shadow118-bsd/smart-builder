import { Cpu, Sparkles, Volume2, Zap } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { BudgetAllocationMeter, type BudgetSegment } from './BudgetAllocationMeter';

export interface BenchmarkAppMetric {
  id: string;
  appName: string;
  displayValue: string;
  comfortLabel: string;
  tone: 'ok' | 'warn';
  fillPercent: number;
}

export interface BenchmarkBudgetAllocation {
  totalPriceVnd?: number;
  cpuPct: number;
  gpuPct: number;
  platformPct: number;
  peripheralsPct?: number;
}

export interface BenchmarkThreeLayerData {
  workloadLabel: string;
  isPartial?: boolean;
  filledSlotsCount?: number;
  apps: BenchmarkAppMetric[];
  balance: {
    label: string;
    detail: string;
    tone: 'ok' | 'warn';
  };
  power: {
    estimatedWatts: number;
    psuWatts: number;
    loadPercent: number;
    tone: 'ok' | 'warn';
  };
  noise: {
    noiseDb: number;
    label: string;
  };
  rationale: string;
  budgetAllocation?: BenchmarkBudgetAllocation;
}

interface BenchmarkThreeLayerPanelProps {
  data: BenchmarkThreeLayerData;
  variant?: 'full' | 'compact';
}

export function BenchmarkThreeLayerPanel({
  data,
  variant = 'full',
}: BenchmarkThreeLayerPanelProps) {
  const budgetSegments: BudgetSegment[] = data.budgetAllocation
    ? [
        {
          key: 'cpu',
          label: 'CPU',
          percent: data.budgetAllocation.cpuPct,
          amountVnd: data.budgetAllocation.totalPriceVnd
            ? Math.round((data.budgetAllocation.totalPriceVnd * data.budgetAllocation.cpuPct) / 100)
            : undefined,
        },
        {
          key: 'gpu',
          label: 'Card đồ họa',
          percent: data.budgetAllocation.gpuPct,
          amountVnd: data.budgetAllocation.totalPriceVnd
            ? Math.round((data.budgetAllocation.totalPriceVnd * data.budgetAllocation.gpuPct) / 100)
            : undefined,
        },
        {
          key: 'platform',
          label: 'Nền tảng',
          percent: data.budgetAllocation.platformPct,
          amountVnd: data.budgetAllocation.totalPriceVnd
            ? Math.round(
                (data.budgetAllocation.totalPriceVnd * data.budgetAllocation.platformPct) / 100,
              )
            : undefined,
        },
        {
          key: 'peripherals',
          label: 'Màn hình & Ngoại vi',
          percent: data.budgetAllocation.peripheralsPct ?? 0,
          amountVnd:
            data.budgetAllocation.totalPriceVnd && data.budgetAllocation.peripheralsPct
              ? Math.round(
                  (data.budgetAllocation.totalPriceVnd * data.budgetAllocation.peripheralsPct) /
                    100,
                )
              : undefined,
        },
      ]
    : [];

  if (variant === 'compact') {
    return (
      <div className="flex flex-col gap-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold text-foreground">
              Hiệu năng ước tính
              {data.isPartial && data.filledSlotsCount !== undefined
                ? ` (tạm tính ${data.filledSlotsCount}/8 món)`
                : ''}
            </span>
            <Badge
              variant="secondary"
              className={
                data.balance.tone === 'ok'
                  ? 'bg-[var(--ok-soft)] text-[var(--ok)]'
                  : 'bg-[var(--warn-soft)] text-[var(--warn)]'
              }
            >
              {data.balance.label}
            </Badge>
          </div>

          <span className="mono text-[11px] text-muted-foreground">
            ~{data.power.estimatedWatts}W · ~{data.noise.noiseDb} dB
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {data.apps.slice(0, 3).map((app) => (
            <div key={app.id} className="min-w-0">
              <div className="mb-1.5 flex items-baseline justify-between gap-2 text-[11.5px]">
                <span className="truncate text-muted-foreground">{app.appName}</span>
                <strong className="mono shrink-0 font-semibold text-foreground">
                  {app.displayValue}
                </strong>
              </div>
              <Progress value={Math.max(4, Math.min(100, app.fillPercent))} className="h-[5px]" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3.5">
      {/* Clean Header */}
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="m-0 text-[13.5px] font-semibold text-foreground">
          Hiệu năng thực tế theo ứng dụng
        </h3>
        <span className="text-[11.5px] text-muted-foreground">
          Nhu cầu: <strong className="font-medium text-foreground">{data.workloadLabel}</strong>
        </span>
      </div>

      {/* 3 Real-World App / Game Cards (@shadcn Card + Progress) */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        {data.apps.map((app) => (
          <Card
            key={app.id}
            className="gap-1.5 border-border/60 bg-secondary/75 px-3.5 py-3 shadow-none"
          >
            <div className="truncate text-[11.5px] text-muted-foreground" title={app.appName}>
              {app.appName}
            </div>
            <div className="mono text-[15px] font-bold tracking-tight text-foreground">
              {app.displayValue}
            </div>
            <div
              className={`text-[11px] font-medium ${
                app.tone === 'ok' ? 'text-[var(--ok)]' : 'text-[var(--warn)]'
              }`}
            >
              {app.comfortLabel}
            </div>
            <Progress value={Math.max(5, Math.min(100, app.fillPercent))} className="mt-1 h-1" />
          </Card>
        ))}
      </div>

      {/* System Health & Balance Strip */}
      <div className="grid grid-cols-1 gap-3 border-y border-border/70 py-2.5 sm:grid-cols-3">
        <div className="flex items-start gap-2">
          <Cpu size={14} className="mt-0.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <div className="min-w-0">
            <div className="text-[10.5px] text-muted-foreground">Cân bằng CPU ↔ GPU</div>
            <div className="flex items-center gap-1.5 text-[12px] font-semibold text-foreground">
              <span
                className={`inline-block h-1.5 w-1.5 shrink-0 rounded-full ${
                  data.balance.tone === 'ok' ? 'bg-[var(--ok)]' : 'bg-[var(--warn)]'
                }`}
              />
              <span className="truncate">{data.balance.label}</span>
            </div>
            <div className="text-[11px] text-muted-foreground">{data.balance.detail}</div>
          </div>
        </div>

        <div className="flex items-start gap-2">
          <Zap size={14} className="mt-0.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <div className="min-w-0">
            <div className="text-[10.5px] text-muted-foreground">Điện năng &amp; Nguồn</div>
            <div className="mono flex items-center gap-1.5 text-[12px] font-semibold text-foreground">
              <span
                className={`inline-block h-1.5 w-1.5 shrink-0 rounded-full ${
                  data.power.tone === 'ok' ? 'bg-[var(--ok)]' : 'bg-[var(--warn)]'
                }`}
              />
              <span>
                ~{data.power.estimatedWatts}W / {data.power.psuWatts}W
              </span>
            </div>
            <div className="text-[11px] text-muted-foreground">
              Tải {data.power.loadPercent}% ·{' '}
              {data.power.loadPercent <= 75 ? 'Dư tải an toàn' : 'Mức tải khá cao'}
            </div>
          </div>
        </div>

        <div className="flex items-start gap-2">
          <Volume2 size={14} className="mt-0.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <div className="min-w-0">
            <div className="text-[10.5px] text-muted-foreground">Độ ồn vận hành</div>
            <div className="mono flex items-center gap-1.5 text-[12px] font-semibold text-foreground">
              <span className="inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--ok)]" />
              <span>~{data.noise.noiseDb} dB</span>
            </div>
            <div className="text-[11px] text-muted-foreground">{data.noise.label}</div>
          </div>
        </div>
      </div>

      {/* Concise 2-Line Rationale + Interactive Budget Meter (Lucian #472) */}
      <div className="rounded-xl border-l-2 border-primary bg-secondary/60 px-3.5 py-2.5 text-[12px] leading-relaxed text-[var(--fg-2)]">
        <div className="mb-1 flex items-center gap-1.5 text-[11.5px] font-semibold text-foreground">
          <Sparkles size={12} className="text-[var(--accent-text)]" aria-hidden="true" />
          <span>Vì sao chọn cấu hình này</span>
        </div>
        <p className="m-0">{data.rationale}</p>
      </div>

      {budgetSegments.length > 0 && (
        <BudgetAllocationMeter
          totalPriceVnd={data.budgetAllocation?.totalPriceVnd}
          segments={budgetSegments}
        />
      )}
    </div>
  );
}
