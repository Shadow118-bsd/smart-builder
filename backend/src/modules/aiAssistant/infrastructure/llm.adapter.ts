import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import { env } from '../../../shared/infrastructure/env.js';
import { TOOL_REGISTRY } from '../domain/tool-registry.js';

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

export class GeminiLlmAdapter implements LlmPlannerPort {
  async planNextStep(input: {
    userMessage: string;
    activeBuildId?: string;
    toolObservations: Array<{ tool: string; data: unknown }>;
    stepIndex: number;
  }): Promise<PlannerDecision> {
    if (!env.GEMINI_API_KEY) {
      if (input.stepIndex === 0 && input.activeBuildId) {
        return {
          type: 'CALL_TOOL',
          toolName: 'getBuildEvaluation',
          args: { buildId: input.activeBuildId },
        };
      }
      return { type: 'FINISH' };
    }

    const ai = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
    const toolsDoc = Object.values(TOOL_REGISTRY)
      .map((t) => `- ${t.name} [${t.tier}]: ${t.description}`)
      .join('\n');

    const prompt = [
      'Bạn là Planner cho Smart PC Builder. Chỉ chọn 1 tool từ allowlist hoặc FINISH nếu đã đủ dữ liệu.',
      'KHÔNG tự đoán tương thích hoặc giá, phải dùng dữ liệu từ tool.',
      `activeBuildId: ${input.activeBuildId ?? 'null'}`,
      `Allowlist Tools:\n${toolsDoc}`,
      `Quan sát từ các bước trước:\n${JSON.stringify(input.toolObservations).slice(0, 3500)}`,
      `Câu hỏi người dùng: """${input.userMessage.slice(0, 1000)}"""`,
      'Trả về JSON đúng 1 trong 2 dạng: {"type":"CALL_TOOL","toolName":"...","args":{...}} hoặc {"type":"FINISH"}.',
    ].join('\n\n');

    try {
      const resp = await ai.models.generateContent({
        model: env.GEMINI_MODEL,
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
    if (!env.GEMINI_API_KEY) {
      if (input.toolObservations.length === 0) {
        return 'Bạn hãy chọn một cấu hình hoặc nhập nhu cầu ở Wizard để tôi kiểm tra và tư vấn chi tiết dựa trên dữ liệu kho.';
      }
      return 'Tôi đã đối chiếu thông số và điểm số thực tế từ kho linh kiện cho cấu hình hiện tại. Bạn có thể xem chi tiết đề xuất bên dưới và bấm xác nhận nếu muốn áp dụng.';
    }

    const ai = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
    const prompt = [
      'Tổng hợp câu trả lời ngắn gọn bằng tiếng Việt tự nhiên cho người mua PC, bám sát 100% dữ liệu thật bên dưới.',
      'Tuyệt đối không lộ tên biến nội bộ, enum hoặc mã HTTP.',
      `Câu hỏi: """${input.userMessage.slice(0, 1000)}"""`,
      `Dữ liệu tool:\n${JSON.stringify(input.toolObservations).slice(0, 4500)}`,
    ].join('\n\n');

    try {
      const resp = await ai.models.generateContent({
        model: env.GEMINI_MODEL,
        contents: prompt,
      });
      if (resp.text?.trim()) return resp.text.trim();
    } catch {
      // Safe fallback
    }
    return 'Tôi đã kiểm tra xong dữ liệu thực tế cho cấu hình của bạn. Xem chi tiết bên dưới.';
  }
}
