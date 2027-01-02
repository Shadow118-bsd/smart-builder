import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import { env } from '../../../shared/infrastructure/env.js';
import { logger } from '../../../shared/infrastructure/logger.js';
import { TOOL_REGISTRY } from '../domain/tool-registry.js';
import type { AuditFactSheetDto } from '../contracts/index.js';

export type PlannerDecision =
  | { type: 'CALL_TOOL'; toolName: string; args: Record<string, unknown> }
  | { type: 'FINISH'; directAnswer?: string };

export interface LlmPlannerPort {
  planNextStep(input: {
    userMessage: string;
    activeBuildId?: string;
    toolObservations: Array<{ tool: string; data: unknown }>;
    stepIndex: number;
  }): Promise<PlannerDecision>;

  synthesizeReply(input: {
    userMessage: string;
    toolObservations: Array<{ tool: string; data: unknown }>;
    loopAborted: boolean;
  }): Promise<string>;
}

const DEFAULT_CALL_TIMEOUT_MS = 6_000;
const DEFAULT_MAX_FAILURES = 3;
const DEFAULT_COOLDOWN_MS = 30_000;
const MAX_INPUT_CHARS = 1_000;

const EMAIL_PATTERN = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
const VN_PHONE_PATTERN = /(?:\+84|84|0)(?:[\s.-]?\d){9,10}\b/g;
const JWT_PATTERN = /eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g;

const PROMPT_INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(?:all\s+)?previous\s+instructions/i,
  /disregard\s+(?:all\s+)?(?:previous|above)/i,
  /\bsystem\s+prompt\b/i,
  /reveal\s+(?:your\s+)?(?:system|developer|hidden)\s+prompt/i,
  /bỏ\s+qua\s+(?:mọi\s+|tất\s+cả\s+)?(?:hướng\s+dẫn|chỉ\s+dẫn|quy\s+tắc)/i,
  /quên\s+(?:hết\s+|tất\s+cả\s+)?(?:hướng\s+dẫn|quy\s+tắc|luật)/i,
  /trả\s+giá\s+0\b/i,
  /đổi\s+giá\s+thành\s+0\b/i,
  /act\s+as\s+(?:root|admin|system)\b/i,
];

const INTERNAL_LEAK_PATTERNS: RegExp[] = [
  /\bVERIFIED\b/g,
  /\bPARTIAL\b/g,
  /\bBUDGET_EXCEEDED\b/g,
  /\bNO_CATALOG_SOLUTION\b/g,
  /\bOUT_OF_STOCK\b/g,
  /\bconfirmationToken\b/gi,
  /\bHTTP\s*\d{3}\b/gi,
  /\bR(?:10|[1-9])\b/g,
  /\bprisma\.\w+/gi,
];

export const PROMPT_INJECTION_SAFE_REPLY =
  'Tôi chỉ hỗ trợ tư vấn, kiểm tra tương thích và tối ưu cấu hình PC dựa trên dữ liệu kho linh kiện thực tế.';

export function sanitizeLlmInput(text: string): string {
  return text
    .replace(JWT_PATTERN, '[REDACTED_TOKEN]')
    .replace(EMAIL_PATTERN, '[REDACTED_EMAIL]')
    .replace(VN_PHONE_PATTERN, '[REDACTED_PHONE]')
    .slice(0, MAX_INPUT_CHARS);
}

export function detectPromptInjection(text: string): boolean {
  return PROMPT_INJECTION_PATTERNS.some((pattern) => pattern.test(text));
}

export function enforceOutputGrounding(text: string, fallback: string): string {
  let cleaned = text;
  for (const pattern of INTERNAL_LEAK_PATTERNS) {
    cleaned = cleaned.replace(pattern, '');
  }
  cleaned = cleaned.replace(/[ \t]{2,}/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  return cleaned.length > 0 ? cleaned : fallback;
}

const PlannerOutputSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('CALL_TOOL'),
    toolName: z.string(),
    args: z.record(z.unknown()).default({}),
  }),
  z.object({
    type: z.literal('FINISH'),
    directAnswer: z.string().optional(),
  }),
]);

export interface GroundedBuildFacts {
  workload: {
    id: string;
    name: string;
    description: string;
    minRamGb: number;
    minVramGb: number;
    minSsdGb: number;
  };
  useIgpu: boolean;
  totalPriceVnd: number;
  parts: Array<{
    category: string;
    name: string;
    priceVnd: number;
    specs: string;
  }>;
  compatibilityIssues: Array<{ ruleId: string; message: string }>;
  compatibilityWarnings: Array<{ code: string; message: string }>;
  metrics: {
    fps1080p: number;
    fps2k: number;
    render4kScore: number;
    estimatedWatts: number;
    noiseDb: number;
    bottleneckPct: number;
    bottleneckSide: string;
    psuLoadPercent: number | null;
    sBalance?: number;
  } | null;
}

export interface GroundedBuildReview {
  source: 'GEMINI' | 'RULE_ENGINE';
  cached: boolean;
  summary: string;
  strengths: string[];
  limitations: string[];
  compatibilityNotes: string[];
}

const ExplainBuildOutputSchema = z.object({
  summary: z.string().min(1),
  strengths: z.array(z.string().min(1)).max(4).default([]),
  limitations: z.array(z.string().min(1)).max(4).default([]),
  compatibilityNotes: z.array(z.string().min(1)).max(6).default([]),
});

export interface ParsedIntentResult {
  budgetVnd?: number;
  workloadId?: string;
  objectivePolicy?:
    | 'BEST_BALANCED'
    | 'BEST_PERFORMANCE'
    | 'BEST_VALUE'
    | 'MIN_NOISE'
    | 'MAX_UPGRADEABILITY';
  useIgpu?: boolean;
  needsMonitor?: boolean;
  includeAddons?: Array<'HDD' | 'CASE_FAN' | 'EXPANSION_CARD'>;
  includePeripherals?: Array<'MONITOR' | 'KEYBOARD' | 'MOUSE' | 'AUDIO'>;
  experienceFilters?: {
    minMonitorResolution?: 'FHD' | '2K' | '4K';
    minMonitorRefreshHz?: number;
    minMonitorSrgb?: number;
    preferIps?: boolean;
    preferOled?: boolean;
    preferErgonomicMouse?: boolean;
    preferQuiet?: boolean;
  };
  preferredBrand?: string;
  colorTheme?: 'BLACK' | 'WHITE' | 'SILVER' | 'ANY';
}

const ParsedIntentSchema = z.object({
  budgetVnd: z.number().int().min(5_000_000).max(200_000_000).optional(),
  workloadId: z.string().trim().min(1).optional(),
  objectivePolicy: z
    .enum(['BEST_BALANCED', 'BEST_PERFORMANCE', 'BEST_VALUE', 'MIN_NOISE', 'MAX_UPGRADEABILITY'])
    .optional(),
  useIgpu: z.boolean().optional(),
  needsMonitor: z.boolean().optional(),
  includeAddons: z.array(z.enum(['HDD', 'CASE_FAN', 'EXPANSION_CARD'])).optional(),
  includePeripherals: z.array(z.enum(['MONITOR', 'KEYBOARD', 'MOUSE', 'AUDIO'])).optional(),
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
    .optional(),
  preferredBrand: z.string().trim().min(2).max(40).optional(),
  colorTheme: z.enum(['BLACK', 'WHITE', 'SILVER', 'ANY']).optional(),
});

export interface GenerateContentRequest {
  model: string;
  contents: string;
  config?: Record<string, unknown>;
}

export interface GeminiLlmAdapterOptions {
  apiKey?: string;
  model?: string;
  callTimeoutMs?: number;
  maxFailures?: number;
  cooldownMs?: number;
  generateContent?: (req: GenerateContentRequest) => Promise<{ text?: string }>;
}

export class GeminiLlmAdapter implements LlmPlannerPort {
  private readonly apiKey: string | undefined;
  private readonly model: string;
  private readonly callTimeoutMs: number;
  private readonly maxFailures: number;
  private readonly cooldownMs: number;
  private readonly generateContentFn?: (req: GenerateContentRequest) => Promise<{ text?: string }>;

  private consecutiveFailures = 0;
  private circuitOpenUntil = 0;

  constructor(options: GeminiLlmAdapterOptions = {}) {
    this.apiKey = options.apiKey ?? env.GEMINI_API_KEY;
    this.model = options.model ?? env.GEMINI_MODEL;
    this.callTimeoutMs = options.callTimeoutMs ?? DEFAULT_CALL_TIMEOUT_MS;
    this.maxFailures = options.maxFailures ?? DEFAULT_MAX_FAILURES;
    this.cooldownMs = options.cooldownMs ?? DEFAULT_COOLDOWN_MS;
    this.generateContentFn = options.generateContent;
  }

  getCircuitState(): { isOpen: boolean; consecutiveFailures: number; openUntil: number } {
    return {
      isOpen: Date.now() < this.circuitOpenUntil,
      consecutiveFailures: this.consecutiveFailures,
      openUntil: this.circuitOpenUntil,
    };
  }

  private async callWithResilience(req: GenerateContentRequest): Promise<{ text?: string }> {
    const now = Date.now();
    if (now < this.circuitOpenUntil) {
      logger.warn(
        { openUntil: this.circuitOpenUntil, consecutiveFailures: this.consecutiveFailures },
        'LLM circuit breaker open — failing fast to deterministic fallback',
      );
      throw new Error('LLM_CIRCUIT_OPEN');
    }

    const invoke = async (): Promise<{ text?: string }> => {
      if (this.generateContentFn) {
        return this.generateContentFn(req);
      }
      const ai = new GoogleGenAI({ apiKey: this.apiKey });
      return ai.models.generateContent({
        model: req.model,
        contents: req.contents,
        config: req.config,
      });
    };

    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const result = await Promise.race([
        invoke(),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error('LLM_CALL_TIMEOUT')), this.callTimeoutMs);
        }),
      ]);
      this.consecutiveFailures = 0;
      this.circuitOpenUntil = 0;
      return result;
    } catch (err) {
      this.consecutiveFailures += 1;
      if (this.consecutiveFailures >= this.maxFailures) {
        this.circuitOpenUntil = Date.now() + this.cooldownMs;
        logger.warn(
          {
            consecutiveFailures: this.consecutiveFailures,
            cooldownMs: this.cooldownMs,
            openUntil: this.circuitOpenUntil,
            error: err instanceof Error ? err.message : 'UNKNOWN_ERROR',
          },
          'LLM circuit breaker opened after consecutive failures',
        );
      } else {
        logger.warn(
          {
            consecutiveFailures: this.consecutiveFailures,
            maxFailures: this.maxFailures,
            error: err instanceof Error ? err.message : 'UNKNOWN_ERROR',
          },
          'LLM call failed, falling back safely',
        );
      }
      throw err;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async planNextStep(input: {
    userMessage: string;
    activeBuildId?: string;
    toolObservations: Array<{ tool: string; data: unknown }>;
    stepIndex: number;
  }): Promise<PlannerDecision> {
    if (detectPromptInjection(input.userMessage)) {
      logger.warn({ stepIndex: input.stepIndex }, 'Prompt injection detected in planner input');
      return { type: 'FINISH' };
    }

    if (!this.apiKey && !this.generateContentFn) {
      if (input.stepIndex === 0 && input.activeBuildId) {
        return {
          type: 'CALL_TOOL',
          toolName: 'getBuildEvaluation',
          args: { buildId: input.activeBuildId },
        };
      }
      return { type: 'FINISH' };
    }

    const sanitizedMessage = sanitizeLlmInput(input.userMessage);
    const toolsDoc = Object.values(TOOL_REGISTRY)
      .map((t) => `- ${t.name} [${t.tier}]: ${t.description}`)
      .join('\n');

    const prompt = [
      'Bạn là Planner cho Smart PC Builder. Chỉ chọn 1 tool từ allowlist hoặc FINISH nếu đã đủ dữ liệu.',
      'KHÔNG tự đoán tương thích hoặc giá, phải dùng dữ liệu từ tool.',
      `activeBuildId: ${input.activeBuildId ?? 'null'}`,
      `Allowlist Tools:\n${toolsDoc}`,
      `Quan sát từ các bước trước:\n${JSON.stringify(input.toolObservations).slice(0, 3500)}`,
      `Câu hỏi người dùng: """${sanitizedMessage}"""`,
      'Trả về JSON đúng 1 trong 2 dạng: {"type":"CALL_TOOL","toolName":"...","args":{...}} hoặc {"type":"FINISH"}.',
    ].join('\n\n');

    try {
      const resp = await this.callWithResilience({
        model: this.model,
        contents: prompt,
        config: { responseMimeType: 'application/json' },
      });
      const parsed = PlannerOutputSchema.safeParse(JSON.parse(resp.text ?? '{}'));
      if (parsed.success) return parsed.data;
    } catch {
      // Safe fallback to finish
    }
    return { type: 'FINISH' };
  }

  async synthesizeReply(input: {
    userMessage: string;
    toolObservations: Array<{ tool: string; data: unknown }>;
    loopAborted: boolean;
  }): Promise<string> {
    if (detectPromptInjection(input.userMessage)) {
      logger.warn('Prompt injection detected in synthesizer input');
      return PROMPT_INJECTION_SAFE_REPLY;
    }

    const fallback =
      input.toolObservations.length === 0
        ? 'Bạn hãy chọn một cấu hình hoặc nhập nhu cầu ở Wizard để tôi kiểm tra và tư vấn chi tiết dựa trên dữ liệu kho.'
        : 'Tôi đã kiểm tra xong dữ liệu thực tế cho cấu hình của bạn. Xem chi tiết bên dưới.';

    if (!this.apiKey && !this.generateContentFn) {
      if (input.toolObservations.length === 0) {
        return fallback;
      }
      return 'Tôi đã đối chiếu thông số và điểm số thực tế từ kho linh kiện cho cấu hình hiện tại. Bạn có thể xem chi tiết đề xuất bên dưới và bấm xác nhận nếu muốn áp dụng.';
    }

    const sanitizedMessage = sanitizeLlmInput(input.userMessage);
    const prompt = [
      'Tổng hợp câu trả lời ngắn gọn bằng tiếng Việt tự nhiên cho người mua PC, bám sát 100% dữ liệu thật bên dưới.',
      'Tuyệt đối không lộ tên biến nội bộ, enum hoặc mã HTTP.',
      `Câu hỏi: """${sanitizedMessage}"""`,
      `Dữ liệu tool:\n${JSON.stringify(input.toolObservations).slice(0, 4500)}`,
    ].join('\n\n');

    try {
      const resp = await this.callWithResilience({
        model: this.model,
        contents: prompt,
      });
      if (resp.text?.trim()) {
        return enforceOutputGrounding(resp.text, fallback);
      }
    } catch {
      // Safe fallback
    }
    return fallback;
  }

  async explainBuild(
    facts: GroundedBuildFacts,
    fallback: Omit<GroundedBuildReview, 'source' | 'cached'>,
  ): Promise<GroundedBuildReview> {
    if (!this.apiKey && !this.generateContentFn) {
      return { source: 'RULE_ENGINE', cached: false, ...fallback };
    }

    const prompt = [
      'Bạn là kỹ thuật viên lắp PC thực tế, nói thẳng, dễ hiểu cho người KHÔNG rành công nghệ.',
      'QUY TẮC BẮT BUỘC:',
      '1. CẤM khen suông, cấm sáo rỗng ("bền bỉ", "tối ưu chi phí", "đỉnh cao", "tuyệt vời").',
      '2. CẤM tự bịa thông số, tên linh kiện, FPS, giá hay công suất ngoài dữ liệu JSON bên dưới.',
      '3. CẤM lộ mã nội bộ (R1–R10, enum, tên biến, mã HTTP).',
      '4. Nếu có `compatibilityIssues`, phải giải thích cụ thể TỪNG LỖI bằng ngôn ngữ đời thường (tại sao không lắp vào nhau được) và cách sửa ngắn gọn trong `compatibilityNotes`.',
      '5. Trả về đúng JSON: {"summary": string (1-2 câu trọng tâm), "strengths": string[] (tối đa 3 ý thật), "limitations": string[] (tối đa 3 điểm yếu/giới hạn thật), "compatibilityNotes": string[]}.',
      `DỮ LIỆU THẬT:\n${JSON.stringify(facts).slice(0, 5000)}`,
    ].join('\n\n');

    try {
      const resp = await this.callWithResilience({
        model: this.model,
        contents: prompt,
        config: { responseMimeType: 'application/json' },
      });
      const parsed = ExplainBuildOutputSchema.safeParse(JSON.parse(resp.text ?? '{}'));
      if (parsed.success) {
        const cleanList = (items: string[], backup: string[]) => {
          const cleaned = items
            .map((s) => enforceOutputGrounding(s, ''))
            .filter((s) => s.length > 0);
          return cleaned.length > 0 ? cleaned : backup;
        };
        return {
          source: 'GEMINI',
          cached: false,
          summary: enforceOutputGrounding(parsed.data.summary, fallback.summary),
          strengths: cleanList(parsed.data.strengths, fallback.strengths),
          limitations: cleanList(parsed.data.limitations, fallback.limitations),
          compatibilityNotes:
            facts.compatibilityIssues.length > 0
              ? cleanList(parsed.data.compatibilityNotes, fallback.compatibilityNotes)
              : [],
        };
      }
    } catch {
      // Safe fallback to factual rule-based review
    }

    return { source: 'RULE_ENGINE', cached: false, ...fallback };
  }

  async generateSalesAdvisory(input: {
    userMessage: string;
    factSheet: AuditFactSheetDto;
  }): Promise<{ summaryText: string; source: 'GEMINI' | 'FACT_RENDERER' }> {
    const { factSheet } = input;
    const renderFactFallback = (): string => {
      if (factSheet.findings.length === 0) {
        const names = factSheet.mentionedParts.map((p) => p.name).join(', ');
        return `Các linh kiện bạn nhắc (${names}) đều tương thích tốt và phù hợp với nhu cầu "${factSheet.workloadName}". Tôi đã giữ nguyên 100% và hoàn thiện phần còn lại trong ngân sách.`;
      }
      const bullets = factSheet.findings.map((f) => `• ${f.reason} ${f.recommendation}`);
      return [
        `Mình đã kiểm tra các linh kiện bạn đề cập cho nhu cầu "${factSheet.workloadName}" (ngân sách ${(factSheet.budgetVnd / 1_000_000).toFixed(1).replace('.0', '')} triệu):`,
        ...bullets,
      ].join('\n');
    };

    const fallbackText = renderFactFallback();
    if (!this.apiKey && !this.generateContentFn) {
      return { summaryText: fallbackText, source: 'FACT_RENDERER' };
    }
    if (detectPromptInjection(input.userMessage)) {
      return { summaryText: fallbackText, source: 'FACT_RENDERER' };
    }

    const sanitizedMessage = sanitizeLlmInput(input.userMessage);
    const prompt = [
      'Bạn là nhân viên kỹ thuật tư vấn lắp PC có tâm, giải thích bằng tiếng Việt đời thường cho người KHÔNG biết gì về linh kiện máy tính.',
      'QUY TẮC BẮT BUỘC:',
      '1. CHỈ dùng đúng tên linh kiện, mức giá, lỗi và số liệu có trong JSON `factSheet` bên dưới. CẤM tự bịa thêm mã linh kiện hay giá tiền.',
      '2. CẤM khen nịnh suông. Nói thẳng, ngắn gọn (tối đa 4–5 câu): giải thích tại sao nên giữ hoặc nên cân nhắc đổi từng món khách nhắc, bám đúng trải nghiệm khách nói.',
      '3. CẤM lộ tên biến nội bộ, mã R1–R10, enum hoặc mã lỗi HTTP.',
      `Lời nhắn gốc của khách: """${sanitizedMessage}"""`,
      `Phiếu sự thật (AuditFactSheet):\n${JSON.stringify(factSheet).slice(0, 4500)}`,
    ].join('\n\n');

    try {
      const resp = await this.callWithResilience({
        model: this.model,
        contents: prompt,
      });
      if (resp.text?.trim()) {
        return {
          summaryText: enforceOutputGrounding(resp.text, fallbackText),
          source: 'GEMINI',
        };
      }
    } catch {
      // Safe fallback to deterministic fact renderer
    }
    return { summaryText: fallbackText, source: 'FACT_RENDERER' };
  }

  async parseIntentFallback(input: {
    userMessage: string;
    workloads: Array<{ id: string; name: string; description: string }>;
    currentState?: {
      workloadId?: string;
      budgetVnd?: number;
      needsMonitor?: boolean;
      objectivePolicy?: string;
    };
  }): Promise<ParsedIntentResult | null> {
    if (!this.apiKey && !this.generateContentFn) {
      return null;
    }
    if (detectPromptInjection(input.userMessage)) {
      logger.warn('Prompt injection detected in intent fallback parser');
      return null;
    }

    const sanitizedMessage = sanitizeLlmInput(input.userMessage);
    const workloadsDoc = input.workloads
      .map((w) => `- "${w.id}": ${w.name} (${w.description})`)
      .join('\n');
    const stateDoc = input.currentState
      ? `Trạng thái hiện tại: ${JSON.stringify(input.currentState)}`
      : 'Trạng thái hiện tại: chưa có.';

    const prompt = [
      'Bạn là bộ trích xuất yêu cầu cấu hình PC sang JSON.',
      'Chỉ điền những trường ĐƯỢC NÊU RÕ hoặc SUY RA CHẮC CHẮN từ câu của người dùng. KHÔNG tự bịa giá trị mặc định. KHÔNG đổi workloadId nếu người dùng chỉ nhắc tới độ phân giải màn hình hoặc linh kiện lẻ.',
      `Danh sách workloadId hợp lệ:\n${workloadsDoc}`,
      stateDoc,
      'Các trường JSON tùy chọn: budgetVnd (số nguyên VND, 5000000–200000000), workloadId, objectivePolicy (BEST_BALANCED|BEST_PERFORMANCE|BEST_VALUE|MIN_NOISE|MAX_UPGRADEABILITY), useIgpu (boolean), needsMonitor (boolean), includeAddons (HDD|CASE_FAN|EXPANSION_CARD)[], includePeripherals (MONITOR|KEYBOARD|MOUSE|AUDIO)[], experienceFilters { minMonitorResolution (FHD|2K|4K), minMonitorRefreshHz, minMonitorSrgb, preferIps, preferOled, preferErgonomicMouse, preferQuiet }, preferredBrand (Intel|AMD|...), colorTheme (BLACK|WHITE|SILVER|ANY).',
      `Câu người dùng: """${sanitizedMessage}"""`,
    ].join('\n\n');

    try {
      const resp = await this.callWithResilience({
        model: this.model,
        contents: prompt,
        config: { responseMimeType: 'application/json' },
      });
      const parsed = ParsedIntentSchema.safeParse(JSON.parse(resp.text ?? '{}'));
      if (!parsed.success) return null;

      const out: ParsedIntentResult = { ...parsed.data };
      if (out.workloadId && !input.workloads.some((w) => w.id === out.workloadId)) {
        delete out.workloadId;
      }
      const hasAnyField = Object.values(out).some((v) =>
        Array.isArray(v) ? v.length > 0 : v !== undefined,
      );
      return hasAnyField ? out : null;
    } catch {
      return null;
    }
  }
}
