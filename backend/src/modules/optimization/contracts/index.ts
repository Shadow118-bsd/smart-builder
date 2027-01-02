import type {
  ComponentCategory,
  ComponentRecord,
  ExpansionComponentCategory,
  PeripheralComponentCategory,
  WorkloadRecord,
} from '../../catalog/contracts/index.js';
import type { BuildAddonInput, CompatibilityCheckOutput } from '../../compatibility/index.js';
import type { ObjectivePolicy, ScoreBreakdown, SoftPreferences } from '../../scoring/index.js';

export interface AddonRequestSpec {
  category: ExpansionComponentCategory;
  minCapacityGb?: number;
  quantity?: number;
  keyword?: string;
}

export interface ExperienceFilterSpecs {
  minMonitorResolution?: 'FHD' | '2K' | '4K';
  minMonitorRefreshHz?: number;
  minMonitorSrgb?: number;
  preferIps?: boolean;
  preferOled?: boolean;
  preferErgonomicMouse?: boolean;
  preferQuiet?: boolean;
}

export interface SurplusUpgradeSuggestion {
  id: string;
  label: string;
  estimatedDeltaVnd: number;
  benefitTag?: string;
  action: {
    includePeripherals?: PeripheralComponentCategory[];
    includeAddons?: ExpansionComponentCategory[];
    pinnedSlots?: Partial<Record<ComponentCategory, string>>;
    clearPinnedSlots?: boolean;
    upgradeHint?: string;
  };
}

export interface SurplusAdvice {
  surplusVnd: number;
  surplusRatioPct: number;
  message: string;
  recommendedUpgrades: SurplusUpgradeSuggestion[];
}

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
    includeAddons?: ExpansionComponentCategory[];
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
  advisoryNotes?: string[];
  surplusAdvice?: SurplusAdvice | null;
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
  includeAddons?: ExpansionComponentCategory[];
  addonSpecs?: AddonRequestSpec[];
  includePeripherals?: PeripheralComponentCategory[];
  experienceFilters?: ExperienceFilterSpecs;
  inStockOnly?: boolean;
  topK?: number;
}
