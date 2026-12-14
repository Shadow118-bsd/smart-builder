import { describe, expect, it, vi } from 'vitest';
import { SEED_COMPONENTS, SEED_WORKLOADS } from '../prisma/catalog-data.js';
import type { BuildHistoryPort, BuildSnapshotDto } from '../src/modules/buildHistory/contracts/index.js';
import type { CatalogQueryPort, ComponentRecord } from '../src/modules/catalog/contracts/index.js';
import {
  AgentOrchestratorService,
  InMemoryConversationStore,
  IntentRouterService,
  sanitizeCustomerCopy,
  ToolExecutorService,
  type HybridSolverPort,
  type LlmPlannerPort,
} from '../src/modules/aiAssistant/index.js';
import { UnprocessableAppError } from '../src/shared/errors/app-error.js';

const BUILD_ID = '11111111-1111-4111-8111-111111111111';

function makeMockDeps(): { history: BuildHistoryPort; catalog: CatalogQueryPort } {
  const parts: ComponentRecord[] = SEED_COMPONENTS.map((s) => ({
    id: s.externalSku,
    externalSku: s.externalSku,
    name: s.name,
    brand: s.brand,
    category: s.category,
    priceVnd: s.priceVnd,
    stockQuantity: s.stockQuantity,
    imageUrl: s.imageUrl,
    colorTheme: s.colorTheme,
    isActive: true,
    specVerified: s.specVerified,
    specSource: s.specSource,
    priceSyncedAt: null,
    socket: s.socket ?? null,
    tdpWatts: s.tdpWatts ?? null,
    ramType: s.ramType ?? null,
    ramSlots: s.ramSlots ?? null,
    ramSticks: s.ramSticks ?? null,
    ramCapacityGb: s.ramCapacityGb ?? null,
    formFactor: s.formFactor ?? null,
    supportedFormFactors: s.supportedFormFactors ?? [],
    psuWattage: s.psuWattage ?? null,
    psuEfficiency: s.psuEfficiency ?? null,
    pcie8PinCount: s.pcie8PinCount ?? null,
    has12vhpwr: s.has12vhpwr ?? null,
    eps8PinCount: s.eps8PinCount ?? null,
    gpuLengthMm: s.gpuLengthMm ?? null,
    maxGpuLengthMm: s.maxGpuLengthMm ?? null,
    vramGb: s.vramGb ?? null,
    coolerType: s.coolerType ?? null,
    coolerHeightMm: s.coolerHeightMm ?? null,
    maxCoolerHeightMm: s.maxCoolerHeightMm ?? null,
    radiatorSizeMm: s.radiatorSizeMm ?? null,
    supportedRadiatorSizesMm: s.supportedRadiatorSizesMm ?? [],
    supportedSockets: s.supportedSockets ?? [],
    ssdCapacityGb: s.ssdCapacityGb ?? null,
    ssdInterface: s.ssdInterface ?? null,
    benchmarkScore: s.benchmarkScore ?? null,
    benchmarkSource: s.benchmarkSource ?? null,
    benchmarkVersion: s.benchmarkVersion ?? null,
    isEstimated: s.isEstimated ?? false,
    estimationMethod: s.estimationMethod ?? null,
    referenceComponentId: s.referenceComponentId ?? null,
  }));

  const snapshot: BuildSnapshotDto = {
    id: BUILD_ID,
    sessionId: null,
    parentBuildId: null,
    userId: 'user-1',
    workloadId: 'gaming_2k_aaa',
    objectivePolicy: 'BEST_BALANCED',
    ruleVersion: 'R1-R7-v1.5',
    totalPriceVnd: 24_000_000,
    isCompatible: true,
    verificationStatus: 'VERIFIED',
    checkedRules: ['R1', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7'],
    issues: [],
    warnings: [],
    scores: {
      sPerf: 84,
      sValue: 85,
      sFit: 92,
      sOverall: 86,
      sQuiet: 82,
      sUpgrade: 85,
      psuLoadPercent: 58,
      hasEstimatedBenchmark: false,
    },
    slots: [],
    isPublic: true,
    createdAt: new Date().toISOString(),
  };

  const history: BuildHistoryPort = {
    getBuildSnapshot: async () => snapshot,
    revalidateBuild: async () => ({
      buildId: BUILD_ID,
      isStillCompatible: true,
      status: 'VERIFIED',
      oldTotalPriceVnd: 24_000_000,
      currentTotalPriceVnd: 24_000_000,
      totalPriceDeltaVnd: 0,
      hasPriceChanges: false,
      hasOutOfStock: false,
      priceChanges: [],
      issues: [],
      warnings: [],
    }),
    compareBuilds: async () => ({
      builds: [snapshot, snapshot],
      differentCategories: [],
      priceRangeVnd: { min: 24_000_000, max: 24_000_000, delta: 0 },
      scoreComparison: [],
    }),
    findCompatibleReplacements: async () => ({
      currentPart: parts.find((p) => p.id === 'GPU-NV-4060-8G')!,
      candidates: [
        {
          component: parts.find((p) => p.id === 'GPU-NV-4060TI-16G')!,
          priceDeltaVnd: 3_600_000,
          compatibility: {
            isCompatible: true,
            verificationStatus: 'VERIFIED',
            checkedRules: ['R1', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7'],
            issues: [],
            warnings: [],
          },
          newScores: { ...snapshot.scores, sPerf: 92, sOverall: 90 },
        },
      ],
    }),
    reoptimizeBuild: async () => ({
      parentBuildId: BUILD_ID,
      draftBuild: {
        totalPriceVnd: 25_000_000,
        compatibility: {
          isCompatible: true,
          verificationStatus: 'VERIFIED',
          checkedRules: ['R1', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7'],
          issues: [],
          warnings: [],
        },
        scores: { ...snapshot.scores, sQuiet: 95 },
        slots: {
          CPU: parts[0]!,
          MAINBOARD: parts[6]!,
          RAM: parts[12]!,
          GPU: parts[17]!,
          PSU: parts[23]!,
          CASE: parts[28]!,
          COOLER: parts[33]!,
          SSD: parts[37]!,
        },
      },
      comparisonWithParent: { priceDeltaVnd: 1_000_000, overallScoreDelta: 2, perfScoreDelta: 1 },
    }),
  };

  const catalog: CatalogQueryPort = {
    findComponents: async () => parts,
    findComponentById: async (id) => parts.find((p) => p.id === id) ?? null,
    findComponentsByIds: async (ids) => parts.filter((p) => ids.includes(p.id)),
    findWorkloadById: async (id) => SEED_WORKLOADS.find((w) => w.id === id) ?? null,
    listWorkloads: async () => SEED_WORKLOADS,
  };

  return { history, catalog };
}

describe('Suite 3: IntentRouter (0 LLM Fast-Path) & AgentOrchestrator Guardrails', () => {
  it('routes UI Quick Actions & Fast-Path keywords with 0 LLM calls', async () => {
    const { history, catalog } = makeMockDeps();
    const executor = new ToolExecutorService(history, catalog);
    const llmSpy: LlmPlannerPort = {
      planNextStep: vi.fn(),
      synthesizeReply: vi.fn(),
    };
    const orchestrator = new AgentOrchestratorService(executor, llmSpy);
    const router = new IntentRouterService(executor, orchestrator);

    const actionRes = await router.handleMessage({
      conversationId: 'conv-1',
      userId: 'user-1',
      activeBuildId: BUILD_ID,
      message: 'Kiểm tra lại giá',
      actionType: 'REVALIDATE_BUILD',
    });
    expect(actionRes.routeUsed).toBe('INTENT_ROUTER_ACTION');
    expect(actionRes.llmCallsCount).toBe(0);
    expect(llmSpy.planNextStep).not.toHaveBeenCalled();

    const fastRes = await router.handleMessage({
      conversationId: 'conv-1',
      userId: 'user-1',
      activeBuildId: BUILD_ID,
      message: 'Tôi muốn đổi card đồ họa mạnh hơn',
    });
    expect(fastRes.routeUsed).toBe('INTENT_ROUTER_FAST_PATH');
    expect(fastRes.llmCallsCount).toBe(0);
    expect(fastRes.proposals[0]?.confirmationToken).toBeTruthy();
    expect(llmSpy.planNextStep).not.toHaveBeenCalled();
  });

  it('aborts Agent loop on consecutive duplicate tool call (Loop Detection)', async () => {
    const { history, catalog } = makeMockDeps();
    const executor = new ToolExecutorService(history, catalog);
    const llm: LlmPlannerPort = {
      planNextStep: vi.fn().mockResolvedValue({
        type: 'CALL_TOOL',
        toolName: 'getBuildEvaluation',
        args: { buildId: BUILD_ID },
      }),
      synthesizeReply: vi.fn().mockResolvedValue('Đã tổng hợp sau khi ngắt lặp.'),
    };
    const orchestrator = new AgentOrchestratorService(executor, llm);

    const res = await orchestrator.run({
      conversationId: 'conv-2',
      activeBuildId: BUILD_ID,
      message: 'Giải thích sâu về độ êm và nâng cấp',
    });

    expect(res.loopAborted).toBe(true);
    expect(res.stepsExecuted).toBe(1);
    expect(res.warnings.length).toBeGreaterThan(0);
  });

  it('caps execution at MAX_STEPS = 4 even if planner keeps requesting different tools', async () => {
    const { history, catalog } = makeMockDeps();
    const executor = new ToolExecutorService(history, catalog);
    const sequence = ['getBuildSnapshot', 'getBuildEvaluation', 'revalidateBuild', 'reoptimizeBuild', 'getBuildSnapshot'];
    const llm: LlmPlannerPort = {
      planNextStep: vi.fn().mockImplementation(async ({ stepIndex }) => ({
        type: 'CALL_TOOL',
        toolName: sequence[stepIndex]!,
        args: { buildId: BUILD_ID },
      })),
      synthesizeReply: vi.fn().mockResolvedValue('Tổng hợp đủ 4 bước.'),
    };
    const orchestrator = new AgentOrchestratorService(executor, llm);
    const res = await orchestrator.run({
      conversationId: 'conv-3',
      activeBuildId: BUILD_ID,
      message: 'Phân tích toàn diện rồi tối ưu lại',
    });

    expect(res.stepsExecuted).toBe(4);
    expect(res.loopAborted).toBe(true);
  });

  it('enforces timeout guardrail (504 ASSISTANT_TIMEOUT) and rejects unallowed tools', async () => {
    const { history, catalog } = makeMockDeps();
    const executor = new ToolExecutorService(history, catalog);

    await expect(executor.execute('dropAllTables', {}, {})).rejects.toThrowError(/không nằm trong danh mục/i);

    const slowLlm: LlmPlannerPort = {
      planNextStep: async () => {
        await new Promise((r) => setTimeout(r, 40));
        return { type: 'FINISH' };
      },
      synthesizeReply: async () => 'ok',
    };
    const fastTimeoutOrch = new AgentOrchestratorService(executor, slowLlm, 10);
    await expect(
      fastTimeoutOrch.run({ conversationId: 'conv-4', message: 'Chờ lâu quá' }),
    ).rejects.toThrowError(/phản hồi chậm/i);
  });

  // Implements: TC-003, BR-007, BR-010 (Hybrid Adaptive Interview max 3 steps + Skip + Multi-Slot NLP + Trade-offs)
  it('supports Hybrid Adaptive Interview (3 steps + Skip), Multi-Slot NLP & BUDGET_EXCEEDED trade-offs without leaking internal jargon', async () => {
    const { history, catalog } = makeMockDeps();
    const executor = new ToolExecutorService(history, catalog);
    const llmSpy: LlmPlannerPort = {
      planNextStep: vi.fn(),
      synthesizeReply: vi.fn(),
    };
    const orchestrator = new AgentOrchestratorService(executor, llmSpy);
    const conversations = new InMemoryConversationStore();
    const snap = await history.getBuildSnapshot(BUILD_ID);

    const solveSpy = vi.fn(async ({ state }) => {
      if ((state.budgetVnd ?? 0) < 10_000_000) {
        throw new UnprocessableAppError('BUDGET_EXCEEDED', 'Ngân sách thấp hơn cấu hình tối thiểu', {
          deficitVnd: 3_500_000,
          tradeoffOptions: [
            {
              id: 'SWITCH_IGPU',
              title: 'Chuyển dùng đồ họa tích hợp',
              description: 'Bỏ card rời để vừa ngân sách',
              estimatedPriceVnd: 9_500_000,
              deltaFromBudgetVnd: -500_000,
              recommendedAction: { useIgpu: true },
            },
          ],
        });
      }
      return {
        build: {
          ...snap,
          workloadId: state.workloadId ?? snap.workloadId,
          useIgpu: Boolean(state.useIgpu),
        },
        budgetSplit: null,
      };
    });

    const hybridSolver: HybridSolverPort = { solveFromRequirement: solveSpy };
    const router = new IntentRouterService(executor, orchestrator, {
      conversations,
      solver: hybridSolver,
    });

    // 1. Generic greeting -> Adaptive Interview step 1 (workload) with 0 LLM calls
    const q1 = await router.handleMessage({
      conversationId: 'conv-hybrid-1',
      message: 'Tư vấn giúp mình một bộ PC',
    });
    expect(q1.routeUsed).toBe('HYBRID_INTERVIEW');
    expect(q1.interviewQuestion?.id).toBe('workload');
    expect(q1.interviewQuestion?.stepNumber).toBe(1);
    expect(q1.llmCallsCount).toBe(0);

    // 2. Answer step 1 -> step 2 (budget)
    const q2 = await router.handleMessage({
      conversationId: 'conv-hybrid-1',
      message: '',
      interviewAnswer: { questionId: 'workload', workloadId: 'web_dev_docker', useIgpu: false },
    });
    expect(q2.routeUsed).toBe('HYBRID_INTERVIEW');
    expect(q2.interviewQuestion?.id).toBe('budget');
    expect(q2.requirementState?.workloadId).toBe('web_dev_docker');

    // 3. Skip interview -> solves immediately with persisted state
    const skipped = await router.handleMessage({
      conversationId: 'conv-hybrid-1',
      message: '',
      skipInterview: true,
    });
    expect(skipped.routeUsed).toBe('HYBRID_SOLVE');
    expect(skipped.build?.workloadId).toBe('web_dev_docker');
    expect(skipped.requirementState?.interviewSkipped).toBe(true);

    // 4. Multi-Slot NLP extracts workload + budget + monitor in 1 turn -> solves directly
    const multiSlot = await router.handleMessage({
      conversationId: 'conv-hybrid-2',
      message: 'Mình cần bộ máy 22 triệu lập trình Docker không cần màn hình',
    });
    expect(multiSlot.routeUsed).toBe('HYBRID_SOLVE');
    expect(multiSlot.requirementState?.budgetVnd).toBe(22_000_000);
    expect(multiSlot.requirementState?.workloadId).toBe('web_dev_docker');
    expect(multiSlot.requirementState?.needsMonitor).toBe(false);
    expect(multiSlot.build).toBeDefined();

    // 5. BUDGET_EXCEEDED returns Trade-off options cleanly without internal jargon
    const tightBudget = await router.handleMessage({
      conversationId: 'conv-hybrid-3',
      message: 'Build giúp mình máy 8 triệu chơi game 2K không cần màn hình',
    });
    expect(tightBudget.routeUsed).toBe('HYBRID_SOLVE');
    expect(tightBudget.tradeoffOptions?.length).toBe(1);
    expect(tightBudget.budgetDeficitVnd).toBe(3_500_000);
    expect(tightBudget.replyText).not.toMatch(/\b(R1–R10|R1-R10|Grill-Me|NLP|BUDGET_EXCEEDED|ACID)\b/);

    // 6. Copywriting sanitizer strips internal terms (BR-010)
    const clean = sanitizeCustomerCopy('Kiểm tra R1–R10 bằng Grill-Me, Multi-Slot NLP và Two-Phase Solver (ACID)');
    expect(clean).not.toMatch(/\b(R1–R10|Grill-Me|NLP|Two-Phase|Solver|ACID)\b/);
    expect(llmSpy.planNextStep).not.toHaveBeenCalled();
  });
});
