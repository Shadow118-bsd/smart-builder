import type { ComponentRecord, WorkloadRecord } from '../../catalog/contracts/index.js';

export type ObjectivePolicy =
  | 'BEST_BALANCED'
  | 'BEST_PERFORMANCE'
  | 'BEST_VALUE'
  | 'MIN_NOISE'
  | 'MAX_UPGRADEABILITY';

export interface SoftPreferences {
  preferredBrand?: string;
  colorTheme?: 'BLACK' | 'WHITE' | 'SILVER' | 'ANY';
}

export interface ScoringAddonInput {
  component: ComponentRecord;
  quantity: number;
}

export interface WorkloadMetrics {
  fps1080p: number;
  fps2k: number;
  render4kScore: number;
  estimatedWatts: number;
  noiseDb: number;
  bottleneckPct: number;
  bottleneckSide: 'CPU' | 'GPU' | 'BALANCED';
}

export interface BudgetAllocationBreakdown {
  cpuPct: number;
  gpuPct: number;
  platformPct: number;
  peripheralsPct: number;
}

export interface ScoreBreakdown {
  sPerf: number;
  sValue: number;
  sFit: number;
  sOverall: number;
  sQuiet: number;
  sUpgrade: number;
  sBalance?: number;
  psuLoadPercent: number | null;
  hasEstimatedBenchmark: boolean;
  benchmarkStatus?: 'FULL' | 'PARTIAL_LIVE';
  pcTotalPriceVnd?: number;
  peripheralsTotalPriceVnd?: number;
  metrics?: WorkloadMetrics;
  rationale?: string;
  pros?: string[];
  tradeoffs?: string[];
  budgetAllocation?: BudgetAllocationBreakdown;
}

export interface ScoringInput {
  cpu: ComponentRecord;
  mainboard: ComponentRecord;
  ram: ComponentRecord;
  gpu?: ComponentRecord | null;
  psu: ComponentRecord;
  casePart: ComponentRecord;
  cooler: ComponentRecord;
  ssd: ComponentRecord;
  useIgpu?: boolean;
  addons?: ScoringAddonInput[];
  peripherals?: ComponentRecord[];
  workload: WorkloadRecord;
  softPreferences?: SoftPreferences;
  targetBudgetVnd?: number;
}

export interface PartialScoringInput {
  cpu?: ComponentRecord | null;
  mainboard?: ComponentRecord | null;
  ram?: ComponentRecord | null;
  gpu?: ComponentRecord | null;
  psu?: ComponentRecord | null;
  casePart?: ComponentRecord | null;
  cooler?: ComponentRecord | null;
  ssd?: ComponentRecord | null;
  useIgpu?: boolean;
  addons?: ScoringAddonInput[];
  peripherals?: ComponentRecord[];
  workload: WorkloadRecord;
  softPreferences?: SoftPreferences;
  targetBudgetVnd?: number;
}
