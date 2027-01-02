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
  getCategorySlotGroup,
  type ComponentRecord,
  type CoreComponentCategory,
} from '../../catalog/index.js';
import { CompatibilityEngine } from '../../compatibility/index.js';
import { ScoringEngine } from '../../scoring/index.js';
import { OptimizationSolver } from '../../optimization/index.js';
import { HistoryService } from '../../buildHistory/index.js';
import type { HybridSolverPort } from '../contracts/index.js';
import {
  DEFAULT_BUDGET_VND,
  DEFAULT_WORKLOAD_ID,
  buildSuggestedActions,
} from '../domain/requirement-state.js';
import { PrismaConversationStore } from '../application/conversation.service.js';
import { ToolExecutorService } from '../application/tool-executor.service.js';
import {
  GeminiLlmAdapter,
  type GroundedBuildFacts,
  type GroundedBuildReview,
} from '../infrastructure/llm.adapter.js';
import { env } from '../../../shared/infrastructure/env.js';
import { aggregate, quantitiesSchema } from '../../../shared/utils/core-quantity.js';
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

const ExpansionEnum = z.enum(['HDD', 'CASE_FAN', 'EXPANSION_CARD']);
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
    restoreBuildId: z.string().uuid().optional(),
    requirementOverride: z
      .object({
        budgetVnd: z.number().int().positive().optional(),
        workloadId: z.string().trim().min(1).optional(),
        objectivePolicy: ObjectiveEnum.optional(),
        needsMonitor: z.boolean().optional(),
        useIgpu: z.boolean().optional(),
        includeAddons: z.array(ExpansionEnum).optional(),
        addonSpecs: z
          .array(
            z
              .object({
                category: ExpansionEnum,
                minCapacityGb: z.number().int().positive().optional(),
                quantity: z.number().int().min(1).max(12).optional(),
                keyword: z.string().trim().max(80).optional(),
              })
              .strict(),
          )
          .optional(),
        includePeripherals: z.array(PeripheralEnum).optional(),
        experienceFilters: z
          .object({
            minMonitorResolution: z.enum(['FHD', '2K', '4K']).optional(),
            minMonitorRefreshHz: z.number().int().positive().optional(),
            minMonitorSrgb: z.number().int().min(50).max(100).optional(),
            preferIps: z.boolean().optional(),
            preferOled: z.boolean().optional(),
            preferErgonomicMouse: z.boolean().optional(),
            preferQuiet: z.boolean().optional(),
          })
          .strict()
          .optional(),
        pinnedSlots: z.record(AllCategoryEnum, z.string().uuid()).optional(),
        clearPinnedSlots: z.boolean().optional(),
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
      Boolean(data.restoreBuildId) ||
      Boolean(data.requirementOverride) ||
      Boolean(data.actionType),
    { message: 'Vui lòng nhập nội dung câu hỏi hoặc chọn một tùy chọn tư vấn' },
  );

const ExplainBuildSchema = z
  .object({
    buildId: z.string().uuid().optional(),
    componentIds: z
      .object({
        cpuId: z.string().uuid().optional(),
        mainId: z.string().uuid().optional(),
        ramId: z.string().uuid().optional(),
        gpuId: z.string().uuid().nullable().optional(),
        psuId: z.string().uuid().optional(),
        caseId: z.string().uuid().optional(),
        coolerId: z.string().uuid().optional(),
        ssdId: z.string().uuid().optional(),
      })
      .strict()
      .optional(),
    quantities: quantitiesSchema.optional(),
    useIgpu: z.boolean().optional(),
    addons: z
      .array(
        z
          .object({
            componentId: z.string().uuid(),
            quantity: z.number().int().min(1).max(12).default(1),
          })
          .strict(),
      )
      .optional(),
    peripheralIds: z.array(z.string().uuid()).optional(),
    workloadId: z.string().trim().min(1).optional(),
  })
  .strict();

function summarizePartSpecs(part: ComponentRecord): string {
  const chunks: string[] = [];
  if (part.socket) chunks.push(`socket ${part.socket}`);
  if (part.ramType) chunks.push(part.ramType);
  if (part.ramCapacityGb) chunks.push(`${part.ramCapacityGb}GB`);
  if (part.ramSticks && part.category === 'RAM') chunks.push(`${part.ramSticks} thanh`);
  if (part.ramSlots) chunks.push(`${part.ramSlots} khe RAM`);
  if (part.formFactor) chunks.push(part.formFactor);
  if (part.vramGb) chunks.push(`${part.vramGb}GB VRAM`);
  if (part.tdpWatts) chunks.push(`TDP ${part.tdpWatts}W`);
  if (part.psuWattage) chunks.push(`${part.psuWattage}W`);
  if (part.gpuLengthMm) chunks.push(`dài ${part.gpuLengthMm}mm`);
  if (part.maxGpuLengthMm) chunks.push(`max GPU ${part.maxGpuLengthMm}mm`);
  if (part.coolerHeightMm) chunks.push(`cao ${part.coolerHeightMm}mm`);
  if (part.maxCoolerHeightMm) chunks.push(`max tản ${part.maxCoolerHeightMm}mm`);
  if (part.ssdCapacityGb) chunks.push(`${part.ssdCapacityGb}GB`);
  if (part.driveBays35 != null) chunks.push(`${part.driveBays35} khay HDD`);
  if (part.maxFans120mm != null) chunks.push(`${part.maxFans120mm} vị trí quạt`);
  if (part.availablePcieSlots != null) chunks.push(`${part.availablePcieSlots} khe PCIe`);
  return chunks.join(', ');
}

const EXPLAIN_CACHE_TTL_MS = 15 * 60_000;
const EXPLAIN_CACHE_MAX_SIZE = 200;

export function createAiAssistantRouter(prisma: PrismaClient) {
  const router = Router();
  const catalog = new PrismaCatalogRepository(prisma);
  const history = new HistoryService(prisma, catalog);
  const compatibility = new CompatibilityEngine();
  const scoring = new ScoringEngine();
  const solver = new OptimizationSolver();
  const conversations = new PrismaConversationStore(prisma);
  const executor = new ToolExecutorService(history, catalog);
  const llm = new GeminiLlmAdapter();
  const explainCache = new Map<string, { expiresAt: number; review: GroundedBuildReview }>();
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
        includeAddons: state.includeAddons,
        addonSpecs: state.addonSpecs,
        includePeripherals: includePeripherals ? [...includePeripherals] : undefined,
        experienceFilters: state.experienceFilters,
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

      const suggestedActions = buildSuggestedActions({
        state,
        build,
        workload,
        catalogParts: components,
      });

      return {
        build,
        budgetSplit: best.budgetSplit ?? null,
        suggestedActions,
        advisoryNotes: best.advisoryNotes ?? [],
        surplusAdvice: best.surplusAdvice ?? null,
      };
    },
  };

  const routerService = new IntentRouterService(executor, orchestrator, {
    conversations,
    solver: hybridSolver,
    listWorkloads: () => catalog.listWorkloads(),
    listComponents: () => catalog.findComponents({ inStockOnly: true }),
    generateSalesAdvisory: (inp) => llm.generateSalesAdvisory(inp),
    parseIntentFallback: (inp) => llm.parseIntentFallback(inp),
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
        restoreBuildId: body.restoreBuildId,
        requirementOverride: body.requirementOverride,
      });
      return sendOk(res, result);
    } catch (err) {
      return next(err);
    }
  });

  router.post('/explain-build', optionalAuth, validateBody(ExplainBuildSchema), async (req, res, next) => {
    try {
      const body = req.body as z.infer<typeof ExplainBuildSchema>;
      let core: Partial<Record<CoreComponentCategory, ComponentRecord>> = {};
      let addons: Array<{ component: ComponentRecord; quantity: number }> = [];
      let peripherals: ComponentRecord[] = [];
      let useIgpu = Boolean(body.useIgpu);
      let workloadId = body.workloadId ?? DEFAULT_WORKLOAD_ID;

      if (body.buildId) {
        const snap = await history.getBuildSnapshot(body.buildId);
        useIgpu = Boolean(snap.useIgpu);
        workloadId = body.workloadId ?? snap.workloadId;
        const ids = Array.from(new Set(snap.slots.map((s) => s.componentId)));
        const dbParts = await catalog.findComponentsByIds(ids);
        const byId = new Map(dbParts.map((p) => [p.id, p]));
        for (const slot of snap.slots) {
          const part = byId.get(slot.componentId);
          if (!part) continue;
          const group = getCategorySlotGroup(part.category);
          if (group === 'CORE') {
            const slotQty = slot.quantity === 2 ? 2 : 1;
            const qtyObj =
              part.category === 'RAM'
                ? { RAM: slotQty as 1 | 2 }
                : part.category === 'SSD'
                  ? { SSD: slotQty as 1 | 2 }
                  : undefined;
            core[part.category as CoreComponentCategory] = aggregate(part, qtyObj);
          } else if (group === 'EXPANSION') {
            addons.push({ component: part, quantity: Math.max(1, slot.quantity ?? 1) });
          } else {
            peripherals.push(part);
          }
        }
      } else {
        const compIds = body.componentIds ?? {};
        const coreIds = Object.values(compIds).filter((v): v is string => Boolean(v));
        const addonIds = (body.addons ?? []).map((a) => a.componentId);
        const periphIds = Array.from(new Set(body.peripheralIds ?? []));
        const allIds = Array.from(new Set([...coreIds, ...addonIds, ...periphIds]));
        const dbParts = await catalog.findComponentsByIds(allIds);
        const byId = new Map(dbParts.map((p) => [p.id, p]));

        const mapCore: Array<[string | null | undefined, CoreComponentCategory]> = [
          [compIds.cpuId, 'CPU'],
          [compIds.mainId, 'MAINBOARD'],
          [compIds.ramId, 'RAM'],
          [compIds.gpuId, 'GPU'],
          [compIds.psuId, 'PSU'],
          [compIds.caseId, 'CASE'],
          [compIds.coolerId, 'COOLER'],
          [compIds.ssdId, 'SSD'],
        ];
        for (const [id, cat] of mapCore) {
          if (id && byId.has(id)) {
            core[cat] = aggregate(byId.get(id)!, body.quantities);
          }
        }
        for (const a of body.addons ?? []) {
          const p = byId.get(a.componentId);
          if (p) addons.push({ component: p, quantity: Math.max(1, a.quantity) });
        }
        for (const id of periphIds) {
          const p = byId.get(id);
          if (p) peripherals.push(p);
        }
      }

      const workload =
        (await catalog.findWorkloadById(workloadId)) ??
        (await catalog.findWorkloadById(DEFAULT_WORKLOAD_ID)) ??
        (await catalog.listWorkloads())[0];
      if (!workload) {
        throw new NotFoundAppError('WORKLOAD_NOT_FOUND', 'Không tìm thấy mục đích sử dụng');
      }

      const compat = compatibility.evaluate({
        cpu: core.CPU,
        mainboard: core.MAINBOARD,
        ram: core.RAM,
        gpu: core.GPU,
        psu: core.PSU,
        casePart: core.CASE,
        cooler: core.COOLER,
        ssd: core.SSD,
        useIgpu,
        addons,
        peripherals,
      });

      const scores = scoring.evaluatePartial({
        cpu: core.CPU,
        mainboard: core.MAINBOARD,
        ram: core.RAM,
        gpu: core.GPU,
        psu: core.PSU,
        casePart: core.CASE,
        cooler: core.COOLER,
        ssd: core.SSD,
        useIgpu,
        addons,
        peripherals,
        workload,
      });

      const coreList = Object.values(core).filter((p): p is ComponentRecord => Boolean(p));
      const totalPriceVnd =
        coreList.reduce((s, p) => s + p.priceVnd, 0) +
        addons.reduce((s, a) => s + a.component.priceVnd * a.quantity, 0) +
        peripherals.reduce((s, p) => s + p.priceVnd, 0);

      const cacheSig = JSON.stringify({
        hasKey: Boolean(env.GEMINI_API_KEY),
        workloadId: workload.id,
        useIgpu,
        quantities: body.quantities ?? null,
        core: Object.entries(core)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([k, v]) => `${k}:${v?.id}`),
        addons: addons
          .map((a) => `${a.component.id}x${a.quantity}`)
          .sort(),
        peripherals: peripherals.map((p) => p.id).sort(),
      });
      const cacheKey = crypto.createHash('sha256').update(cacheSig).digest('hex');
      const hit = explainCache.get(cacheKey);
      if (hit && hit.expiresAt > Date.now()) {
        return sendOk(res, { ...hit.review, cached: true });
      }

      const fallbackSummary =
        compat.issues.length > 0
          ? `Phát hiện ${compat.issues.length} lỗi không tương thích cần sửa trước khi đặt hàng. Xem chi tiết bên dưới.`
          : scores.rationale ??
            `Đang lắp ${coreList.length}/8 linh kiện lõi cho ${workload.name}; tạm tính ~${scores.metrics?.estimatedWatts ?? 0}W.`;
      const fallbackStrengths =
        scores.pros && scores.pros.length > 0
          ? scores.pros
          : [`Đã lắp ${coreList.length}/8 linh kiện lõi PC (${compat.issues.length === 0 ? 'chưa phát hiện lỗi tương thích' : 'đang có xung đột'}).`];
      const fallbackLimitations =
        scores.tradeoffs && scores.tradeoffs.length > 0
          ? scores.tradeoffs
          : coreList.length < 8
            ? ['Chưa chọn đủ 8/8 linh kiện lõi PC nên chưa đánh giá được độ cân bằng và tải nguồn chính xác.']
            : [`Không phát hiện điểm nghẽn đáng kể nào cho nhu cầu ${workload.name}.`];

      const facts: GroundedBuildFacts = {
        workload: {
          id: workload.id,
          name: workload.name,
          description: workload.description,
          minRamGb: workload.minRamGb,
          minVramGb: workload.minVramGb,
          minSsdGb: workload.minSsdGb,
        },
        useIgpu,
        totalPriceVnd,
        parts: [
          ...coreList.map((p) => ({
            category: p.category,
            name: p.name,
            priceVnd: p.priceVnd,
            specs: summarizePartSpecs(p),
          })),
          ...addons.map((a) => ({
            category: `${a.component.category} x${a.quantity}`,
            name: a.component.name,
            priceVnd: a.component.priceVnd * a.quantity,
            specs: summarizePartSpecs(a.component),
          })),
          ...peripherals.map((p) => ({
            category: p.category,
            name: p.name,
            priceVnd: p.priceVnd,
            specs: summarizePartSpecs(p),
          })),
        ],
        compatibilityIssues: compat.issues.map((i) => ({ ruleId: i.ruleId, message: i.message })),
        compatibilityWarnings: compat.warnings.map((w) => ({ code: w.code, message: w.message })),
        metrics: scores.metrics
          ? {
              ...scores.metrics,
              psuLoadPercent: scores.psuLoadPercent,
              sBalance: scores.sBalance,
            }
          : null,
      };

      const review = await llm.explainBuild(facts, {
        summary: fallbackSummary,
        strengths: fallbackStrengths,
        limitations: fallbackLimitations,
        compatibilityNotes: [
          ...compat.issues.map((i) => i.message),
          ...compat.warnings
            .filter((w) => w.code !== 'WARN_INCOMPLETE_SLOTS' && w.code !== 'WARN_ESTIMATED_BENCHMARK')
            .map((w) => w.message),
        ],
      });

      if (explainCache.size >= EXPLAIN_CACHE_MAX_SIZE) {
        const firstKey = explainCache.keys().next().value;
        if (firstKey) explainCache.delete(firstKey);
      }
      explainCache.set(cacheKey, {
        expiresAt: Date.now() + EXPLAIN_CACHE_TTL_MS,
        review,
      });

      return sendOk(res, review);
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
