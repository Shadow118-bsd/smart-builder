export type CoreComponentCategory =
  | 'CPU'
  | 'MAINBOARD'
  | 'RAM'
  | 'GPU'
  | 'PSU'
  | 'CASE'
  | 'COOLER'
  | 'SSD';

export type ExpansionComponentCategory = 'HDD' | 'CASE_FAN' | 'EXPANSION_CARD';

export type PeripheralComponentCategory = 'MONITOR' | 'KEYBOARD' | 'MOUSE' | 'AUDIO';

export type ComponentCategory =
  | CoreComponentCategory
  | ExpansionComponentCategory
  | PeripheralComponentCategory;

export type SlotGroup = 'CORE' | 'EXPANSION' | 'PERIPHERAL';

export type ObjectivePolicy =
  | 'BEST_BALANCED'
  | 'BEST_PERFORMANCE'
  | 'BEST_VALUE'
  | 'MIN_NOISE'
  | 'MAX_UPGRADEABILITY';

export interface HardwareBenchmarkProfile {
  singleCoreIndex?: number;
  multiCoreIndex?: number;
  igpuIndex?: number;
  gaming1080pIndex?: number;
  gaming1440pIndex?: number;
  creatorComputeIndex?: number;
  hasCuda?: boolean;
  hasHardwareAv1?: boolean;
  confidence: 'MEASURED' | 'ESTIMATED';
  sourceSummary: string;
}

export interface ComponentItem {
  id: string;
  externalSku: string | null;
  name: string;
  brand: string;
  category: ComponentCategory;
  slotGroup?: SlotGroup;
  priceVnd: number;
  stockQuantity: number;
  imageUrl: string;
  colorTheme: string;
  isActive?: boolean;
  specVerified: boolean;
  specSource: string | null;
  socket: string | null;
  tdpWatts: number | null;
  ramType: string | null;
  ramSlots?: number | null;
  ramSticks?: number | null;
  ramCapacityGb: number | null;
  ramSpeedMhz?: number | null;
  casLatency?: number | null;
  isEcc?: boolean | null;
  formFactor: string | null;
  supportedFormFactors?: string[];
  psuWattage: number | null;
  psuEfficiency?: string | null;
  pcie8PinCount?: number | null;
  has12vhpwr?: boolean | null;
  eps8PinCount?: number | null;
  gpuLengthMm: number | null;
  maxGpuLengthMm?: number | null;
  vramGb: number | null;
  coolerType?: string | null;
  coolerHeightMm: number | null;
  maxCoolerHeightMm?: number | null;
  radiatorSizeMm?: number | null;
  supportedRadiatorSizesMm?: number[];
  supportedSockets?: string[];
  ssdCapacityGb: number | null;
  ssdInterface?: string | null;
  hasIntegratedGpu?: boolean | null;
  igpuBenchmarkScore?: number | null;
  driveBays35?: number | null;
  maxFans120mm?: number | null;
  availablePcieSlots?: number | null;
  hasIntegratedWifi?: boolean | null;
  hddCapacityGb?: number | null;
  fanSizeMm?: number | null;
  expansionType?: string | null;
  screenSizeInch?: number | null;
  resolution?: string | null;
  refreshRateHz?: number | null;
  panelType?: string | null;
  srgbCoverage?: number | null;
  benchmarkScore?: number | null;
  benchmarkSource?: string | null;
  benchmarkProfile?: HardwareBenchmarkProfile | null;
  estimationMethod?: string | null;
  isEstimated: boolean;
}

export interface WorkloadItem {
  id: string;
  name: string;
  description: string;
  alphaCpu?: number;
  betaPerf?: number;
  betaFit?: number;
  betaValue?: number;
  minRamGb: number;
  minVramGb: number;
  minSsdGb: number;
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

export interface GroundedBuildReview {
  source: 'GEMINI' | 'RULE_ENGINE';
  cached: boolean;
  summary: string;
  strengths: string[];
  limitations: string[];
  compatibilityNotes: string[];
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

export interface BuildSnapshot {
  id: string;
  sessionId: string | null;
  parentBuildId: string | null;
  workloadId: string;
  objectivePolicy: ObjectivePolicy;
  useIgpu?: boolean;
  totalPriceVnd: number;
  pcTotalPriceVnd?: number;
  peripheralsTotalPriceVnd?: number;
  isCompatible: boolean;
  verificationStatus: 'VERIFIED' | 'PARTIAL';
  checkedRules: string[];
  issues: Array<{ ruleId: string; message: string }>;
  warnings: Array<{ code: string; message: string }>;
  scores: ScoreBreakdown;
  slots: BuildSlotSnapshot[];
  createdAt: string;
}

export interface RevalidatePriceChangeItem {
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

export interface RevalidateBuildResponse {
  buildId: string;
  isStillCompatible: boolean;
  status: 'VERIFIED' | 'PARTIAL';
  oldTotalPriceVnd: number;
  currentTotalPriceVnd: number;
  totalPriceDeltaVnd: number;
  hasPriceChanges: boolean;
  changedItemsCount?: number;
  hasOutOfStock: boolean;
  priceChanges: RevalidatePriceChangeItem[];
  issues: Array<{ ruleId: string; message: string }>;
  warnings: Array<{ code: string; message: string }>;
}

export interface SavedBuildItem {
  id: string;
  buildId: string;
  customName: string;
  notes: string | null;
  version: number;
  updatedAt: string;
  build: BuildSnapshot;
}

export interface CartItemView {
  id: string;
  componentId: string;
  quantity: number;
  bundleBuildId: string | null;
  currentPriceVnd: number;
  lineTotalVnd: number;
  component: {
    id: string;
    name: string;
    brand: string;
    category: ComponentCategory;
    imageUrl: string;
    stockQuantity: number;
  } | null;
}

export interface CartView {
  cartId: string;
  items: CartItemView[];
  totalAmountVnd: number;
}

export interface OrderStatusHistoryItem {
  id: string;
  orderId: string;
  fromStatus: OrderView['orderStatus'] | null;
  toStatus: OrderView['orderStatus'];
  actorId?: string | null;
  actorRole?: string | null;
  note?: string | null;
  createdAt: string;
}

export interface SepayBankInfo {
  bankCode: string;
  accountNumber: string | null;
  accountName: string | null;
  configured: boolean;
}

export interface RmaRequestItem {
  id: string;
  orderId: string;
  userId: string;
  type: 'RETURN_REFUND' | 'WARRANTY';
  reason: string;
  description: string;
  status: 'REQUESTED' | 'APPROVED' | 'REJECTED' | 'COMPLETED';
  adminNote?: string | null;
  createdAt: string;
  updatedAt: string;
  order?: {
    id: string;
    orderCode: string;
    totalAmountVnd: number;
    shippingAddress: string;
    phone: string;
    paymentMethod: 'COD' | 'BANK_TRANSFER_SEPAY';
  };
}

export interface OrderView {
  id: string;
  orderCode: string;
  shippingAddress: string;
  phone: string;
  note?: string | null;
  carrier?: string | null;
  trackingCode?: string | null;
  eta?: string | null;
  paymentMethod: 'COD' | 'BANK_TRANSFER_SEPAY';
  paymentStatus: 'UNPAID' | 'PAID';
  orderStatus:
    | 'PENDING_CONFIRMATION'
    | 'CONFIRMED'
    | 'ASSEMBLING'
    | 'SHIPPING'
    | 'DELIVERED'
    | 'CANCELLED';
  subtotalVnd?: number | null;
  discountVnd?: number;
  shippingFeeVnd?: number;
  voucherCode?: string | null;
  totalAmountVnd: number;
  refundStatus?: 'NONE' | 'REFUND_PENDING' | 'REFUNDED';
  refundedAt?: string | null;
  refundNote?: string | null;
  vietQrUrl: string | null;
  sepayBankInfo?: SepayBankInfo;
  createdAt: string;
  items: Array<{
    id: string;
    componentId: string;
    componentNameSnapshot: string;
    categorySnapshot: string;
    imageUrlSnapshot: string;
    quantity: number;
    unitPriceVnd: number;
  }>;
  statusHistories?: OrderStatusHistoryItem[];
  returnRequests?: RmaRequestItem[];
}

export interface UserAddressItem {
  id: string;
  userId: string;
  label: string;
  recipientName: string;
  phone: string;
  address: string;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface VoucherItem {
  id: string;
  code: string;
  description: string;
  discountType: 'PERCENT' | 'FIXED_AMOUNT';
  discountValue: number;
  minOrderVnd: number;
  maxDiscountVnd: number | null;
  usageLimit: number;
  usedCount: number;
  perUserLimit: number;
  startsAt: string;
  expiresAt: string | null;
  isActive: boolean;
}

export interface VoucherValidationResult {
  voucherId: string;
  code: string;
  description: string;
  discountType: 'PERCENT' | 'FIXED_AMOUNT';
  discountValue: number;
  discountVnd: number;
}

export interface ShippingQuoteView {
  feeVnd: number;
  isFree: boolean;
  reason: string;
}

export interface ProductReviewItem {
  id: string;
  componentId: string;
  userId: string;
  orderId: string;
  authorName: string;
  rating: number;
  comment: string;
  isHidden: boolean;
  createdAt: string;
}

export interface ComponentReviewSummaryItem {
  componentId: string;
  averageRating: number;
  reviewCount: number;
}

export interface WishlistEntryView {
  id: string;
  componentId: string;
  createdAt: string;
  component: ComponentItem;
}

export interface NotificationItem {
  id: string;
  userId: string;
  type: string;
  title: string;
  message: string;
  linkPage: string | null;
  linkId: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface AdminUserItem {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  defaultAddress: string | null;
  role: 'USER' | 'ADMIN';
  isLocked: boolean;
  createdAt: string;
  orderCount: number;
  totalSpentVnd: number;
  lastOrderAt: string | null;
}

export interface PaymentTransactionAdminView {
  id: string;
  sepayTransactionId: string;
  orderId: string;
  orderCode: string;
  orderTotalVnd: number;
  amountVnd: number;
  differenceVnd: number;
  referenceCode: string | null;
  rawContent: string;
  provider: string;
  orderStatus: OrderView['orderStatus'];
  paymentStatus: 'UNPAID' | 'PAID';
  refundStatus: 'NONE' | 'REFUND_PENDING' | 'REFUNDED';
  refundedAt: string | null;
  refundNote: string | null;
  createdAt: string;
}

export interface AuditLogItem {
  id: string;
  actorId: string;
  actorRole: string;
  action: string;
  resource: string;
  result: string;
  contextJson: Record<string, unknown>;
  createdAt: string;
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

export interface RequirementStateView {
  budgetVnd?: number;
  workloadId?: string;
  objectivePolicy: ObjectivePolicy;
  needsMonitor?: boolean;
  useIgpu?: boolean;
  includeAddons?: ExpansionComponentCategory[];
  includePeripherals: PeripheralComponentCategory[];
  askedQuestions: Array<'workload' | 'budget' | 'monitor'>;
  interviewSkipped: boolean;
  interviewCompleted: boolean;
}

export interface SuggestedActionView {
  id: string;
  label: string;
  userMessage: string;
  requirementOverride: RequirementOverrideView;
}

export interface RequirementOverrideView {
  budgetVnd?: number;
  workloadId?: string;
  objectivePolicy?: ObjectivePolicy;
  needsMonitor?: boolean;
  useIgpu?: boolean;
  includeAddons?: ExpansionComponentCategory[];
  includePeripherals?: PeripheralComponentCategory[];
  pinnedSlots?: Partial<Record<ComponentCategory, string>>;
  clearPinnedSlots?: boolean;
}

export interface AuditFindingView {
  componentId: string;
  componentName: string;
  category: ComponentCategory;
  severity: 'ERROR' | 'WARN' | 'INFO';
  code: string;
  reason: string;
  recommendation: string;
}

export interface SalesAdvisoryOptionView {
  id: 'KEEP_MENTIONS' | 'TECH_RECOMMENDED';
  title: string;
  subtitle: string;
  estimatedTotalVnd?: number;
  budgetGapVnd?: number;
  requirementOverride: RequirementOverrideView;
}

export interface SalesAdvisoryView {
  hasFindings: boolean;
  summaryText: string;
  source: 'GEMINI' | 'FACT_RENDERER';
  findings: AuditFindingView[];
  options: SalesAdvisoryOptionView[];
}

export interface SurplusAdviceView {
  surplusVnd: number;
  surplusRatioPct: number;
  message: string;
  recommendedUpgrades: Array<{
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
  }>;
}

export interface InterviewQuestionView {
  id: 'workload' | 'budget' | 'monitor';
  stepNumber: number;
  maxSteps: number;
  prompt: string;
  options: Array<{
    id: string;
    label: string;
    description?: string;
    answer: {
      questionId: 'workload' | 'budget' | 'monitor';
      workloadId?: string;
      budgetVnd?: number;
      needsMonitor?: boolean;
      useIgpu?: boolean;
      objectivePolicy?: ObjectivePolicy;
    };
  }>;
}

export interface BudgetTradeoffOptionView {
  id: 'SWITCH_IGPU' | 'DETACH_PERIPHERALS' | 'INCREASE_BUDGET';
  title: string;
  description: string;
  estimatedPriceVnd: number;
  deltaFromBudgetVnd: number;
  recommendedAction: {
    useIgpu?: boolean;
    includeAddons?: ExpansionComponentCategory[];
    includePeripherals?: PeripheralComponentCategory[];
    updatedBudgetVnd?: number;
  };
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
  requirementState?: RequirementStateView;
  interviewQuestion?: InterviewQuestionView | null;
  build?: BuildSnapshot;
  suggestedActions?: SuggestedActionView[];
  tradeoffOptions?: BudgetTradeoffOptionView[];
  budgetDeficitVnd?: number;
  advisoryNotes?: string[];
  salesAdvisory?: SalesAdvisoryView | null;
  surplusAdvice?: SurplusAdviceView | null;
}
