import { AppError } from '../../../shared/errors/app-error.js';
import { signConfirmationToken } from '../../buildHistory/index.js';
import type { ComponentCategory } from '../../catalog/contracts/index.js';
import type { ActionableChatResponse, ProposedChangeCard } from '../contracts/index.js';
import { sanitizeCustomerCopy } from '../domain/requirement-state.js';
import type { LlmPlannerPort } from '../infrastructure/llm.adapter.js';
import type { ToolExecutorService } from './tool-executor.service.js';

const MAX_STEPS = 4;
const TIMEOUT_MS = 10_000;

export function extractProposalsFromToolOutputs(
  activeBuildId: string | undefined,
  userId: string | undefined,
  observations: Array<{ tool: string; data: unknown }>,
): ProposedChangeCard[] {
  const proposals: ProposedChangeCard[] = [];
  if (!activeBuildId) return proposals;

  for (const obs of observations) {
    if (obs.tool === 'findCompatibleReplacements') {
      const data = obs.data as {
        currentPart?: { name: string; category: ComponentCategory };
        candidates?: Array<{
          component: { id: string; name: string; priceVnd: number; category: ComponentCategory };
          priceDeltaVnd: number;
          newScores: { sPerf: number; sOverall: number };
        }>;
      };
      const top = data.candidates?.[0];
      if (top) {
        const token = signConfirmationToken({
          action: 'APPLY_REPLACEMENT',
          buildId: activeBuildId,
          userId,
          proposalData: { slot: top.component.category, componentId: top.component.id },
        });
        proposals.push({
          type: 'REPLACEMENT',
          title: `Đề xuất đổi ${top.component.category}`,
          summary: `${data.currentPart?.name ?? ''} → ${top.component.name}`,
          targetSlot: top.component.category,
          replacementComponentId: top.component.id,
          replacementComponentName: top.component.name,
          priceDeltaVnd: top.priceDeltaVnd,
          newTotalPriceVnd: top.component.priceVnd,
          newPerfScore: top.newScores.sPerf,
          newOverallScore: top.newScores.sOverall,
          confirmationToken: token,
        });
      }
    }

    if (obs.tool === 'reoptimizeBuild') {
      const data = obs.data as {
        parentBuildId: string;
        draftBuild: { totalPriceVnd: number; scores: { sPerf: number; sOverall: number } };
        comparisonWithParent: { priceDeltaVnd: number };
      };
      const token = signConfirmationToken({
        action: 'APPLY_REOPTIMIZE',
        buildId: activeBuildId,
        userId,
      });
      proposals.push({
        type: 'REOPTIMIZE',
        title: 'Đề xuất bản tối ưu mới',
        summary: `Tổng giá mới ${data.draftBuild.totalPriceVnd.toLocaleString('vi-VN')} ₫`,
        priceDeltaVnd: data.comparisonWithParent.priceDeltaVnd,
        newTotalPriceVnd: data.draftBuild.totalPriceVnd,
        newPerfScore: data.draftBuild.scores.sPerf,
        newOverallScore: data.draftBuild.scores.sOverall,
        confirmationToken: token,
      });
    }
  }

  return proposals;
}

export class AgentOrchestratorService {
  constructor(
    private readonly executor: ToolExecutorService,
    private readonly llm: LlmPlannerPort,
    private readonly timeoutMs = TIMEOUT_MS,
  ) {}

  async run(input: {
    conversationId: string;
    userId?: string;
    activeBuildId?: string;
    message: string;
  }): Promise<ActionableChatResponse> {
    const startMs = Date.now();
    const observations: Array<{ tool: string; data: unknown }> = [];
    const warnings: string[] = [];
    let llmCallsCount = 0;
    let stepsExecuted = 0;
    let loopAborted = false;
    let lastSignature = '';

    for (let step = 0; step < MAX_STEPS; step++) {
      if (Date.now() - startMs > this.timeoutMs) {
        throw new AppError(504, 'ASSISTANT_TIMEOUT', 'Trợ lý phản hồi chậm hơn dự kiến, vui lòng gửi lại yêu cầu.');
      }

      llmCallsCount++;
      const decision = await this.llm.planNextStep({
        userMessage: input.message,
        activeBuildId: input.activeBuildId,
        toolObservations: observations,
        stepIndex: step,
      });

      if (Date.now() - startMs > this.timeoutMs) {
        throw new AppError(504, 'ASSISTANT_TIMEOUT', 'Trợ lý phản hồi chậm hơn dự kiến, vui lòng gửi lại yêu cầu.');
      }

      if (decision.type === 'FINISH') {
        break;
      }

      const signature = `${decision.toolName}:${JSON.stringify(decision.args)}`;
      if (signature === lastSignature) {
        loopAborted = true;
        warnings.push('Đã dừng vòng lặp lập kế hoạch do phát hiện lặp thao tác giống nhau.');
        break;
      }
      lastSignature = signature;

      stepsExecuted++;
      const result = await this.executor.execute(decision.toolName, decision.args, {
        userId: input.userId,
      });
      observations.push({ tool: result.tool, data: result.data });
    }

    if (stepsExecuted >= MAX_STEPS && !loopAborted) {
      loopAborted = true;
    }

    llmCallsCount++;
    const replyText = sanitizeCustomerCopy(
      await this.llm.synthesizeReply({
        userMessage: input.message,
        toolObservations: observations,
        loopAborted,
      }),
    );

    const proposals = extractProposalsFromToolOutputs(input.activeBuildId, input.userId, observations);

    return {
      conversationId: input.conversationId,
      routeUsed: 'AGENT_ORCHESTRATOR',
      llmCallsCount,
      stepsExecuted,
      loopAborted,
      replyText,
      proposals,
      warnings: warnings.map(sanitizeCustomerCopy),
    };
  }
}
