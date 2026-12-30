// Implements: BR-007, FR-002, FR-004
import type {
  ComponentCategory,
  ExpansionComponentCategory,
  PeripheralComponentCategory,
} from '../../catalog/contracts/index.js';
import type { BuildSnapshotDto } from '../../buildHistory/contracts/index.js';
import type {
  AddonRequestSpec,
  BudgetSplitSummary,
  BudgetTradeoffOption,
  ExperienceFilterSpecs,
  SurplusAdvice,
} from '../../optimization/index.js';
import type { ObjectivePolicy } from '../../scoring/index.js';

export type ToolName =
  | 'getBuildSnapshot'
  | 'getBuildEvaluation'
  | 'revalidateBuild'
  | 'checkComponentReplacement'
  | 'findCompatibleReplacements'
  | 'reoptimizeBuild'
  | 'compareBuilds';

export type ToolTier = 'READ' | 'PROPOSE';

export type QuickActionType =
  | 'REVALIDATE_BUILD'
  | 'GET_EVALUATION'
  | 'FIND_REPLACEMENTS'
  | 'REOPTIMIZE_MIN_NOISE'
  | 'REOPTIMIZE_MAX_UPGRADE'
  | 'COMPARE_BUILDS';

export type InterviewQuestionId = 'workload' | 'budget' | 'monitor';

export interface RequirementState {
  budgetVnd?: number;
  workloadId?: string;
  objectivePolicy: ObjectivePolicy;
  needsMonitor?: boolean;
  useIgpu?: boolean;
  includeAddons: ExpansionComponentCategory[];
  addonSpecs?: AddonRequestSpec[];
  includePeripherals: PeripheralComponentCategory[];
  experienceFilters?: ExperienceFilterSpecs;
  pinnedSlots: Partial<Record<ComponentCategory, string>>;
  mentionedPartIds?: string[];
  softPreferences: {
    preferredBrand?: string;
    colorTheme?: 'BLACK' | 'WHITE' | 'SILVER' | 'ANY';
  };
  askedQuestions: InterviewQuestionId[];
  interviewSkipped: boolean;
  interviewCompleted: boolean;
}

export interface InterviewOption {
  id: string;
  label: string;
  description?: string;
  answer: InterviewAnswerInput;
}

export interface InterviewQuestion {
  id: InterviewQuestionId;
  stepNumber: number;
  maxSteps: number;
  prompt: string;
  options: InterviewOption[];
}

export interface InterviewAnswerInput {
  questionId: InterviewQuestionId;
  workloadId?: string;
  budgetVnd?: number;
  needsMonitor?: boolean;
  useIgpu?: boolean;
  objectivePolicy?: ObjectivePolicy;
}

export interface RequirementOverrideInput {
  budgetVnd?: number;
  workloadId?: string;
  objectivePolicy?: ObjectivePolicy;
  needsMonitor?: boolean;
  useIgpu?: boolean;
  includeAddons?: ExpansionComponentCategory[];
  addonSpecs?: AddonRequestSpec[];
  includePeripherals?: PeripheralComponentCategory[];
  experienceFilters?: ExperienceFilterSpecs;
  pinnedSlots?: Partial<Record<ComponentCategory, string>>;
  clearPinnedSlots?: boolean;
}

export interface AuditFindingDto {
  componentId: string;
  componentName: string;
  category: ComponentCategory;
  severity: 'ERROR' | 'WARN' | 'INFO';
  code: string;
  reason: string;
  recommendation: string;
}

export interface AuditFactSheetDto {
  workloadId: string;
  workloadName: string;
  budgetVnd: number;
  mentionedParts: Array<{
    id: string;
    name: string;
    category: ComponentCategory;
    priceVnd: number;
  }>;
  findings: AuditFindingDto[];
  compatibleMentionSlots: Partial<Record<ComponentCategory, string>>;
  keepMentionsEstimatedTotalVnd?: number;
  keepMentionsBudgetGapVnd?: number;
  hasHardConflict: boolean;
}

export interface SalesAdvisoryOptionDto {
  id: 'KEEP_MENTIONS' | 'TECH_RECOMMENDED';
  title: string;
  subtitle: string;
  estimatedTotalVnd?: number;
  budgetGapVnd?: number;
  requirementOverride: RequirementOverrideInput;
}

export interface SalesAdvisoryDto {
  hasFindings: boolean;
  summaryText: string;
  source: 'GEMINI' | 'FACT_RENDERER';
  findings: AuditFindingDto[];
  options: SalesAdvisoryOptionDto[];
}

export interface SuggestedAction {
  id: string;
  label: string;
  userMessage: string;
  requirementOverride: RequirementOverrideInput;
}

export interface ProposedChangeCard {
  type: 'REPLACEMENT' | 'REOPTIMIZE';
  title: string;
  summary: string;
  targetSlot?: ComponentCategory;
  replacementComponentId?: string;
  replacementComponentName?: string;
  priceDeltaVnd: number;
  newTotalPriceVnd: number;
  newPerfScore?: number;
  newOverallScore?: number;
  confirmationToken: string;
}

export interface ActionableChatResponse {
  conversationId: string;
  routeUsed:
    | 'INTENT_ROUTER_ACTION'
    | 'INTENT_ROUTER_FAST_PATH'
    | 'HYBRID_INTERVIEW'
    | 'HYBRID_SOLVE'
    | 'AGENT_ORCHESTRATOR';
  llmCallsCount: number;
  stepsExecuted: number;
  loopAborted: boolean;
  replyText: string;
  proposals: ProposedChangeCard[];
  warnings: string[];
  requirementState?: RequirementState;
  interviewQuestion?: InterviewQuestion | null;
  build?: BuildSnapshotDto;
  budgetSplit?: BudgetSplitSummary | null;
  suggestedActions?: SuggestedAction[];
  tradeoffOptions?: BudgetTradeoffOption[];
  budgetDeficitVnd?: number;
  advisoryNotes?: string[];
  salesAdvisory?: SalesAdvisoryDto | null;
  surplusAdvice?: SurplusAdvice | null;
}

export interface ConversationRecord {
  id: string;
  userId?: string | null;
  activeBuildId?: string | null;
  requirementState: RequirementState;
  messages: Array<{ role: 'user' | 'assistant'; text: string; createdAt: string }>;
}

export interface ConversationStorePort {
  getOrCreate(conversationId: string, userId?: string): Promise<ConversationRecord>;
  save(record: ConversationRecord): Promise<void>;
}

export interface HybridSolveResult {
  build: BuildSnapshotDto;
  budgetSplit: BudgetSplitSummary | null;
  suggestedActions?: SuggestedAction[];
  advisoryNotes?: string[];
  surplusAdvice?: SurplusAdvice | null;
}

export interface HybridSolverPort {
  solveFromRequirement(input: {
    userId?: string;
    state: RequirementState;
  }): Promise<HybridSolveResult>;
}
