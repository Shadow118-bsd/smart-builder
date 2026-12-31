import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import { env } from '../../../shared/infrastructure/env.js';
import { logger } from '../../../shared/infrastructure/logger.js';
import type { ComponentCategory } from '../contracts/index.js';

export const ExtractedSpecSchema = z.object({
  socket: z.string().nullable().default(null),
  tdpWatts: z.number().int().positive().nullable().default(null),
  ramType: z.string().nullable().default(null),
  ramSlots: z.number().int().positive().nullable().default(null),
  ramSticks: z.number().int().positive().nullable().default(null),
  ramCapacityGb: z.number().int().positive().nullable().default(null),
  ramSpeedMhz: z.number().int().positive().nullable().default(null),
  casLatency: z.number().int().positive().nullable().default(null),
  isEcc: z.boolean().nullable().default(null),
  formFactor: z.string().nullable().default(null),
  psuWattage: z.number().int().positive().nullable().default(null),
  psuEfficiency: z.string().nullable().default(null),
  pcie8PinCount: z.number().int().min(0).nullable().default(null),
  has12vhpwr: z.boolean().nullable().default(null),
  eps8PinCount: z.number().int().min(0).nullable().default(null),
  gpuLengthMm: z.number().int().positive().nullable().default(null),
  maxGpuLengthMm: z.number().int().positive().nullable().default(null),
  vramGb: z.number().int().positive().nullable().default(null),
  coolerType: z.string().nullable().default(null),
  coolerHeightMm: z.number().int().positive().nullable().default(null),
  maxCoolerHeightMm: z.number().int().positive().nullable().default(null),
  radiatorSizeMm: z.number().int().positive().nullable().default(null),
  ssdCapacityGb: z.number().int().positive().nullable().default(null),
  ssdInterface: z.string().nullable().default(null),
  hasIntegratedGpu: z.boolean().nullable().default(null),
  igpuBenchmarkScore: z.number().int().min(0).nullable().default(null),
  driveBays35: z.number().int().min(0).nullable().default(null),
  maxFans120mm: z.number().int().min(0).nullable().default(null),
  availablePcieSlots: z.number().int().min(0).nullable().default(null),
  hasIntegratedWifi: z.boolean().nullable().default(null),
  hddCapacityGb: z.number().int().positive().nullable().default(null),
  fanSizeMm: z.number().int().positive().nullable().default(null),
  expansionType: z.string().nullable().default(null),
  screenSizeInch: z.number().positive().nullable().default(null),
  resolution: z.string().nullable().default(null),
  refreshRateHz: z.number().int().positive().nullable().default(null),
  panelType: z.string().nullable().default(null),
  srgbCoverage: z.number().int().min(0).max(100).nullable().default(null),
  specVerified: z.literal(false).default(false),
});

export type ExtractedSpec = z.infer<typeof ExtractedSpecSchema>;

export type SpecLlmGenerateFn = (prompt: string, signal: AbortSignal) => Promise<string>;

const SPEC_EXTRACTOR_TIMEOUT_MS = 8_000;

function parseCapacityToGb(rawNum: string, unit: string): number {
  const num = Number(rawNum);
  return unit.toUpperCase() === 'TB' ? num * 1000 : num;
}

function emptyExtractedSpec(): ExtractedSpec {
  return {
    socket: null,
    tdpWatts: null,
    ramType: null,
    ramSlots: null,
    ramSticks: null,
    ramCapacityGb: null,
    ramSpeedMhz: null,
    casLatency: null,
    isEcc: null,
    formFactor: null,
    psuWattage: null,
    psuEfficiency: null,
    pcie8PinCount: null,
    has12vhpwr: null,
    eps8PinCount: null,
    gpuLengthMm: null,
    maxGpuLengthMm: null,
    vramGb: null,
    coolerType: null,
    coolerHeightMm: null,
    maxCoolerHeightMm: null,
    radiatorSizeMm: null,
    ssdCapacityGb: null,
    ssdInterface: null,
    hasIntegratedGpu: null,
    igpuBenchmarkScore: null,
    driveBays35: null,
    maxFans120mm: null,
    availablePcieSlots: null,
    hasIntegratedWifi: null,
    hddCapacityGb: null,
    fanSizeMm: null,
    expansionType: null,
    screenSizeInch: null,
    resolution: null,
    refreshRateHz: null,
    panelType: null,
    srgbCoverage: null,
    specVerified: false,
  };
}

// Category-aware deterministic fallback parser (REQ-AI-03)
export function deterministicExtractSpec(
  rawText: string,
  category?: ComponentCategory,
): ExtractedSpec {
  const spec = emptyExtractedSpec();
  const upper = rawText.toUpperCase();

  // Socket & RAM generation
  const socketMatch = rawText.match(/\b(LGA\s?1700|LGA\s?1851|AM5|AM4)\b/i);
  if (socketMatch?.[1]) {
    spec.socket = socketMatch[1].replace(/\s+/g, '').toUpperCase();
  }

  const ramTypeMatch = rawText.match(/\b(DDR4|DDR5)\b/i);
  if (ramTypeMatch?.[1]) {
    spec.ramType = ramTypeMatch[1].toUpperCase();
  }

  // Form factor
  const formMatch = rawText.match(/\b(mATX|Micro-ATX|MicroATX|ATX|ITX)\b/i);
  if (formMatch?.[1]) {
    const rawForm = formMatch[1].toLowerCase();
    spec.formFactor = rawForm === 'micro-atx' || rawForm === 'microatx' ? 'mATX' : formMatch[1];
  }

  // TDP (avoid conflating PSU total wattage with TDP)
  const tdpMatch = rawText.match(/\b(\d{2,3})\s?W(?:\s?TDP)?\b/i);
  if (category === 'PSU') {
    const psuWattMatch = rawText.match(/\b(\d{3,4})\s?W\b/i);
    if (psuWattMatch?.[1]) spec.psuWattage = Number(psuWattMatch[1]);
    const effMatch = rawText.match(/\b80\s*\+?\s*(TITANIUM|PLATINUM|GOLD|SILVER|BRONZE)\b/i);
    if (effMatch?.[1]) spec.psuEfficiency = effMatch[1].toUpperCase();
    if (/12VHPWR|ATX\s*3\.0|PCIE\s*5\.0/i.test(rawText)) spec.has12vhpwr = true;
    const pcieMatch = rawText.match(/(\d)\s*x?\s*(?:PCIe\s*)?8[\s-]?pin/i);
    if (pcieMatch?.[1]) spec.pcie8PinCount = Number(pcieMatch[1]);
    const epsMatch = rawText.match(/(\d)\s*x?\s*EPS\s*8[\s-]?pin/i);
    if (epsMatch?.[1]) spec.eps8PinCount = Number(epsMatch[1]);
  } else if (tdpMatch?.[1]) {
    spec.tdpWatts = Number(tdpMatch[1]);
  }

  // VRAM only for GPU or explicit VRAM/GDDR mention (prevents RAM 16GB DDR5 -> vramGb bug)
  const explicitVramMatch = rawText.match(/\b(\d{1,2})\s?GB\s*(?:GDDR\dX?|VRAM)\b/i);
  if (explicitVramMatch?.[1]) {
    spec.vramGb = Number(explicitVramMatch[1]);
  } else if (category === 'GPU') {
    const gpuGbMatch = rawText.match(/\b(\d{1,2})\s?GB\b/i);
    if (gpuGbMatch?.[1]) spec.vramGb = Number(gpuGbMatch[1]);
  }

  // GPU dimensions / connectors
  if (category === 'GPU' || !category) {
    const lengthMatch = rawText.match(/(?:length|dài|chiều dài)[^\d]{0,12}(\d{3})\s?mm/i);
    if (lengthMatch?.[1]) spec.gpuLengthMm = Number(lengthMatch[1]);
    if (/12VHPWR/i.test(rawText)) spec.has12vhpwr = true;
  }

  // CPU iGPU detection
  if (category === 'CPU' || !category) {
    if (/không\s*(?:có\s*)?(?:igpu|đồ họa tích hợp)|no\s+igpu|\b\d{4,5}F\b/i.test(rawText)) {
      spec.hasIntegratedGpu = false;
    } else if (/\b(?:igpu|uhd\s*\d+|radeon\s*\d+m|đồ họa tích hợp|integrated graphics)\b/i.test(rawText)) {
      spec.hasIntegratedGpu = true;
    }
  }

  // RAM capacity, sticks, speed, CAS latency & ECC
  if (category === 'RAM' || !category) {
    const kitMatch = rawText.match(/(\d)\s*[x×]\s*(\d{1,2})\s?GB/i);
    if (kitMatch?.[1] && kitMatch[2]) {
      spec.ramSticks = Number(kitMatch[1]);
      spec.ramCapacityGb = Number(kitMatch[1]) * Number(kitMatch[2]);
    } else if (category === 'RAM') {
      const capMatch = rawText.match(/\b(\d{1,3})\s?GB\b/i);
      if (capMatch?.[1]) spec.ramCapacityGb = Number(capMatch[1]);
    }

    const speedMatch = rawText.match(
      /(?:\bDDR[45][-\s]?|\bbus\s*)(\d{4,5})\b|\b(\d{4,5})\s*(?:MHz|MT\/s)\b/i,
    );
    const rawSpeed = speedMatch?.[1] ?? speedMatch?.[2];
    if (rawSpeed) {
      const speedVal = Number(rawSpeed);
      if (speedVal >= 1600 && speedVal <= 12000) {
        spec.ramSpeedMhz = speedVal;
      }
    }

    const clMatch =
      rawText.match(/\bCL\s*(\d{2})\b/i) ??
      (category === 'RAM' ? rawText.match(/\bC(\d{2})\b/i) : null);
    if (clMatch?.[1]) {
      const clVal = Number(clMatch[1]);
      if (clVal >= 10 && clVal <= 60) {
        spec.casLatency = clVal;
      }
    }

    if (/\bnon[\s-]?ecc\b/i.test(rawText)) {
      spec.isEcc = false;
    } else if (/\becc\b/i.test(rawText)) {
      spec.isEcc = true;
    }
  }

  // Mainboard slots & Wi-Fi
  if (category === 'MAINBOARD' || !category) {
    const ramSlotsMatch = rawText.match(/(\d)\s*(?:khe|slots?)\s*(?:RAM|DIMM)/i);
    if (ramSlotsMatch?.[1]) spec.ramSlots = Number(ramSlotsMatch[1]);
    const pcieSlotsMatch = rawText.match(/(\d)\s*(?:khe|slots?)\s*PCIe/i);
    if (pcieSlotsMatch?.[1]) spec.availablePcieSlots = Number(pcieSlotsMatch[1]);
    if (/không\s*(?:có\s*)?wi[\s-]?fi|no\s+wi[\s-]?fi/i.test(rawText)) {
      spec.hasIntegratedWifi = false;
    } else if (/\bwi[\s-]?fi(?:\s*6e?|\s*7)?\b/i.test(rawText) && category === 'MAINBOARD') {
      spec.hasIntegratedWifi = true;
    }
  }

  // Case clearances & bays/fans (R3, R6, R7, R8, R9)
  if (category === 'CASE' || !category) {
    const maxGpuMatch = rawText.match(/(?:max\s*gpu|gpu\s*tối đa|hỗ trợ\s*(?:gpu|vga|card))[^\d]{0,12}(\d{3})\s?mm/i);
    if (maxGpuMatch?.[1]) spec.maxGpuLengthMm = Number(maxGpuMatch[1]);
    const maxCoolerMatch = rawText.match(/(?:max\s*cooler|tản\s*(?:khí\s*)?tối đa)[^\d]{0,12}(\d{3})\s?mm/i);
    if (maxCoolerMatch?.[1]) spec.maxCoolerHeightMm = Number(maxCoolerMatch[1]);
    const bayMatch = rawText.match(/(\d)\s*(?:khay|bays?)\s*(?:hdd|3\.5)/i);
    if (bayMatch?.[1]) spec.driveBays35 = Number(bayMatch[1]);
    const fansMatch = rawText.match(/(?:tối đa|max)?\s*(\d{1,2})\s*(?:quạt|fans?)(?:\s*120\s*mm)?/i);
    if (fansMatch?.[1]) spec.maxFans120mm = Number(fansMatch[1]);
  }

  // Cooler type / height / radiator
  if (category === 'COOLER' || !category) {
    if (/\bAIO\b|tản nhiệt nước|liquid/i.test(rawText)) {
      spec.coolerType = 'AIO';
      const radMatch = rawText.match(/\b(120|240|280|360)\s?mm\b/i);
      if (radMatch?.[1]) spec.radiatorSizeMm = Number(radMatch[1]);
    } else if (/dual[\s-]?tower|tháp đôi/i.test(rawText)) {
      spec.coolerType = 'DUAL_TOWER';
    } else if (/single[\s-]?tower|tháp đơn/i.test(rawText)) {
      spec.coolerType = 'SINGLE_TOWER';
    }
    const heightMatch = rawText.match(/(?:height|cao|chiều cao)[^\d]{0,12}(\d{3})\s?mm/i);
    if (heightMatch?.[1]) spec.coolerHeightMm = Number(heightMatch[1]);
  }

  // SSD / HDD capacity
  if (category === 'SSD') {
    const capMatch = rawText.match(/\b(\d{1,4})\s?(TB|GB)\b/i);
    if (capMatch?.[1] && capMatch[2]) spec.ssdCapacityGb = parseCapacityToGb(capMatch[1], capMatch[2]);
    if (/NVME.*(?:GEN\s*4|PCIE\s*4)/i.test(rawText)) spec.ssdInterface = 'NVMe_PCIe4';
    else if (/NVME.*(?:GEN\s*3|PCIE\s*3)/i.test(rawText)) spec.ssdInterface = 'NVMe_PCIe3';
    else if (/SATA/i.test(rawText)) spec.ssdInterface = 'SATA';
  }
  if (category === 'HDD') {
    const capMatch = rawText.match(/\b(\d{1,4})\s?(TB|GB)\b/i);
    if (capMatch?.[1] && capMatch[2]) spec.hddCapacityGb = parseCapacityToGb(capMatch[1], capMatch[2]);
  }

  // Case Fan
  if (category === 'CASE_FAN') {
    const fanMatch = rawText.match(/\b(80|92|120|140|200)\s?mm\b/i);
    if (fanMatch?.[1]) spec.fanSizeMm = Number(fanMatch[1]);
  }

  // Expansion Card
  if (category === 'EXPANSION_CARD') {
    if (upper.includes('WIFI') || upper.includes('WI-FI')) spec.expansionType = 'WIFI_PCIE';
    else if (upper.includes('CAPTURE')) spec.expansionType = 'CAPTURE_CARD';
    else if (upper.includes('LAN') || upper.includes('ETHERNET')) spec.expansionType = 'LAN_PCIE';
  }

  // Monitor specs (Tier 3)
  if (category === 'MONITOR' || !category) {
    const inchMatch = rawText.match(/\b(\d{2}(?:\.\d)?)\s*(?:"|inch\b|in\b)/i);
    if (inchMatch?.[1]) spec.screenSizeInch = Number(inchMatch[1]);
    if (/\b4K\b|\b2160p\b|\bUHD\b/i.test(rawText)) spec.resolution = '4K';
    else if (/\b2K\b|\b1440p\b|\bQHD\b/i.test(rawText)) spec.resolution = '2K';
    else if (/\b1080p\b|\bFHD\b|Full\s*HD/i.test(rawText)) spec.resolution = '1080p';
    const hzMatch = rawText.match(/\b(\d{2,3})\s?Hz\b/i);
    if (hzMatch?.[1]) spec.refreshRateHz = Number(hzMatch[1]);
    const panelMatch = rawText.match(/\b(QD-OLED|OLED|Mini-LED|IPS|VA|TN)\b/i);
    if (panelMatch?.[1]) spec.panelType = panelMatch[1].toUpperCase();
    const srgbMatch = rawText.match(/\b(\d{2,3})\s*%\s*sRGB\b/i);
    if (srgbMatch?.[1]) spec.srgbCoverage = Math.min(100, Number(srgbMatch[1]));
  }

  return spec;
}

export class SpecExtractorService {
  constructor(
    private readonly llmGenerate?: SpecLlmGenerateFn,
    private readonly timeoutMs = SPEC_EXTRACTOR_TIMEOUT_MS,
  ) {}

  private async runDefaultLlm(prompt: string): Promise<string> {
    const ai = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
    const response = await ai.models.generateContent({
      model: env.GEMINI_MODEL,
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
      },
    });
    return response.text ?? '{}';
  }

  // Implements: REQ-AI-01, REQ-AI-03, REQ-EXT-01
  async extract(
    rawSpecText: string,
    category: ComponentCategory,
  ): Promise<{
    extracted: ExtractedSpec;
    usedLlm: boolean;
  }> {
    const hasCustomRunner = Boolean(this.llmGenerate);
    if (!hasCustomRunner && !env.GEMINI_API_KEY) {
      return { extracted: deterministicExtractSpec(rawSpecText, category), usedLlm: false };
    }

    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;

    try {
      const prompt = [
        `Extract hardware specifications for category ${category} from the text below into strict JSON.`,
        'Rules: Return null for ANY field not explicitly stated in the text. NEVER guess or invent values.',
        'Fields: socket, tdpWatts, ramType, ramSlots, ramSticks, ramCapacityGb, ramSpeedMhz, casLatency, isEcc, formFactor, psuWattage, psuEfficiency, pcie8PinCount, has12vhpwr, eps8PinCount, gpuLengthMm, maxGpuLengthMm, vramGb, coolerType, coolerHeightMm, maxCoolerHeightMm, radiatorSizeMm, ssdCapacityGb, ssdInterface, hasIntegratedGpu, igpuBenchmarkScore, driveBays35, maxFans120mm, availablePcieSlots, hasIntegratedWifi, hddCapacityGb, fanSizeMm, expansionType, screenSizeInch, resolution, refreshRateHz, panelType, srgbCoverage.',
        `Text:\n"""${rawSpecText.slice(0, 3000)}"""`,
      ].join('\n');

      const llmPromise = this.llmGenerate
        ? this.llmGenerate(prompt, controller.signal)
        : this.runDefaultLlm(prompt);

      const timeoutPromise = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(new Error('SPEC_EXTRACTOR_TIMEOUT'));
        }, this.timeoutMs);
      });

      const text = await Promise.race([llmPromise, timeoutPromise]);
      const parsedJson: unknown = JSON.parse(text);
      if (parsedJson && typeof parsedJson === 'object' && !Array.isArray(parsedJson)) {
        // Output Rail: always force specVerified = false so Admin must review
        const parsed = ExtractedSpecSchema.safeParse({
          ...(parsedJson as Record<string, unknown>),
          specVerified: false,
        });
        if (parsed.success) {
          return { extracted: parsed.data, usedLlm: true };
        }
      }
      logger.warn({ category }, 'SpecExtractor LLM output failed schema validation; using fallback');
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'UNKNOWN_ERROR';
      logger.warn({ category, reason }, 'SpecExtractor LLM failed; falling back to deterministic parser');
    } finally {
      if (timer) clearTimeout(timer);
    }

    return { extracted: deterministicExtractSpec(rawSpecText, category), usedLlm: false };
  }
}
