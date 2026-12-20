import type { ComponentCategory } from '../contracts/index.js';

export interface BenchmarkResolution {
  benchmarkScore: number | null;
  benchmarkSource: string | null;
  benchmarkVersion: string | null;
  isEstimated: boolean;
  estimationMethod: string | null;
  referenceComponentId: string | null;
  igpuBenchmarkScore?: number | null;
}

export interface BenchmarkPeer {
  id?: string;
  externalSku?: string | null;
  name: string;
  category: ComponentCategory;
  priceVnd: number;
  benchmarkScore: number | null;
  isEstimated: boolean;
}

export interface BenchmarkResolveInput {
  name: string;
  category: ComponentCategory;
  priceVnd: number;
  hasIntegratedGpu?: boolean | null;
}

interface VerifiedBenchmarkEntry {
  key: string;
  pattern: RegExp;
  score: number;
  igpuScore?: number;
}

const BENCHMARK_VERSION = '2026-10';
const VERIFIED_SOURCE = 'Internal Verified Benchmark Table';
const ESTIMATED_SOURCE = 'System Auto Estimation';

// Aligned strictly to system baseline (i5-12400F = 12000, RTX 3060 = 8800).
// Ordered from MOST specific model patterns to base model patterns.
const VERIFIED_CPU_BENCHMARKS: VerifiedBenchmarkEntry[] = [
  // Intel Core 14th / 13th / 12th Gen
  { key: 'CPU-INT-14700K', pattern: /\b14700KF\b/i, score: 29500 },
  { key: 'CPU-INT-14700K', pattern: /\b14700K\b/i, score: 29500, igpuScore: 2400 },
  { key: 'CPU-INT-13700K', pattern: /\b13700KF\b/i, score: 26500 },
  { key: 'CPU-INT-13700K', pattern: /\b13700K\b/i, score: 26500, igpuScore: 2400 },
  { key: 'CPU-INT-14600K', pattern: /\b14600KF\b/i, score: 22400 },
  { key: 'CPU-INT-14600K', pattern: /\b14600K\b/i, score: 22400, igpuScore: 2400 },
  { key: 'CPU-INT-13600K', pattern: /\b13600KF\b/i, score: 21200 },
  { key: 'CPU-INT-13600K', pattern: /\b13600K\b/i, score: 21200, igpuScore: 2400 },
  { key: 'CPU-INT-12600K', pattern: /\b12600KF\b/i, score: 15400 },
  { key: 'CPU-INT-12600K', pattern: /\b12600K\b/i, score: 15400, igpuScore: 2400 },
  { key: 'CPU-INT-13500', pattern: /\b13500\b/i, score: 18600, igpuScore: 2400 },
  { key: 'CPU-INT-14400F', pattern: /\b14400F\b/i, score: 16400 },
  { key: 'CPU-INT-14400', pattern: /\b14400\b/i, score: 16400, igpuScore: 2200 },
  { key: 'CPU-INT-13400F', pattern: /\b13400F\b/i, score: 15800 },
  { key: 'CPU-INT-13400', pattern: /\b13400\b/i, score: 15800, igpuScore: 2200 },
  { key: 'CPU-INT-12400F', pattern: /\b12400F\b/i, score: 12000 },
  { key: 'CPU-INT-12400', pattern: /\b12400\b/i, score: 12100, igpuScore: 2200 },
  { key: 'CPU-INT-14100F', pattern: /\b14100F\b/i, score: 10400 },
  { key: 'CPU-INT-14100', pattern: /\b14100\b/i, score: 10400, igpuScore: 2000 },
  { key: 'CPU-INT-13100F', pattern: /\b13100F\b/i, score: 9800 },
  { key: 'CPU-INT-13100', pattern: /\b13100\b/i, score: 9800, igpuScore: 2000 },
  { key: 'CPU-INT-12100F', pattern: /\b12100F\b/i, score: 9200 },
  { key: 'CPU-INT-12100', pattern: /\b12100\b/i, score: 9200, igpuScore: 2000 },
  // AMD Ryzen 9000 / 8000 / 7000 / 5000
  { key: 'CPU-AMD-9700X', pattern: /\b9700X\b/i, score: 23200, igpuScore: 2000 },
  { key: 'CPU-AMD-7800X3D', pattern: /\b7800X3D\b/i, score: 23800, igpuScore: 2000 },
  { key: 'CPU-AMD-7700X', pattern: /\b7700X\b/i, score: 22400, igpuScore: 2000 },
  { key: 'CPU-AMD-7700', pattern: /\b7700\b/i, score: 21500, igpuScore: 2000 },
  { key: 'CPU-AMD-8600G', pattern: /\b8600G\b/i, score: 16200, igpuScore: 4600 },
  { key: 'CPU-AMD-7600X', pattern: /\b7600X\b/i, score: 17600, igpuScore: 2000 },
  { key: 'CPU-AMD-7600', pattern: /\b7600\b/i, score: 16900, igpuScore: 2000 },
  { key: 'CPU-AMD-7500F', pattern: /\b7500F\b/i, score: 16400 },
  { key: 'CPU-AMD-5700X', pattern: /\b5700X\b/i, score: 15600 },
  { key: 'CPU-AMD-5600G', pattern: /\b5600G\b/i, score: 11200, igpuScore: 3200 },
  { key: 'CPU-AMD-5600X', pattern: /\b5600X\b/i, score: 12100 },
  { key: 'CPU-AMD-5600', pattern: /\b5600\b/i, score: 11600 },
  { key: 'CPU-AMD-5500', pattern: /\b5500\b/i, score: 10600 },
];

const VERIFIED_GPU_BENCHMARKS: VerifiedBenchmarkEntry[] = [
  // NVIDIA RTX 50 / 40 / 30 (most specific variants first)
  { key: 'GPU-NV-5070', pattern: /\bRTX\s*5070\b/i, score: 18800 },
  { key: 'GPU-NV-5060', pattern: /\bRTX\s*5060\b/i, score: 12800 },
  { key: 'GPU-NV-4080S', pattern: /\bRTX\s*4080\s*SUPER\b/i, score: 22600 },
  { key: 'GPU-NV-4080', pattern: /\bRTX\s*4080\b/i, score: 21800 },
  { key: 'GPU-NV-4070TIS', pattern: /\bRTX\s*4070\s*TI\s*SUPER\b/i, score: 19800 },
  { key: 'GPU-NV-4070TI', pattern: /\bRTX\s*4070\s*TI\b/i, score: 18600 },
  { key: 'GPU-NV-4070S', pattern: /\bRTX\s*4070\s*SUPER\b/i, score: 17900 },
  { key: 'GPU-NV-4070', pattern: /\bRTX\s*4070\b/i, score: 15400 },
  { key: 'GPU-NV-4060TI', pattern: /\bRTX\s*4060\s*TI\b/i, score: 13100 },
  { key: 'GPU-NV-4060', pattern: /\bRTX\s*4060\b/i, score: 10800 },
  { key: 'GPU-NV-3070', pattern: /\bRTX\s*3070\b/i, score: 12400 },
  { key: 'GPU-NV-3060TI', pattern: /\bRTX\s*3060\s*TI\b/i, score: 10400 },
  { key: 'GPU-NV-3060', pattern: /\bRTX\s*3060\b/i, score: 8800 },
  { key: 'GPU-NV-3050', pattern: /\bRTX\s*3050\b/i, score: 6200 },
  // AMD Radeon RX 7000 / 6000
  { key: 'GPU-AMD-7900XT', pattern: /\bRX\s*7900\s*XT\b/i, score: 20500 },
  { key: 'GPU-AMD-7800XT', pattern: /\bRX\s*7800\s*XT\b/i, score: 16800 },
  { key: 'GPU-AMD-7700XT', pattern: /\bRX\s*7700\s*XT\b/i, score: 14600 },
  { key: 'GPU-AMD-7600', pattern: /\bRX\s*7600\b/i, score: 9600 },
  { key: 'GPU-AMD-6700XT', pattern: /\bRX\s*6700\s*XT\b/i, score: 11800 },
  { key: 'GPU-AMD-6650XT', pattern: /\bRX\s*6650\s*XT\b/i, score: 8900 },
  { key: 'GPU-AMD-6600', pattern: /\bRX\s*6600\b/i, score: 7900 },
];

const VARIANT_SCALERS: Array<{ suffix: string; pattern: RegExp; multiplier: number; label: string }> = [
  { suffix: 'XTX', pattern: /\bXTX\b/i, multiplier: 1.22, label: '+22%' },
  { suffix: 'TI', pattern: /\bTI\b/i, multiplier: 1.18, label: '+18%' },
  { suffix: 'SUPER', pattern: /\bSUPER\b/i, multiplier: 1.14, label: '+14%' },
  { suffix: 'XT', pattern: /\bXT\b/i, multiplier: 1.14, label: '+14%' },
  { suffix: 'K', pattern: /\b\d{4,5}KF?\b/i, multiplier: 1.1, label: '+10%' },
  { suffix: 'X', pattern: /\b\d{4}X\b/i, multiplier: 1.05, label: '+5%' },
];

function emptyResolution(): BenchmarkResolution {
  return {
    benchmarkScore: null,
    benchmarkSource: null,
    benchmarkVersion: null,
    isEstimated: false,
    estimationMethod: null,
    referenceComponentId: null,
  };
}

function roundToHundred(value: number): number {
  return Math.max(100, Math.round(value / 100) * 100);
}

function normalizeModelText(name: string): string {
  return name
    .replace(/\((.*?)\)/g, ' $1 ')
    .replace(/\b(asus|msi|gigabyte|asrock|sapphire|zotac|galax|palit|colorful|dual|ventus|aero|tuf|rog|prime|challenger|pulse|oc|black|white|trắng|đen|rgb|argb)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function hasExtraVariantToken(text: string): { suffix: string; multiplier: number; label: string } | null {
  for (const v of VARIANT_SCALERS) {
    if (v.pattern.test(text)) return v;
  }
  return null;
}

// Implements: BR-004 (Pure Domain Service — 0% Prisma/Express imports)
export class BenchmarkResolverService {
  resolve(input: BenchmarkResolveInput, peers: BenchmarkPeer[] = []): BenchmarkResolution {
    if (input.category !== 'CPU' && input.category !== 'GPU') {
      return emptyResolution();
    }

    const normalized = normalizeModelText(input.name);
    const table = input.category === 'CPU' ? VERIFIED_CPU_BENCHMARKS : VERIFIED_GPU_BENCHMARKS;

    // Layer 1: Exact canonical model match (Verified) — avoid treating e.g. "RTX 5070 SUPER" as base "RTX 5070"
    for (const entry of table) {
      if (entry.pattern.test(normalized)) {
        const remainder = normalized.replace(entry.pattern, ' ');
        const extraVariant = hasExtraVariantToken(remainder);
        if (extraVariant && input.category === 'GPU') {
          // Layer 2a: Base GPU + uncataloged suffix variant (e.g. RTX 5060 Ti, RTX 5070 SUPER)
          return {
            benchmarkScore: roundToHundred(entry.score * extraVariant.multiplier),
            benchmarkSource: ESTIMATED_SOURCE,
            benchmarkVersion: BENCHMARK_VERSION,
            isEstimated: true,
            estimationMethod: `Ước lượng theo dòng ${entry.key} (${extraVariant.suffix} ${extraVariant.label})`,
            referenceComponentId: entry.key,
          };
        }

        const igpuScore =
          input.category === 'CPU' && input.hasIntegratedGpu !== false
            ? (entry.igpuScore ?? null)
            : null;

        return {
          benchmarkScore: entry.score,
          benchmarkSource: VERIFIED_SOURCE,
          benchmarkVersion: BENCHMARK_VERSION,
          isEstimated: false,
          estimationMethod: null,
          referenceComponentId: null,
          ...(input.category === 'CPU' ? { igpuBenchmarkScore: igpuScore } : {}),
        };
      }
    }

    // Layer 2b: Price-tier linear interpolation using verified peers of the same category
    const verifiedPeers = peers
      .filter(
        (p) =>
          p.category === input.category &&
          !p.isEstimated &&
          p.benchmarkScore !== null &&
          p.benchmarkScore > 0 &&
          p.priceVnd > 0,
      )
      .sort((a, b) => a.priceVnd - b.priceVnd);

    if (verifiedPeers.length > 0 && input.priceVnd > 0) {
      const targetPrice = input.priceVnd;
      let lower = verifiedPeers[0]!;
      let upper = verifiedPeers[verifiedPeers.length - 1]!;
      let estimatedScore: number;
      let refPeer: BenchmarkPeer;

      if (targetPrice <= lower.priceVnd) {
        const ratio = Math.max(0.5, targetPrice / lower.priceVnd);
        estimatedScore = lower.benchmarkScore! * ratio;
        refPeer = lower;
      } else if (targetPrice >= upper.priceVnd) {
        const ratio = Math.min(1.4, targetPrice / upper.priceVnd);
        estimatedScore = upper.benchmarkScore! * ratio;
        refPeer = upper;
      } else {
        for (let i = 0; i < verifiedPeers.length - 1; i++) {
          const curr = verifiedPeers[i]!;
          const next = verifiedPeers[i + 1]!;
          if (targetPrice >= curr.priceVnd && targetPrice <= next.priceVnd) {
            lower = curr;
            upper = next;
            break;
          }
        }
        const span = Math.max(1, upper.priceVnd - lower.priceVnd);
        const t = (targetPrice - lower.priceVnd) / span;
        estimatedScore = lower.benchmarkScore! + t * (upper.benchmarkScore! - lower.benchmarkScore!);
        refPeer = t <= 0.5 ? lower : upper;
      }

      return {
        benchmarkScore: roundToHundred(estimatedScore),
        benchmarkSource: ESTIMATED_SOURCE,
        benchmarkVersion: BENCHMARK_VERSION,
        isEstimated: true,
        estimationMethod: 'Ước lượng tự động theo phân khúc giá cùng nhóm',
        referenceComponentId: refPeer.externalSku ?? refPeer.id ?? null,
      };
    }

    // Layer 3: Safe null fallback (Solver skips candidate cleanly per BR-004)
    return emptyResolution();
  }
}
