import crypto from 'node:crypto';
import { Router } from 'express';
import { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { optionalAuth } from '../../../shared/http/auth.middleware.js';
import { sendOk } from '../../../shared/http/api-response.js';
import { validateBody } from '../../../shared/http/validate.middleware.js';
import { PrismaCatalogRepository } from '../../catalog/index.js';
import { HistoryService } from '../../buildHistory/index.js';
import { ToolExecutorService } from '../application/tool-executor.service.js';
import { GeminiLlmAdapter } from '../infrastructure/llm.adapter.js';
import { AgentOrchestratorService } from '../application/agent-orchestrator.service.js';
import { IntentRouterService } from '../application/intent-router.service.js';

const ChatRequestSchema = z
  .object({
    conversationId: z.string().uuid().optional(),
    activeBuildId: z.string().uuid().optional(),
    message: z.string().trim().min(1).max(1500),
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
        targetSlot: z.enum(['CPU', 'MAINBOARD', 'RAM', 'GPU', 'PSU', 'CASE', 'COOLER', 'SSD']).optional(),
        compareBuildIds: z.array(z.string().uuid()).optional(),
        maxBudgetDiffVnd: z.number().int().optional(),
      })
      .optional(),
  })
  .strict();

export function createAiAssistantRouter(prisma: PrismaClient) {
  const router = Router();
  const catalog = new PrismaCatalogRepository(prisma);
  const history = new HistoryService(prisma, catalog);
  const executor = new ToolExecutorService(history, catalog);
  const llm = new GeminiLlmAdapter();
  const orchestrator = new AgentOrchestratorService(executor, llm);
  const routerService = new IntentRouterService(executor, orchestrator);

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
      });
      return sendOk(res, result);
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
