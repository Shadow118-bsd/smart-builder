import type { ComponentCategory } from '../../catalog/contracts/index.js';
import type { ActionableChatResponse, QuickActionType } from '../contracts/index.js';
import {
  AgentOrchestratorService,
  extractProposalsFromToolOutputs,
} from './agent-orchestrator.service.js';
import type { ToolExecutorService } from './tool-executor.service.js';

export class IntentRouterService {
  constructor(
    private readonly executor: ToolExecutorService,
    private readonly orchestrator: AgentOrchestratorService,
  ) {}

  async handleMessage(input: {
    conversationId: string;
    userId?: string;
    activeBuildId?: string;
    message: string;
    actionType?: QuickActionType;
    actionParams?: { targetSlot?: ComponentCategory; compareBuildIds?: string[]; maxBudgetDiffVnd?: number };
  }): Promise<ActionableChatResponse> {
    // Nhánh 1: Structured UI Action -> 0 Gemini calls
    if (input.actionType && input.activeBuildId) {
      return this.executeQuickAction(input.actionType, input);
    }

    // Nhánh 2: Deterministic Keyword Fast-Path -> 0 Gemini calls
    const normalized = input.message.trim().toLowerCase();
    if (input.activeBuildId) {
      if (normalized.includes('kiểm tra lại giá') || normalized.includes('cập nhật giá')) {
        return this.runFastPath('revalidateBuild', { buildId: input.activeBuildId }, input);
      }
      if (normalized.includes('đánh giá cấu hình') || normalized.includes('chấm điểm')) {
        return this.runFastPath('getBuildEvaluation', { buildId: input.activeBuildId }, input);
      }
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
      if (
        (normalized.includes('thay') || normalized.includes('đổi')) &&
        (normalized.includes('gpu') || normalized.includes('card'))
      ) {
        return this.runFastPath(
          'findCompatibleReplacements',
          { buildId: input.activeBuildId, targetSlot: 'GPU' },
          input,
        );
      }
    }

    // Nhánh 3: Natural Language Agent Orchestrator -> Gemini Planner + Synthesizer
    return this.orchestrator.run(input);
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
      replyText: this.buildTemplateReply(res.tool, res.data),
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
      replyText: this.buildTemplateReply(res.tool, res.data),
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
        d.hasOutOfStock ? 'Có linh kiện tạm hết hàng, bạn nên đổi món tương thích.' : 'Toàn bộ 8 linh kiện đều còn hàng và tương thích đầy đủ.'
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
      const sign = best.priceDeltaVnd >= 0 ? `+${best.priceDeltaVnd.toLocaleString('vi-VN')}` : best.priceDeltaVnd.toLocaleString('vi-VN');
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
