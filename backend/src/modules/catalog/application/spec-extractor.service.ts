import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import { env } from '../../../shared/infrastructure/env.js';
import type { ComponentCategory } from '../contracts/index.js';

export const ExtractedSpecSchema = z.object({
  socket: z.string().nullable().default(null),
  tdpWatts: z.number().int().positive().nullable().default(null),
  ramType: z.string().nullable().default(null),
  ramSlots: z.number().int().positive().nullable().default(null),
  ramSticks: z.number().int().positive().nullable().default(null),
  ramCapacityGb: z.number().int().positive().nullable().default(null),
  formFactor: z.string().nullable().default(null),
  psuWattage: z.number().int().positive().nullable().default(null),
  gpuLengthMm: z.number().int().positive().nullable().default(null),
  maxGpuLengthMm: z.number().int().positive().nullable().default(null),
  vramGb: z.number().int().positive().nullable().default(null),
  coolerHeightMm: z.number().int().positive().nullable().default(null),
  maxCoolerHeightMm: z.number().int().positive().nullable().default(null),
  radiatorSizeMm: z.number().int().positive().nullable().default(null),
  ssdCapacityGb: z.number().int().positive().nullable().default(null),
  specVerified: z.literal(false).default(false),
});

export type ExtractedSpec = z.infer<typeof ExtractedSpecSchema>;

export function deterministicExtractSpec(rawText: string): ExtractedSpec {
  const socketMatch = rawText.match(/\b(LGA\s?1700|LGA\s?1851|AM5|AM4)\b/i);
  const tdpMatch = rawText.match(/\b(\d{2,3})\s?W(?:\s?TDP)?\b/i);
  const ramTypeMatch = rawText.match(/\b(DDR4|DDR5)\b/i);
  const formMatch = rawText.match(/\b(ATX|mATX|Micro-ATX|ITX)\b/i);
  const vramMatch = rawText.match(/\b(\d{1,2})\s?GB\s?(?:GDDR|VRAM)?\b/i);
  const lengthMatch = rawText.match(/(?:length|dài|gpu)[^\d]{0,12}(\d{3})\s?mm/i);
  const heightMatch = rawText.match(/(?:height|cao|cooler)[^\d]{0,12}(\d{3})\s?mm/i);

  const normalizedForm = formMatch?.[1]?.toLowerCase() === 'micro-atx' ? 'mATX' : formMatch?.[1] ?? null;

  return {
    socket: socketMatch?.[1]?.replace(/\s+/g, '').toUpperCase() ?? null,
    tdpWatts: tdpMatch?.[1] ? Number(tdpMatch[1]) : null,
    ramType: ramTypeMatch?.[1]?.toUpperCase() ?? null,
    ramSlots: null,
    ramSticks: null,
    ramCapacityGb: null,
    formFactor: normalizedForm,
    psuWattage: null,
    gpuLengthMm: lengthMatch?.[1] ? Number(lengthMatch[1]) : null,
    maxGpuLengthMm: null,
    vramGb: vramMatch?.[1] ? Number(vramMatch[1]) : null,
    coolerHeightMm: heightMatch?.[1] ? Number(heightMatch[1]) : null,
    maxCoolerHeightMm: null,
    radiatorSizeMm: null,
    ssdCapacityGb: null,
    specVerified: false,
  };
}

export class SpecExtractorService {
  async extract(rawSpecText: string, category: ComponentCategory): Promise<{
    extracted: ExtractedSpec;
    usedLlm: boolean;
  }> {
    if (!env.GEMINI_API_KEY) {
      return { extracted: deterministicExtractSpec(rawSpecText), usedLlm: false };
    }

    try {
      const ai = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
      const prompt = [
        `Extract hardware specifications for category ${category} from the text below into strict JSON.`,
        'Rules: Return null for ANY field not explicitly stated in the text. NEVER guess or invent values.',
        'Fields: socket, tdpWatts, ramType, ramSlots, ramSticks, ramCapacityGb, formFactor, psuWattage, gpuLengthMm, maxGpuLengthMm, vramGb, coolerHeightMm, maxCoolerHeightMm, radiatorSizeMm, ssdCapacityGb.',
        `Text:\n"""${rawSpecText.slice(0, 3000)}"""`,
      ].join('\n');

      const response = await ai.models.generateContent({
        model: env.GEMINI_MODEL,
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
        },
      });

      const text = response.text ?? '{}';
      const parsed = ExtractedSpecSchema.safeParse({ ...JSON.parse(text), specVerified: false });
      if (parsed.success) {
        return { extracted: parsed.data, usedLlm: true };
      }
    } catch {
      // Safe fallback to deterministic regex parser
    }

    return { extracted: deterministicExtractSpec(rawSpecText), usedLlm: false };
  }
}
