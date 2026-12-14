import type {
  ComponentCategory,
  ComponentRecord,
  CoreComponentCategory,
  PeripheralComponentCategory,
  SlotGroup,
} from '../../catalog/contracts/index.js';
import type { BuildAddonInput, CompatibilityCheckOutput } from '../../compatibility/index.js';
import type { ObjectivePolicy, ScoreBreakdown } from '../../scoring/index.js';

export interface BuildSlotSnapshot {
  category: ComponentCategory;
  tier?: SlotGroup;
  quantity?: number;
  componentId: string;
  name: string;
  brand: string;
  priceVnd: number;
  imageUrl: string;
  specSummary: string;
}

export interface BuildSnapshotDto {
  id: string;
  sessionId: string | null;
  parentBuildId: string | null;
  userId: string | null;
  workloadId: string;
  objectivePolicy: ObjectivePolicy;
  ruleVersion: string;
  useIgpu?: boolean;
  totalPriceVnd: number;
  pcTotalPriceVnd?: number;
  peripheralsTotalPriceVnd?: number;
  isCompatible: boolean;
  verificationStatus: 'VERIFIED' | 'PARTIAL';
  checkedRules: string[];
  issues: CompatibilityCheckOutput['issues'];
  warnings: CompatibilityCheckOutput['warnings'];
  scores: ScoreBreakdown;
  slots: BuildSlotSnapshot[];
  isPublic: boolean;
  createdAt: string;
}

export interface SavedBuildDto {
  id: string;
  userId: string;
  buildId: string;
  customName: string;
  notes: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
  build?: BuildSnapshotDto;
}

export interface PriceChangeItem {
  category: ComponentCategory;
  tier?: SlotGroup;
  quantity?: number;
  componentId: string;
  name: string;
  oldPriceVnd: number;
  newPriceVnd: number;
  deltaVnd: number;
  stockQuantity: number;
  isAvailable: boolean;
}

export interface RevalidateResult {
  buildId: string;
  isStillCompatible: boolean;
  status: 'VERIFIED' | 'PARTIAL';
  oldTotalPriceVnd: number;
  currentTotalPriceVnd: number;
  totalPriceDeltaVnd: number;
  hasPriceChanges: boolean;
  changedItemsCount?: number;
  hasOutOfStock: boolean;
  priceChanges: PriceChangeItem[];
  issues: CompatibilityCheckOutput['issues'];
  warnings: CompatibilityCheckOutput['warnings'];
}

export interface CompareBuildsResult {
  builds: BuildSnapshotDto[];
  differentCategories: ComponentCategory[];
  presentCategories?: ComponentCategory[];
  priceRangeVnd: { min: number; max: number; delta: number };
  scoreComparison: Array<{
    buildId: string;
    totalPriceVnd: number;
    pcTotalPriceVnd?: number;
    peripheralsTotalPriceVnd?: number;
    useIgpu?: boolean;
    scores: ScoreBreakdown;
  }>;
}

export interface BuildHistoryPort {
  getBuildSnapshot(buildId: string): Promise<BuildSnapshotDto>;
  revalidateBuild(buildId: string): Promise<RevalidateResult>;
  compareBuilds(buildIds: string[]): Promise<CompareBuildsResult>;
  deleteSavedBuild?(userId: string, savedBuildId: string): Promise<{ deleted: true; id: string }>;
  findCompatibleReplacements(
    buildId: string,
    targetCategory: ComponentCategory,
    maxBudgetDiffVnd?: number,
  ): Promise<{
    currentPart: ComponentRecord;
    candidates: Array<{
      component: ComponentRecord;
      priceDeltaVnd: number;
      compatibility: CompatibilityCheckOutput;
      newScores: ScoreBreakdown;
    }>;
  }>;
  reoptimizeBuild(
    buildId: string,
    input: {
      pinnedSlots?: Partial<Record<ComponentCategory, string>>;
      updatedBudgetVnd?: number;
      objectivePolicy?: ObjectivePolicy;
      useIgpu?: boolean;
      includePeripherals?: PeripheralComponentCategory[];
    },
  ): Promise<{
    parentBuildId: string;
    draftBuild: {
      useIgpu?: boolean;
      totalPriceVnd: number;
      pcTotalPriceVnd?: number;
      peripheralsTotalPriceVnd?: number;
      compatibility: CompatibilityCheckOutput;
      scores: ScoreBreakdown;
      slots: Partial<Record<CoreComponentCategory, ComponentRecord>>;
      addons?: BuildAddonInput[];
      peripherals?: ComponentRecord[];
    };
    comparisonWithParent: {
      priceDeltaVnd: number;
      overallScoreDelta: number;
      perfScoreDelta: number;
    };
  }>;
}
