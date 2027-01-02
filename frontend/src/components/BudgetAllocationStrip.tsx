import type { ReactNode } from 'react';

export interface BudgetAllocationData {
  gpuPct: number;
  platformPct: number;
  cpuPct: number;
  peripheralsPct: number;
}

export const ALLOCATION_META = [
  { key: 'gpu', label: 'GPU', longLabel: 'Card đồ họa (GPU)', color: 'var(--alloc-gpu)' },
  {
    key: 'platform',
    label: 'Nền tảng',
    longLabel: 'Nền tảng (Main / RAM / SSD / PSU / Case / Tản)',
    color: 'var(--alloc-platform)',
  },
  { key: 'cpu', label: 'CPU', longLabel: 'Vi xử lý (CPU)', color: 'var(--alloc-cpu)' },
  {
    key: 'peripherals',
    label: 'Ngoại vi',
    longLabel: 'Màn hình & Ngoại vi',
    color: 'var(--alloc-peripherals)',
  },
] as const;

interface BudgetAllocationStripProps {
  allocation: BudgetAllocationData;
  action?: ReactNode;
  className?: string;
}

export function BudgetAllocationStrip({
  allocation,
  action,
  className = '',
}: BudgetAllocationStripProps) {
  const segments = [
    { ...ALLOCATION_META[0], pct: allocation.gpuPct },
    { ...ALLOCATION_META[1], pct: allocation.platformPct },
    { ...ALLOCATION_META[2], pct: allocation.cpuPct },
    ...(allocation.peripheralsPct > 0
      ? [{ ...ALLOCATION_META[3], pct: allocation.peripheralsPct }]
      : []),
  ];

  const visibleBars = segments.filter((s) => s.pct > 0);

  return (
    <div className={className}>
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-[12px]">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <span className="font-medium text-muted-foreground">Phân bổ ngân sách</span>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {segments.map((seg) => (
              <span
                key={seg.key}
                className="inline-flex items-center gap-1.5 whitespace-nowrap text-foreground"
              >
                <span
                  aria-hidden="true"
                  className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: seg.color }}
                />
                <span className="mono font-medium">
                  {seg.label} {seg.pct}%
                </span>
              </span>
            ))}
          </div>
        </div>
        {action}
      </div>

      <div
        className="flex h-2.5 w-full gap-0.5 overflow-hidden rounded-full bg-[var(--bar-track)]"
        role="img"
        aria-label={`Phân bổ ngân sách: ${segments.map((s) => `${s.label} ${s.pct}%`).join(', ')}`}
      >
        {visibleBars.map((seg) => (
          <div
            key={seg.key}
            title={`${seg.label}: ${seg.pct}%`}
            className="h-full transition-[width] duration-300 first:rounded-l-full last:rounded-r-full"
            style={{ width: `${seg.pct}%`, backgroundColor: seg.color }}
          />
        ))}
      </div>
    </div>
  );
}
