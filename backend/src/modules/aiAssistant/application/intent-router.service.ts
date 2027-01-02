// Implements: BR-007, BR-010, FR-002, FR-004
import { AppError } from '../../../shared/errors/app-error.js';
import type {
  ComponentCategory,
  ComponentRecord,
  WorkloadRecord,
} from '../../catalog/contracts/index.js';
import type { BudgetTradeoffOption } from '../../optimization/index.js';
import type { ParsedIntentResult } from '../infrastructure/llm.adapter.js';
import type {
  ActionableChatResponse,
  AuditFactSheetDto,
  ConversationStorePort,
  HybridSolverPort,
  InterviewAnswerInput,
  QuickActionType,
  RequirementOverrideInput,
  RequirementState,
  SalesAdvisoryDto,
  SalesAdvisoryOptionDto,
} from '../contracts/index.js';
import {
  applyInterviewAnswer,
  applyRequirementOverride,
  createDefaultRequirementState,
  DEFAULT_BUDGET_VND,
  DEFAULT_WORKLOAD_ID,
  extractMultiSlotRequirements,
  getNextInterviewQuestion,
  resolveMentionedParts,
  sanitizeCustomerCopy,
  WORKLOAD_DISPLAY_LABELS,
} from '../domain/requirement-state.js';
import { AdvisoryAuditService } from '../domain/advisory-audit.service.js';
import {
  AgentOrchestratorService,
  extractProposalsFromToolOutputs,
} from './agent-orchestrator.service.js';
import type { ToolExecutorService } from './tool-executor.service.js';

export interface IntentRouterHybridDeps {
  conversations: ConversationStorePort;
  solver: HybridSolverPort;
  listWorkloads?: () => Promise<WorkloadRecord[]>;
  listComponents?: () => Promise<ComponentRecord[]>;
  advisoryAudit?: AdvisoryAuditService;
  generateSalesAdvisory?: (input: {
    userMessage: string;
    factSheet: AuditFactSheetDto;
  }) => Promise<{ summaryText: string; source: 'GEMINI' | 'FACT_RENDERER' }>;
  parseIntentFallback?: (input: {
    userMessage: string;
    workloads: Array<{ id: string; name: string; description: string }>;
    currentState?: {
      workloadId?: string;
      budgetVnd?: number;
      needsMonitor?: boolean;
      objectivePolicy?: string;
    };
  }) => Promise<ParsedIntentResult | null>;
}

export interface HandleChatInput {
  conversationId: string;
  userId?: string;
  activeBuildId?: string;
  message: string;
  actionType?: QuickActionType;
  actionParams?: {
    targetSlot?: ComponentCategory;
    compareBuildIds?: string[];
    maxBudgetDiffVnd?: number;
  };
  interviewAnswer?: InterviewAnswerInput;
  skipInterview?: boolean;
  resetConversation?: boolean;
  restoreBuildId?: string;
  requirementOverride?: RequirementOverrideInput;
}

export class IntentRouterService {
  constructor(
    private readonly executor: ToolExecutorService,
    private readonly orchestrator: AgentOrchestratorService,
    private readonly hybrid?: IntentRouterHybridDeps,
  ) {}

  async handleMessage(input: HandleChatInput): Promise<ActionableChatResponse> {
    // Nhánh 1: Structured UI Action -> 0 Gemini calls
    if (input.actionType && input.activeBuildId) {
      return this.executeQuickAction(input.actionType, input);
    }

    const normalized = input.message.trim().toLowerCase();

    // Nhánh 2: Deterministic Keyword Fast-Path on existing build (when not a hybrid interview/override command)
    if (
      input.activeBuildId &&
      !input.interviewAnswer &&
      !input.skipInterview &&
      !input.resetConversation &&
      !input.requirementOverride
    ) {
      if (normalized.includes('kiểm tra lại giá') || normalized.includes('cập nhật giá')) {
        return this.runFastPath('revalidateBuild', { buildId: input.activeBuildId }, input);
      }
      if (normalized.includes('đánh giá cấu hình') || normalized.includes('chấm điểm')) {
        return this.runFastPath('getBuildEvaluation', { buildId: input.activeBuildId }, input);
      }
      if (
        (normalized.includes('thay') || normalized.includes('đổi')) &&
        (normalized.includes('gpu') || normalized.includes('card')) &&
        !normalized.includes('không card') &&
        !normalized.includes('bỏ card')
      ) {
        return this.runFastPath(
          'findCompatibleReplacements',
          { buildId: input.activeBuildId, targetSlot: 'GPU' },
          input,
        );
      }
      // Keep fast-path reoptimize for noise/upgrade when hybrid solver isn't explicitly triggered by multi-slot changes
      if (!this.hybrid) {
        if (normalized.includes('giảm ồn') || normalized.includes('êm ái')) {
          return this.runFastPath(
            'reoptimizeBuild',
            { buildId: input.activeBuildId, objectivePolicy: 'MIN_NOISE' },
            input,
          );
        }
        if (normalized.includes('nâng cấp')) {
          return this.runFastPath(
            'reoptimizeBuild',
            { buildId: input.activeBuildId, objectivePolicy: 'MAX_UPGRADEABILITY' },
            input,
          );
        }
      }
    }

    // Nhánh 2.5: Hybrid Chat (Adaptive Interview max 3 questions + Skip + Multi-Slot NLP + Fresh 3-Tier Solve)
    if (this.hybrid) {
      const hybridResult = await this.tryHandleHybridRequirement(input, this.hybrid);
      if (hybridResult) {
        return hybridResult;
      }
    }

    // Nhánh 3: Natural Language Agent Orchestrator -> Gemini Planner + Synthesizer
    return this.orchestrator.run({
      conversationId: input.conversationId,
      userId: input.userId,
      activeBuildId: input.activeBuildId,
      message: input.message,
    });
  }

  private async tryHandleHybridRequirement(
    input: HandleChatInput,
    hybrid: IntentRouterHybridDeps,
  ): Promise<ActionableChatResponse | null> {
    const conv = await hybrid.conversations.getOrCreate(input.conversationId, input.userId);
    if (input.activeBuildId && !conv.activeBuildId) {
      conv.activeBuildId = input.activeBuildId;
    }

    if (input.resetConversation) {
      conv.requirementState = createDefaultRequirementState();
      conv.activeBuildId = null;
      conv.messages = [];
      const dynamicWorkloads = hybrid.listWorkloads ? await hybrid.listWorkloads() : undefined;
      const firstQuestion = getNextInterviewQuestion(conv.requirementState, dynamicWorkloads);
      const replyText =
        'Đã làm mới cuộc trò chuyện. Bạn muốn chọn bộ máy cho nhu cầu chính nào và tầm ngân sách bao nhiêu?';
      conv.messages.push({ role: 'assistant', text: replyText, createdAt: new Date().toISOString() });
      await hybrid.conversations.save(conv);
      return {
        conversationId: input.conversationId,
        routeUsed: 'HYBRID_INTERVIEW',
        llmCallsCount: 0,
        stepsExecuted: 1,
        loopAborted: false,
        replyText,
        proposals: [],
        warnings: [],
        requirementState: conv.requirementState,
        interviewQuestion: firstQuestion,
      };
    }

    if (input.restoreBuildId && input.requirementOverride) {
      const syncedState: RequirementState = {
        ...applyRequirementOverride(createDefaultRequirementState(), input.requirementOverride),
        mentionedPartIds: undefined,
        interviewCompleted: true,
      };
      conv.activeBuildId = input.restoreBuildId;
      conv.requirementState = syncedState;
      await hybrid.conversations.save(conv);
      return {
        conversationId: input.conversationId,
        routeUsed: 'HYBRID_SOLVE',
        llmCallsCount: 0,
        stepsExecuted: 1,
        loopAborted: false,
        replyText: 'Đã đồng bộ lại trạng thái cấu hình vừa khôi phục.',
        proposals: [],
        warnings: [],
        requirementState: syncedState,
        interviewQuestion: null,
      };
    }

    let state: RequirementState = conv.requirementState;
    let changeNotes: string[] = [];
    let shouldHandleHybrid = false;
    const dynamicWorkloads = hybrid.listWorkloads ? await hybrid.listWorkloads() : undefined;

    if (input.interviewAnswer) {
      state = applyInterviewAnswer(state, input.interviewAnswer);
      shouldHandleHybrid = true;
    }

    if (input.requirementOverride) {
      state = {
        ...applyRequirementOverride(state, input.requirementOverride),
        mentionedPartIds: undefined,
      };
      state.interviewCompleted = true;
      shouldHandleHybrid = true;
    }

    if (input.skipInterview) {
      state = {
        ...state,
        budgetVnd: state.budgetVnd ?? DEFAULT_BUDGET_VND,
        workloadId: state.workloadId ?? DEFAULT_WORKLOAD_ID,
        needsMonitor: state.needsMonitor ?? false,
        interviewSkipped: true,
        interviewCompleted: true,
      };
      shouldHandleHybrid = true;
    }

    if (input.message.trim().length > 0 && !input.interviewAnswer && !input.requirementOverride) {
      const extracted = extractMultiSlotRequirements(input.message, state, dynamicWorkloads);
      if (extracted.isReset) {
        conv.activeBuildId = null;
      }
      state = extracted.extractedFields.length > 0 || extracted.isReset ? extracted.nextState : state;
      changeNotes = [...extracted.changeNotes];

      if (extracted.extractedFields.length > 0 || extracted.isReset) {
        shouldHandleHybrid = true;
      }

      // Resolve mentioned hardware parts from natural customer messages (zero-tech entity resolution)
      let mentionedParts: ComponentRecord[] = [];
      if (!extracted.isReset && hybrid.listComponents && input.message.trim().length >= 3) {
        const allActive = await hybrid.listComponents();
        mentionedParts = resolveMentionedParts(input.message, allActive);
        if (mentionedParts.length > 0) {
          state = {
            ...state,
            mentionedPartIds: mentionedParts.map((p) => p.id),
          };
          changeNotes.push(`nhận diện linh kiện: ${mentionedParts.map((p) => p.name).join(', ')}`);
          shouldHandleHybrid = true;
        } else if (state.mentionedPartIds && state.mentionedPartIds.length > 0) {
          // Clear previous turn's mentions so unrelated follow-up messages don't replay stale advisory
          state = {
            ...state,
            mentionedPartIds: undefined,
          };
        }
      } else if (state.mentionedPartIds && state.mentionedPartIds.length > 0) {
        state = {
          ...state,
          mentionedPartIds: undefined,
        };
      }

      // Clear previous pinned slots (e.g. from surplus-upgrade clicks) when user explicitly changes
      // budget/workload/policy/iGPU/monitor/peripherals/addons/experienceFilters in natural language without mentioning specific new parts.
      const changedCoreCriteria = extracted.extractedFields.some((f) =>
        [
          'budgetVnd',
          'workloadId',
          'objectivePolicy',
          'useIgpu',
          'needsMonitor',
          'includePeripherals',
          'includeAddons',
          'experienceFilters',
        ].includes(f),
      );
      if (
        !extracted.isReset &&
        changedCoreCriteria &&
        mentionedParts.length === 0 &&
        Object.keys(state.pinnedSlots).length > 0
      ) {
        state = {
          ...state,
          pinnedSlots: {},
        };
      }

      // Layer 1 Neuro-Symbolic Fallback: only call LLM intent parser when Regex missed intent on a natural sentence
      const needsLlmParse =
        Boolean(hybrid.parseIntentFallback) &&
        !extracted.isReset &&
        input.message.trim().length >= 8 &&
        (extracted.extractedFields.length === 0 ||
          (!extracted.extractedFields.includes('workloadId') &&
            (!state.workloadId || input.message.trim().length >= 16)));

      if (needsLlmParse) {
        const workloadsList = dynamicWorkloads ?? [];
        const llmParsed = await hybrid.parseIntentFallback!({
          userMessage: input.message,
          workloads: workloadsList.map((w) => ({
            id: w.id,
            name: w.name,
            description: w.description,
          })),
          currentState: {
            workloadId: state.workloadId,
            budgetVnd: state.budgetVnd,
            needsMonitor: state.needsMonitor,
            objectivePolicy: state.objectivePolicy,
          },
        });
        if (llmParsed) {
          state = applyRequirementOverride(state, {
            budgetVnd: llmParsed.budgetVnd,
            workloadId: llmParsed.workloadId,
            objectivePolicy: llmParsed.objectivePolicy,
            useIgpu: llmParsed.useIgpu,
            needsMonitor: llmParsed.needsMonitor,
            includeAddons: llmParsed.includeAddons,
            includePeripherals: llmParsed.includePeripherals,
            experienceFilters: llmParsed.experienceFilters,
          });
          if (llmParsed.preferredBrand) {
            state.softPreferences.preferredBrand = llmParsed.preferredBrand;
          }
          if (llmParsed.colorTheme) {
            state.softPreferences.colorTheme = llmParsed.colorTheme;
          }
          if (llmParsed.workloadId) {
            const matched = workloadsList.find((w) => w.id === llmParsed.workloadId);
            if (matched) changeNotes.push(`hiểu nhu cầu ${matched.name}`);
          }
          if (llmParsed.budgetVnd) {
            changeNotes.push(`ngân sách khoảng ${Math.round(llmParsed.budgetVnd / 1_000_000)} triệu`);
          }
          shouldHandleHybrid = true;
        }
      }

      if (!shouldHandleHybrid && !conv.activeBuildId && !input.activeBuildId) {
        // User greeted / asked generically with no active build yet -> start Adaptive Interview
        shouldHandleHybrid = true;
      }
    }

    if (!shouldHandleHybrid) {
      return null;
    }

    if (input.message.trim().length > 0) {
      conv.messages.push({
        role: 'user',
        text: input.message.trim(),
        createdAt: new Date().toISOString(),
      });
    }

    // Decide whether to ask the next adaptive interview question or solve now
    const hasCoreSpec = Boolean(state.workloadId && state.budgetVnd);
    const nextQuestion =
      input.requirementOverride || input.skipInterview
        ? null
        : hasCoreSpec && state.interviewCompleted
          ? null
          : getNextInterviewQuestion(state, dynamicWorkloads);

    // If user typed a multi-slot prompt that already includes both workload and budget (e.g. "25tr gaming 2K"),
    // skip remaining optional question only if monitor was also mentioned; otherwise ask 1 quick monitor question unless skipped.
    if (nextQuestion && !state.interviewSkipped && !state.interviewCompleted) {
      conv.requirementState = state;
      const ack =
        changeNotes.length > 0
          ? `Mình đã ghi nhận nhu cầu (${changeNotes.join(', ')}). `
          : 'Mình đã ghi nhận lựa chọn của bạn. ';
      const replyText = sanitizeCustomerCopy(`${ack}${nextQuestion.prompt}`);
      conv.messages.push({ role: 'assistant', text: replyText, createdAt: new Date().toISOString() });
      await hybrid.conversations.save(conv);
      return {
        conversationId: input.conversationId,
        routeUsed: 'HYBRID_INTERVIEW',
        llmCallsCount: 0,
        stepsExecuted: 1,
        loopAborted: false,
        replyText,
        proposals: [],
        warnings: [],
        requirementState: state,
        interviewQuestion: nextQuestion,
      };
    }

    // Ready to solve fresh 3-tier build
    let finalizedState: RequirementState = {
      ...state,
      budgetVnd: state.budgetVnd ?? DEFAULT_BUDGET_VND,
      workloadId: state.workloadId ?? DEFAULT_WORKLOAD_ID,
      needsMonitor: state.needsMonitor ?? state.includePeripherals.includes('MONITOR'),
      interviewCompleted: true,
    };

    // Pre-Solve 3-Layer Consultative Advisory Audit when customer mentioned specific components
    let salesAdvisory: SalesAdvisoryDto | null = null;
    if (
      !input.requirementOverride?.pinnedSlots &&
      !input.requirementOverride?.clearPinnedSlots &&
      hybrid.listComponents &&
      finalizedState.mentionedPartIds &&
      finalizedState.mentionedPartIds.length > 0
    ) {
      const allActive = await hybrid.listComponents();
      const byId = new Map(allActive.map((c) => [c.id, c]));
      const mentionedParts = finalizedState.mentionedPartIds
        .map((id) => byId.get(id))
        .filter((p): p is ComponentRecord => Boolean(p));

      const targetWl =
        dynamicWorkloads?.find((w) => w.id === finalizedState.workloadId) ??
        dynamicWorkloads?.[0];

      if (mentionedParts.length > 0 && targetWl) {
        const auditSvc = hybrid.advisoryAudit ?? new AdvisoryAuditService();
        const factSheet = auditSvc.audit({
          mentionedParts,
          state: finalizedState,
          workload: targetWl,
          activeComponents: allActive,
          budgetVnd: finalizedState.budgetVnd ?? DEFAULT_BUDGET_VND,
        });

        if (factSheet.findings.length === 0) {
          // 0 issues -> honor 100% of mentioned parts directly!
          finalizedState = {
            ...finalizedState,
            pinnedSlots: { ...finalizedState.pinnedSlots, ...factSheet.compatibleMentionSlots },
          };
        } else {
          const advisoryUserMessage = input.message.trim() || 'Tư vấn theo linh kiện đã nhắc';
          const rendered = hybrid.generateSalesAdvisory
            ? await hybrid.generateSalesAdvisory({ userMessage: advisoryUserMessage, factSheet })
            : {
                summaryText: factSheet.findings
                  .map((f) => `• ${f.reason} ${f.recommendation}`)
                  .join('\n'),
                source: 'FACT_RENDERER' as const,
              };

          const keepGap = factSheet.keepMentionsBudgetGapVnd ?? 0;
          const keepBudget =
            keepGap > 0
              ? (factSheet.keepMentionsEstimatedTotalVnd ?? finalizedState.budgetVnd)
              : finalizedState.budgetVnd;

          const options: SalesAdvisoryOptionDto[] = [
            {
              id: 'TECH_RECOMMENDED',
              title: 'Áp dụng phương án kỹ thuật viên khuyên dùng',
              subtitle: `Tối ưu cân bằng & đúng nhu cầu "${targetWl.name}" trong ngân sách ${((finalizedState.budgetVnd ?? DEFAULT_BUDGET_VND) / 1_000_000).toFixed(1).replace('.0', '')} triệu.`,
              requirementOverride: {
                clearPinnedSlots: true,
                budgetVnd: finalizedState.budgetVnd,
                workloadId: finalizedState.workloadId,
              },
            },
            {
              id: 'KEEP_MENTIONS',
              title: factSheet.hasHardConflict
                ? 'Giữ các món tương thích bạn đã nhắc'
                : 'Giữ 100% món bạn đã nhắc',
              subtitle:
                keepGap > 0
                  ? `Cần nâng ngân sách lên khoảng ${((keepBudget ?? 0) / 1_000_000).toFixed(1).replace('.0', '')} triệu (+${(keepGap / 1_000_000).toFixed(1).replace('.0', '')} triệu).`
                  : 'Chấp nhận lưu ý kỹ thuật và tự động lắp các khe còn lại cho khớp.',
              estimatedTotalVnd: factSheet.keepMentionsEstimatedTotalVnd,
              budgetGapVnd: keepGap,
              requirementOverride: {
                clearPinnedSlots: true,
                pinnedSlots: factSheet.compatibleMentionSlots,
                budgetVnd: keepBudget,
                workloadId: finalizedState.workloadId,
              },
            },
          ];

          salesAdvisory = {
            hasFindings: true,
            summaryText: sanitizeCustomerCopy(rendered.summaryText),
            source: rendered.source,
            findings: factSheet.findings,
            options,
          };

          // Solve default recommended build right away (without pinning problematic parts)
          finalizedState = {
            ...finalizedState,
            pinnedSlots: {},
          };
        }
      }
    }

    try {
      const solved = await hybrid.solver.solveFromRequirement({
        userId: input.userId,
        state: finalizedState,
      });

      // Mentions are single-solve inputs; clear them after consuming so later text turns don't replay advisory
      finalizedState = {
        ...finalizedState,
        mentionedPartIds: undefined,
      };
      conv.requirementState = finalizedState;
      conv.activeBuildId = solved.build.id;

      const targetWlId = finalizedState.workloadId ?? DEFAULT_WORKLOAD_ID;
      const matchedDynamicWl = dynamicWorkloads?.find((w) => w.id === targetWlId);
      const workloadName =
        matchedDynamicWl?.name ?? WORKLOAD_DISPLAY_LABELS[targetWlId] ?? targetWlId;
      const hasMon = solved.build.slots.some((s) => s.category === 'MONITOR');
      const monitorSlot = solved.build.slots.find((s) => s.category === 'MONITOR');
      const oledFallbackNote =
        finalizedState.experienceFilters?.preferOled &&
        monitorSlot &&
        !/oled/i.test(monitorSlot.name)
          ? solved.advisoryNotes?.find((n) => /OLED/i.test(n))
          : undefined;
      const replyText = salesAdvisory
        ? salesAdvisory.summaryText
        : oledFallbackNote
          ? sanitizeCustomerCopy(
              `${oledFallbackNote} Đã tạm chọn ${monitorSlot!.name} và cập nhật cấu hình ở khung bên phải.`,
            )
          : sanitizeCustomerCopy(
              changeNotes.length > 0
                ? `Tôi đã ${changeNotes.join(', ')} và cập nhật cấu hình tối ưu ở khung bên phải.`
                : `Tôi đã chọn trọn bộ ${hasMon ? 'thùng PC kèm màn hình ' : ''}phù hợp cho ${workloadName} trong tầm ngân sách của bạn. Bạn có thể xem chi tiết linh kiện và hiệu năng ước lượng ở khung bên phải.`,
            );

      conv.messages.push({ role: 'assistant', text: replyText, createdAt: new Date().toISOString() });
      await hybrid.conversations.save(conv);

      return {
        conversationId: input.conversationId,
        routeUsed: 'HYBRID_SOLVE',
        llmCallsCount: salesAdvisory?.source === 'GEMINI' ? 1 : 0,
        stepsExecuted: 1,
        loopAborted: false,
        replyText,
        proposals: [],
        warnings: [],
        requirementState: finalizedState,
        interviewQuestion: null,
        build: solved.build,
        budgetSplit: solved.budgetSplit,
        suggestedActions: solved.suggestedActions ?? [],
        ...(solved.advisoryNotes && solved.advisoryNotes.length > 0
          ? { advisoryNotes: solved.advisoryNotes }
          : {}),
        ...(salesAdvisory ? { salesAdvisory } : {}),
        ...(solved.surplusAdvice ? { surplusAdvice: solved.surplusAdvice } : {}),
      };
    } catch (err: unknown) {
      if (err instanceof AppError && err.code === 'BUDGET_EXCEEDED') {
        const details = (err.details ?? {}) as {
          deficitVnd?: number;
          tradeoffOptions?: BudgetTradeoffOption[];
        };
        finalizedState = {
          ...finalizedState,
          mentionedPartIds: undefined,
        };
        conv.requirementState = finalizedState;
        const replyText = sanitizeCustomerCopy(
          'Ngân sách hiện tại hơi chật so với linh kiện tối thiểu đang có trong kho. Mình đã chuẩn bị sẵn các phương án cân đối ở khung bên phải để bạn chọn nhanh 1 chạm.',
        );
        conv.messages.push({ role: 'assistant', text: replyText, createdAt: new Date().toISOString() });
        await hybrid.conversations.save(conv);
        return {
          conversationId: input.conversationId,
          routeUsed: 'HYBRID_SOLVE',
          llmCallsCount: 0,
          stepsExecuted: 1,
          loopAborted: false,
          replyText,
          proposals: [],
          warnings: [sanitizeCustomerCopy(err.message)],
          requirementState: finalizedState,
          interviewQuestion: null,
          tradeoffOptions: details.tradeoffOptions ?? [],
          budgetDeficitVnd: details.deficitVnd,
        };
      }
      throw err;
    }
  }

  private async executeQuickAction(
    actionType: QuickActionType,
    input: {
      conversationId: string;
      userId?: string;
      activeBuildId?: string;
      actionParams?: { targetSlot?: ComponentCategory; compareBuildIds?: string[]; maxBudgetDiffVnd?: number };
    },
  ): Promise<ActionableChatResponse> {
    const buildId = input.activeBuildId!;
    let toolName = 'getBuildEvaluation';
    let args: Record<string, unknown> = { buildId };

    switch (actionType) {
      case 'REVALIDATE_BUILD':
        toolName = 'revalidateBuild';
        break;
      case 'GET_EVALUATION':
        toolName = 'getBuildEvaluation';
        break;
      case 'FIND_REPLACEMENTS':
        toolName = 'findCompatibleReplacements';
        args = {
          buildId,
          targetSlot: input.actionParams?.targetSlot ?? 'GPU',
          ...(input.actionParams?.maxBudgetDiffVnd !== undefined
            ? { maxBudgetDiffVnd: input.actionParams.maxBudgetDiffVnd }
            : {}),
        };
        break;
      case 'REOPTIMIZE_MIN_NOISE':
        toolName = 'reoptimizeBuild';
        args = { buildId, objectivePolicy: 'MIN_NOISE' };
        break;
      case 'REOPTIMIZE_MAX_UPGRADE':
        toolName = 'reoptimizeBuild';
        args = { buildId, objectivePolicy: 'MAX_UPGRADEABILITY' };
        break;
      case 'COMPARE_BUILDS':
        toolName = 'compareBuilds';
        args = { buildIds: input.actionParams?.compareBuildIds ?? [buildId] };
        break;
    }

    const res = await this.executor.execute(toolName, args, { userId: input.userId });
    const observations = [{ tool: res.tool, data: res.data }];
    const proposals = extractProposalsFromToolOutputs(buildId, input.userId, observations);

    return {
      conversationId: input.conversationId,
      routeUsed: 'INTENT_ROUTER_ACTION',
      llmCallsCount: 0,
      stepsExecuted: 1,
      loopAborted: false,
      replyText: sanitizeCustomerCopy(this.buildTemplateReply(res.tool, res.data)),
      proposals,
      warnings: [],
    };
  }

  private async runFastPath(
    toolName: string,
    args: Record<string, unknown>,
    input: { conversationId: string; userId?: string; activeBuildId?: string },
  ): Promise<ActionableChatResponse> {
    const res = await this.executor.execute(toolName, args, { userId: input.userId });
    const observations = [{ tool: res.tool, data: res.data }];
    const proposals = extractProposalsFromToolOutputs(input.activeBuildId, input.userId, observations);

    return {
      conversationId: input.conversationId,
      routeUsed: 'INTENT_ROUTER_FAST_PATH',
      llmCallsCount: 0,
      stepsExecuted: 1,
      loopAborted: false,
      replyText: sanitizeCustomerCopy(this.buildTemplateReply(res.tool, res.data)),
      proposals,
      warnings: [],
    };
  }

  private buildTemplateReply(tool: string, data: unknown): string {
    if (tool === 'revalidateBuild') {
      const d = data as {
        isStillCompatible: boolean;
        currentTotalPriceVnd: number;
        totalPriceDeltaVnd: number;
        hasOutOfStock: boolean;
      };
      const deltaStr =
        d.totalPriceDeltaVnd === 0
          ? 'giá không đổi'
          : d.totalPriceDeltaVnd > 0
            ? `tăng ${d.totalPriceDeltaVnd.toLocaleString('vi-VN')} ₫`
            : `giảm ${Math.abs(d.totalPriceDeltaVnd).toLocaleString('vi-VN')} ₫`;
      return `Đã kiểm tra lại cấu hình theo kho hiện tại: tổng giá mới ${d.currentTotalPriceVnd.toLocaleString('vi-VN')} ₫ (${deltaStr}). ${
        d.hasOutOfStock
          ? 'Có linh kiện tạm hết hàng, bạn nên đổi món tương thích.'
          : 'Toàn bộ linh kiện trong cấu hình đều còn hàng và tương thích đầy đủ.'
      }`;
    }

    if (tool === 'findCompatibleReplacements') {
      const d = data as {
        currentPart: { name: string };
        candidates: Array<{ component: { name: string }; priceDeltaVnd: number }>;
      };
      if (d.candidates.length === 0) {
        return `Hiện chưa có linh kiện thay thế nào tương thích hơn cho ${d.currentPart.name}.`;
      }
      const best = d.candidates[0]!;
      const sign =
        best.priceDeltaVnd >= 0
          ? `+${best.priceDeltaVnd.toLocaleString('vi-VN')}`
          : best.priceDeltaVnd.toLocaleString('vi-VN');
      return `Tìm thấy ${d.candidates.length} lựa chọn thay thế tương thích cho ${d.currentPart.name}. Nổi bật nhất: ${best.component.name} (chênh lệch ${sign} ₫). Bấm xác nhận nếu bạn muốn áp dụng.`;
    }

    if (tool === 'reoptimizeBuild') {
      const d = data as {
        draftBuild: { totalPriceVnd: number; scores: { sOverall: number } };
        comparisonWithParent: { priceDeltaVnd: number };
      };
      return `Đã tính lại phương án tối ưu mới: tổng giá ${d.draftBuild.totalPriceVnd.toLocaleString('vi-VN')} ₫, điểm tổng thể ${d.draftBuild.scores.sOverall}/100.`;
    }

    if (tool === 'getBuildEvaluation') {
      const d = data as { scores: { sPerf: number; sValue: number; sFit: number; sOverall: number } };
      return `Đánh giá cấu hình hiện tại: Hiệu năng ${d.scores.sPerf}/100 · Giá trị P/P ${d.scores.sValue}/100 · Phù hợp ${d.scores.sFit}/100 · Tổng thể ${d.scores.sOverall}/100.`;
    }

    return 'Đã xử lý xong yêu cầu từ dữ liệu thực tế của hệ thống.';
  }
}
