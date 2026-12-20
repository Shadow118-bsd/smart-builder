// Implements: BR-007, FR-002, FR-004
import crypto from 'node:crypto';
import { Router } from 'express';
import { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { optionalAuth } from '../../../shared/http/auth.middleware.js';
import { sendOk } from '../../../shared/http/api-response.js';
import { validateBody } from '../../../shared/http/validate.middleware.js';
import { NotFoundAppError } from '../../../shared/errors/app-error.js';
import {
  PrismaCatalogRepository,
  type ComponentRecord,
  type CoreComponentCategory,
} from '../../catalog/index.js';
import { OptimizationSolver } from '../../optimization/index.js';
import { HistoryService } from '../../buildHistory/index.js';
import type { HybridSolverPort } from '../contracts/index.js';
import { DEFAULT_BUDGET_VND, DEFAULT_WORKLOAD_ID } from '../domain/requirement-state.js';
import { PrismaConversationStore } from '../application/conversation.service.js';
import { ToolExecutorService } from '../application/tool-executor.service.js';
import { GeminiLlmAdapter } from '../infrastructure/llm.adapter.js';
import { AgentOrchestratorService } from '../application/agent-orchestrator.service.js';
import { IntentRouterService } from '../application/intent-router.service.js';

const AllCategoryEnum = z.enum([
  'CPU',
  'MAINBOARD',
  'RAM',
  'GPU',
  'PSU',
  'CASE',
  'COOLER',
  'SSD',
  'HDD',
  'CASE_FAN',
  'EXPANSION_CARD',
  'MONITOR',
  'KEYBOARD',
  'MOUSE',
  'AUDIO',
]);

const PeripheralEnum = z.enum(['MONITOR', 'KEYBOARD', 'MOUSE', 'AUDIO']);

const ObjectiveEnum = z.enum([
  'BEST_BALANCED',
  'BEST_PERFORMANCE',
  'BEST_VALUE',
  'MIN_NOISE',
  'MAX_UPGRADEABILITY',
]);

const ChatRequestSchema = z
  .object({
    conversationId: z.string().uuid().optional(),
    activeBuildId: z.string().uuid().optional(),
    message: z.string().trim().max(1500).default(''),
    actionType: z
      .enum([
        'REVALIDATE_BUILD',
        'GET_EVALUATION',
        'FIND_REPLACEMENTS',
        'REOPTIMIZE_MIN_NOISE',
        'REOPTIMIZE_MAX_UPGRADE',
        'COMPARE_BUILDS',
      ])
      .optional(),
    actionParams: z
      .object({
        targetSlot: AllCategoryEnum.optional(),
        compareBuildIds: z.array(z.string().uuid()).optional(),
        maxBudgetDiffVnd: z.number().int().optional(),
      })
      .strict()
      .optional(),
    interviewAnswer: z
      .object({
        questionId: z.enum(['workload', 'budget', 'monitor']),
        workloadId: z.string().trim().min(1).optional(),
        budgetVnd: z.number().int().positive().optional(),
        needsMonitor: z.boolean().optional(),
        useIgpu: z.boolean().optional(),
        objectivePolicy: ObjectiveEnum.optional(),
      })
      .strict()
      .optional(),
    skipInterview: z.boolean().optional(),
    resetConversation: z.boolean().optional(),
    requirementOverride: z
      .object({
        budgetVnd: z.number().int().positive().optional(),
        workloadId: z.string().trim().min(1).optional(),
        objectivePolicy: ObjectiveEnum.optional(),
        needsMonitor: z.boolean().optional(),
        useIgpu: z.boolean().optional(),
        includePeripherals: z.array(PeripheralEnum).optional(),
      })
      .strict()
      .optional(),
  })
  .strict()
  .refine(
    (data) =>
      data.message.length > 0 ||
      Boolean(data.interviewAnswer) ||
      Boolean(data.skipInterview) ||
      Boolean(data.resetConversation) ||
      Boolean(data.requirementOverride) ||
      Boolean(data.actionType),
    { message: 'Vui lòng nhập nội dung câu hỏi hoặc chọn một tùy chọn tư vấn' },
  );

export function createAiAssistantRouter(prisma: PrismaClient) {
  const router = Router();
  const catalog = new PrismaCatalogRepository(prisma);
  const history = new HistoryService(prisma, catalog);
  const solver = new OptimizationSolver();
  const conversations = new PrismaConversationStore(prisma);
  const executor = new ToolExecutorService(history, catalog);
  const llm = new GeminiLlmAdapter();
  const orchestrator = new AgentOrchestratorService(executor, llm);

  const hybridSolver: HybridSolverPort = {
    async solveFromRequirement({ userId, state }) {
      const workloadId = state.workloadId ?? DEFAULT_WORKLOAD_ID;
      const budgetVnd = state.budgetVnd ?? DEFAULT_BUDGET_VND;
      const workload = await catalog.findWorkloadById(workloadId);
      if (!workload) {
        throw new NotFoundAppError('WORKLOAD_NOT_FOUND', 'Không tìm thấy mục đích sử dụng yêu cầu');
      }

      const components = await catalog.findComponents({ inStockOnly: true });
      const includePeripherals =
        state.includePeripherals.length > 0
          ? state.includePeripherals
          : state.needsMonitor
            ? (['MONITOR'] as const)
            : undefined;

      const candidates = solver.solve({
        components,
        workload,
        budgetVnd,
        objectivePolicy: state.objectivePolicy,
        softPreferences: state.softPreferences,
        useIgpu: state.useIgpu,
        includePeripherals: includePeripherals ? [...includePeripherals] : undefined,
        pinnedSlots: Object.keys(state.pinnedSlots).length > 0 ? state.pinnedSlots : undefined,
        inStockOnly: true,
        topK: 1,
      });

      const best = candidates[0]!;
      const slotsRecord: Partial<Record<CoreComponentCategory, ComponentRecord>> = {
        CPU: best.slots.cpu,
        MAINBOARD: best.slots.mainboard,
        RAM: best.slots.ram,
        ...(best.slots.gpu ? { GPU: best.slots.gpu } : {}),
        PSU: best.slots.psu,
        CASE: best.slots.casePart,
        COOLER: best.slots.cooler,
        SSD: best.slots.ssd,
      };

      const build = await history.createBuildSnapshot({
        sessionId: null,
        userId: userId ?? null,
        workloadId,
        objectivePolicy: state.objectivePolicy,
        useIgpu: best.useIgpu,
        slots: slotsRecord,
        addons: best.addons,
        peripherals: best.peripherals,
        scores: best.scores,
        compatibility: best.compatibility,
      });

      return {
        build,
        budgetSplit: best.budgetSplit ?? null,
      };
    },
  };

  const routerService = new IntentRouterService(executor, orchestrator, {
    conversations,
    solver: hybridSolver,
  });

  router.post('/chat', optionalAuth, validateBody(ChatRequestSchema), async (req, res, next) => {
    try {
      const body = req.body as z.infer<typeof ChatRequestSchema>;
      const conversationId = body.conversationId ?? crypto.randomUUID();
      const result = await routerService.handleMessage({
        conversationId,
        userId: req.actor?.id,
        activeBuildId: body.activeBuildId,
        message: body.message,
        actionType: body.actionType,
        actionParams: body.actionParams,
        interviewAnswer: body.interviewAnswer,
        skipInterview: body.skipInterview,
        resetConversation: body.resetConversation,
        requirementOverride: body.requirementOverride,
      });
      return sendOk(res, result);
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
