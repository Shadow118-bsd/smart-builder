// Implements: BR-007, BR-010, FR-002, FR-004
import { AppError } from '../../../shared/errors/app-error.js';
import type { ComponentCategory } from '../../catalog/contracts/index.js';
import type { BudgetTradeoffOption } from '../../optimization/index.js';
import type {
  ActionableChatResponse,
  ConversationStorePort,
  HybridSolverPort,
  InterviewAnswerInput,
  QuickActionType,
  RequirementOverrideInput,
  RequirementState,
} from '../contracts/index.js';
import {
  applyInterviewAnswer,
  applyRequirementOverride,
  createDefaultRequirementState,
  DEFAULT_BUDGET_VND,
  DEFAULT_WORKLOAD_ID,
  extractMultiSlotRequirements,
  getNextInterviewQuestion,
  sanitizeCustomerCopy,
  WORKLOAD_DISPLAY_LABELS,
} from '../domain/requirement-state.js';
import {
  AgentOrchestratorService,
  extractProposalsFromToolOutputs,
} from './agent-orchestrator.service.js';
import type { ToolExecutorService } from './tool-executor.service.js';

export interface IntentRouterHybridDeps {
  conversations: ConversationStorePort;
  solver: HybridSolverPort;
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
      const firstQuestion = getNextInterviewQuestion(conv.requirementState);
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

    let state: RequirementState = conv.requirementState;
    let changeNotes: string[] = [];
    let shouldHandleHybrid = false;

    if (input.interviewAnswer) {
      state = applyInterviewAnswer(state, input.interviewAnswer);
      shouldHandleHybrid = true;
    }

    if (input.requirementOverride) {
      state = applyRequirementOverride(state, input.requirementOverride);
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
      const extracted = extractMultiSlotRequirements(input.message, state);
      if (extracted.isReset) {
        conv.activeBuildId = null;
      }
      if (extracted.extractedFields.length > 0 || extracted.isReset) {
        state = extracted.nextState;
        changeNotes = extracted.changeNotes;
        shouldHandleHybrid = true;
      } else if (!conv.activeBuildId && !input.activeBuildId) {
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
          : getNextInterviewQuestion(state);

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
    const finalizedState: RequirementState = {
      ...state,
      budgetVnd: state.budgetVnd ?? DEFAULT_BUDGET_VND,
      workloadId: state.workloadId ?? DEFAULT_WORKLOAD_ID,
      needsMonitor: state.needsMonitor ?? state.includePeripherals.includes('MONITOR'),
      interviewCompleted: true,
    };

    try {
      const solved = await hybrid.solver.solveFromRequirement({
        userId: input.userId,
        state: finalizedState,
      });

      conv.requirementState = finalizedState;
      conv.activeBuildId = solved.build.id;

      const workloadName =
        WORKLOAD_DISPLAY_LABELS[finalizedState.workloadId ?? DEFAULT_WORKLOAD_ID] ?? 'nhu cầu đã chọn';
      const hasMon = solved.build.slots.some((s) => s.category === 'MONITOR');
      const replyText = sanitizeCustomerCopy(
        changeNotes.length > 0
          ? `Tôi đã ${changeNotes.join(', ')} và cập nhật cấu hình tối ưu ở khung bên phải.`
          : `Tôi đã chọn trọn bộ ${hasMon ? 'thùng PC kèm màn hình ' : ''}phù hợp cho ${workloadName} trong tầm ngân sách của bạn. Bạn có thể xem chi tiết linh kiện và hiệu năng ước lượng ở khung bên phải.`,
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
        warnings: [],
        requirementState: finalizedState,
        interviewQuestion: null,
        build: solved.build,
        budgetSplit: solved.budgetSplit,
      };
    } catch (err: unknown) {
      if (err instanceof AppError && err.code === 'BUDGET_EXCEEDED') {
        const details = (err.details ?? {}) as {
          deficitVnd?: number;
          tradeoffOptions?: BudgetTradeoffOption[];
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
