import type {
  ComponentCategory,
  ComponentRecord,
  PeripheralComponentCategory,
  WorkloadRecord,
} from '../../catalog/contracts/index.js';
import type { BuildAddonInput, CompatibilityCheckOutput } from '../../compatibility/index.js';
import type { ObjectivePolicy, ScoreBreakdown, SoftPreferences } from '../../scoring/index.js';

export interface BudgetSplitSummary {
  totalBudgetVnd: number;
  pcBudgetVnd: number;
  peripheralsBudgetVnd: number;
  phase1SelectedMonitorId?: string;
}

export interface BudgetTradeoffOption {
  id: 'SWITCH_IGPU' | 'DETACH_PERIPHERALS' | 'INCREASE_BUDGET';
  title: string;
  description: string;
  estimatedPriceVnd: number;
  deltaFromBudgetVnd: number;
  recommendedAction: {
    useIgpu?: boolean;
    includePeripherals?: PeripheralComponentCategory[];
    updatedBudgetVnd?: number;
  };
}

export interface CandidateBuild {
  slots: {
    cpu: ComponentRecord;
    mainboard: ComponentRecord;
    ram: ComponentRecord;
    gpu: ComponentRecord | null;
    psu: ComponentRecord;
    casePart: ComponentRecord;
    cooler: ComponentRecord;
    ssd: ComponentRecord;
  };
  useIgpu: boolean;
  addons: BuildAddonInput[];
  peripherals: ComponentRecord[];
  pcTotalPriceVnd: number;
  peripheralsTotalPriceVnd: number;
  totalPriceVnd: number;
  budgetSplit?: BudgetSplitSummary;
  compatibility: CompatibilityCheckOutput;
  scores: ScoreBreakdown;
}

export interface SolveRequest {
  components: ComponentRecord[];
  workload: WorkloadRecord;
  budgetVnd: number;
  objectivePolicy: ObjectivePolicy;
  softPreferences?: SoftPreferences;
  pinnedSlots?: Partial<Record<ComponentCategory, string>>;
  pinnedAddons?: Array<{ componentId: string; quantity: number }>;
  pinnedPeripheralIds?: string[];
  useIgpu?: boolean;
  includePeripherals?: PeripheralComponentCategory[];
  inStockOnly?: boolean;
  topK?: number;
}
