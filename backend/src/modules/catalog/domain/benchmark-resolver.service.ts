import type {
  ComponentCategory,
  HardwareBenchmarkProfileDto,
} from '../contracts/index.js';

export interface BenchmarkResolution {
  benchmarkScore: number | null;
  benchmarkSource: string | null;
  benchmarkVersion: string | null;
  benchmarkProfile?: HardwareBenchmarkProfileDto | null;
  isEstimated: boolean;
  estimationMethod: string | null;
  referenceComponentId: string | null;
  igpuBenchmarkScore?: number | null;
}

export interface BenchmarkPeer {
  id?: string;
  externalSku?: string | null;
  name: string;
  brand?: string | null;
  category: ComponentCategory;
  priceVnd: number;
  vramGb?: number | null;
  tdpWatts?: number | null;
  benchmarkScore: number | null;
  benchmarkProfile?: HardwareBenchmarkProfileDto | null;
  isEstimated: boolean;
}

export interface BenchmarkResolveInput {
  name: string;
  brand?: string | null;
  category: ComponentCategory;
  priceVnd: number;
  vramGb?: number | null;
  tdpWatts?: number | null;
  hasIntegratedGpu?: boolean | null;
  overrideProfile?: HardwareBenchmarkProfileDto | null;
}

interface VerifiedBenchmarkEntry {
  key: string;
  pattern: RegExp;
  score: number;
  igpuScore?: number;
  profile: Omit<HardwareBenchmarkProfileDto, 'confidence' | 'sourceSummary'>;
}

const BENCHMARK_VERSION = '2026-12';
const VERIFIED_SOURCE = 'Internal Verified Benchmark Table';
const ESTIMATED_SOURCE = 'System Auto Estimation';
const BASELINE_CPU_BENCH = 12000;
const BASELINE_GPU_BENCH = 8800;

// Aligned strictly to system baseline (i5-12400F = 12000 / index 50, RTX 3060 = 8800 / index 50).
// Ordered from MOST specific model patterns to base model patterns.
const VERIFIED_CPU_BENCHMARKS: VerifiedBenchmarkEntry[] = [
  // Intel Core 14th / 13th / 12th Gen
  {
    key: 'CPU-INT-14700K',
    pattern: /\b14700KF\b/i,
    score: 29500,
    profile: { singleCoreIndex: 72, multiCoreIndex: 126 },
  },
  {
    key: 'CPU-INT-14700K',
    pattern: /\b14700K\b/i,
    score: 29500,
    igpuScore: 2400,
    profile: { singleCoreIndex: 72, multiCoreIndex: 126, igpuIndex: 13.6 },
  },
  {
    key: 'CPU-INT-13700K',
    pattern: /\b13700KF\b/i,
    score: 26500,
    profile: { singleCoreIndex: 69, multiCoreIndex: 112 },
  },
  {
    key: 'CPU-INT-13700K',
    pattern: /\b13700K\b/i,
    score: 26500,
    igpuScore: 2400,
    profile: { singleCoreIndex: 69, multiCoreIndex: 112, igpuIndex: 13.6 },
  },
  {
    key: 'CPU-INT-14600K',
    pattern: /\b14600KF\b/i,
    score: 22400,
    profile: { singleCoreIndex: 66, multiCoreIndex: 102 },
  },
  {
    key: 'CPU-INT-14600K',
    pattern: /\b14600K\b/i,
    score: 22400,
    igpuScore: 2400,
    profile: { singleCoreIndex: 66, multiCoreIndex: 102, igpuIndex: 13.6 },
  },
  {
    key: 'CPU-INT-13600K',
    pattern: /\b13600KF\b/i,
    score: 21200,
    profile: { singleCoreIndex: 64, multiCoreIndex: 96 },
  },
  {
    key: 'CPU-INT-13600K',
    pattern: /\b13600K\b/i,
    score: 21200,
    igpuScore: 2400,
    profile: { singleCoreIndex: 64, multiCoreIndex: 96, igpuIndex: 13.6 },
  },
  {
    key: 'CPU-INT-12600K',
    pattern: /\b12600KF\b/i,
    score: 15400,
    profile: { singleCoreIndex: 56, multiCoreIndex: 66 },
  },
  {
    key: 'CPU-INT-12600K',
    pattern: /\b12600K\b/i,
    score: 15400,
    igpuScore: 2400,
    profile: { singleCoreIndex: 56, multiCoreIndex: 66, igpuIndex: 13.6 },
  },
  {
    key: 'CPU-INT-13500',
    pattern: /\b13500\b/i,
    score: 18600,
    igpuScore: 2400,
    profile: { singleCoreIndex: 57, multiCoreIndex: 82, igpuIndex: 13.6 },
  },
  {
    key: 'CPU-INT-14400F',
    pattern: /\b14400F\b/i,
    score: 16400,
    profile: { singleCoreIndex: 55, multiCoreIndex: 72 },
  },
  {
    key: 'CPU-INT-14400',
    pattern: /\b14400\b/i,
    score: 16400,
    igpuScore: 2200,
    profile: { singleCoreIndex: 55, multiCoreIndex: 72, igpuIndex: 12.5 },
  },
  {
    key: 'CPU-INT-13400F',
    pattern: /\b13400F\b/i,
    score: 15800,
    profile: { singleCoreIndex: 54, multiCoreIndex: 69 },
  },
  {
    key: 'CPU-INT-13400',
    pattern: /\b13400\b/i,
    score: 15800,
    igpuScore: 2200,
    profile: { singleCoreIndex: 54, multiCoreIndex: 69, igpuIndex: 12.5 },
  },
  {
    key: 'CPU-INT-12400F',
    pattern: /\b12400F\b/i,
    score: 12000,
    profile: { singleCoreIndex: 50, multiCoreIndex: 50 },
  },
  {
    key: 'CPU-INT-12400',
    pattern: /\b12400\b/i,
    score: 12100,
    igpuScore: 2200,
    profile: { singleCoreIndex: 50, multiCoreIndex: 51, igpuIndex: 12.5 },
  },
  {
    key: 'CPU-INT-14100F',
    pattern: /\b14100F\b/i,
    score: 10400,
    profile: { singleCoreIndex: 50, multiCoreIndex: 41 },
  },
  {
    key: 'CPU-INT-14100',
    pattern: /\b14100\b/i,
    score: 10400,
    igpuScore: 2000,
    profile: { singleCoreIndex: 50, multiCoreIndex: 41, igpuIndex: 11.4 },
  },
  {
    key: 'CPU-INT-13100F',
    pattern: /\b13100F\b/i,
    score: 9800,
    profile: { singleCoreIndex: 48, multiCoreIndex: 38 },
  },
  {
    key: 'CPU-INT-13100',
    pattern: /\b13100\b/i,
    score: 9800,
    igpuScore: 2000,
    profile: { singleCoreIndex: 48, multiCoreIndex: 38, igpuIndex: 11.4 },
  },
  {
    key: 'CPU-INT-12100F',
    pattern: /\b12100F\b/i,
    score: 9200,
    profile: { singleCoreIndex: 46, multiCoreIndex: 35 },
  },
  {
    key: 'CPU-INT-12100',
    pattern: /\b12100\b/i,
    score: 9200,
    igpuScore: 2000,
    profile: { singleCoreIndex: 46, multiCoreIndex: 35, igpuIndex: 11.4 },
  },
  // AMD Ryzen 9000 / 8000 / 7000 / 5000
  {
    key: 'CPU-AMD-9700X',
    pattern: /\b9700X\b/i,
    score: 23200,
    igpuScore: 2000,
    profile: { singleCoreIndex: 73, multiCoreIndex: 98, igpuIndex: 11.4 },
  },
  {
    key: 'CPU-AMD-7800X3D',
    pattern: /\b7800X3D\b/i,
    score: 23800,
    igpuScore: 2000,
    profile: { singleCoreIndex: 78, multiCoreIndex: 92, igpuIndex: 11.4 },
  },
  {
    key: 'CPU-AMD-7700X',
    pattern: /\b7700X\b/i,
    score: 22400,
    igpuScore: 2000,
    profile: { singleCoreIndex: 66, multiCoreIndex: 96, igpuIndex: 11.4 },
  },
  {
    key: 'CPU-AMD-7700',
    pattern: /\b7700\b/i,
    score: 21500,
    igpuScore: 2000,
    profile: { singleCoreIndex: 63, multiCoreIndex: 92, igpuIndex: 11.4 },
  },
  {
    key: 'CPU-AMD-8600G',
    pattern: /\b8600G\b/i,
    score: 16200,
    igpuScore: 4600,
    profile: { singleCoreIndex: 57, multiCoreIndex: 65, igpuIndex: 26.1 },
  },
  {
    key: 'CPU-AMD-7600X',
    pattern: /\b7600X\b/i,
    score: 17600,
    igpuScore: 2000,
    profile: { singleCoreIndex: 63, multiCoreIndex: 71, igpuIndex: 11.4 },
  },
  {
    key: 'CPU-AMD-7600',
    pattern: /\b7600\b/i,
    score: 16900,
    igpuScore: 2000,
    profile: { singleCoreIndex: 61, multiCoreIndex: 68, igpuIndex: 11.4 },
  },
  {
    key: 'CPU-AMD-7500F',
    pattern: /\b7500F\b/i,
    score: 16400,
    profile: { singleCoreIndex: 60, multiCoreIndex: 66 },
  },
  {
    key: 'CPU-AMD-5700X',
    pattern: /\b5700X\b/i,
    score: 15600,
    profile: { singleCoreIndex: 49, multiCoreIndex: 66 },
  },
  {
    key: 'CPU-AMD-5600G',
    pattern: /\b5600G\b/i,
    score: 11200,
    igpuScore: 3200,
    profile: { singleCoreIndex: 46, multiCoreIndex: 46, igpuIndex: 18.2 },
  },
  {
    key: 'CPU-AMD-5600X',
    pattern: /\b5600X\b/i,
    score: 12100,
    profile: { singleCoreIndex: 50, multiCoreIndex: 50 },
  },
  {
    key: 'CPU-AMD-5600',
    pattern: /\b5600\b/i,
    score: 11600,
    profile: { singleCoreIndex: 48, multiCoreIndex: 48 },
  },
  {
    key: 'CPU-AMD-5500',
    pattern: /\b5500\b/i,
    score: 10600,
    profile: { singleCoreIndex: 44, multiCoreIndex: 44 },
  },
];

const VERIFIED_GPU_BENCHMARKS: VerifiedBenchmarkEntry[] = [
  // NVIDIA RTX 50 / 40 / 30 (most specific variants first)
  {
    key: 'GPU-NV-5070',
    pattern: /\bRTX\s*5070\b/i,
    score: 18800,
    profile: { gaming1080pIndex: 108, gaming1440pIndex: 112, creatorComputeIndex: 108, hasCuda: true, hasHardwareAv1: true },
  },
  {
    key: 'GPU-NV-5060',
    pattern: /\bRTX\s*5060\b/i,
    score: 12800,
    profile: { gaming1080pIndex: 72, gaming1440pIndex: 66, creatorComputeIndex: 72, hasCuda: true, hasHardwareAv1: true },
  },
  {
    key: 'GPU-NV-4080S',
    pattern: /\bRTX\s*4080\s*SUPER\b/i,
    score: 22600,
    profile: { gaming1080pIndex: 128, gaming1440pIndex: 138, creatorComputeIndex: 134, hasCuda: true, hasHardwareAv1: true },
  },
  {
    key: 'GPU-NV-4080',
    pattern: /\bRTX\s*4080\b/i,
    score: 21800,
    profile: { gaming1080pIndex: 124, gaming1440pIndex: 134, creatorComputeIndex: 130, hasCuda: true, hasHardwareAv1: true },
  },
  {
    key: 'GPU-NV-4070TIS',
    pattern: /\bRTX\s*4070\s*TI\s*SUPER\b/i,
    score: 19800,
    profile: { gaming1080pIndex: 114, gaming1440pIndex: 120, creatorComputeIndex: 118, hasCuda: true, hasHardwareAv1: true },
  },
  {
    key: 'GPU-NV-4070TI',
    pattern: /\bRTX\s*4070\s*TI\b/i,
    score: 18600,
    profile: { gaming1080pIndex: 106, gaming1440pIndex: 111, creatorComputeIndex: 108, hasCuda: true, hasHardwareAv1: true },
  },
  {
    key: 'GPU-NV-4070S',
    pattern: /\bRTX\s*4070\s*SUPER\b/i,
    score: 17900,
    profile: { gaming1080pIndex: 100, gaming1440pIndex: 104, creatorComputeIndex: 98, hasCuda: true, hasHardwareAv1: true },
  },
  {
    key: 'GPU-NV-4070',
    pattern: /\bRTX\s*4070\b/i,
    score: 15400,
    profile: { gaming1080pIndex: 88, gaming1440pIndex: 90, creatorComputeIndex: 86, hasCuda: true, hasHardwareAv1: true },
  },
  {
    key: 'GPU-NV-4060TI',
    pattern: /\bRTX\s*4060\s*TI\b/i,
    score: 13100,
    profile: { gaming1080pIndex: 74, gaming1440pIndex: 71, creatorComputeIndex: 76, hasCuda: true, hasHardwareAv1: true },
  },
  {
    key: 'GPU-NV-4060',
    pattern: /\bRTX\s*4060\b/i,
    score: 10800,
    profile: { gaming1080pIndex: 61, gaming1440pIndex: 56, creatorComputeIndex: 58, hasCuda: true, hasHardwareAv1: true },
  },
  {
    key: 'GPU-NV-3070',
    pattern: /\bRTX\s*3070\b/i,
    score: 12400,
    profile: { gaming1080pIndex: 72, gaming1440pIndex: 70, creatorComputeIndex: 68, hasCuda: true, hasHardwareAv1: false },
  },
  {
    key: 'GPU-NV-3060TI',
    pattern: /\bRTX\s*3060\s*TI\b/i,
    score: 10400,
    profile: { gaming1080pIndex: 61, gaming1440pIndex: 59, creatorComputeIndex: 58, hasCuda: true, hasHardwareAv1: false },
  },
  {
    key: 'GPU-NV-3060',
    pattern: /\bRTX\s*3060\b/i,
    score: 8800,
    profile: { gaming1080pIndex: 50, gaming1440pIndex: 50, creatorComputeIndex: 50, hasCuda: true, hasHardwareAv1: false },
  },
  {
    key: 'GPU-NV-3050',
    pattern: /\bRTX\s*3050\b/i,
    score: 6200,
    profile: { gaming1080pIndex: 35, gaming1440pIndex: 30, creatorComputeIndex: 33, hasCuda: true, hasHardwareAv1: false },
  },
  // AMD Radeon RX 7000 / 6000
  {
    key: 'GPU-AMD-7900XT',
    pattern: /\bRX\s*7900\s*XT\b/i,
    score: 20500,
    profile: { gaming1080pIndex: 112, gaming1440pIndex: 118, creatorComputeIndex: 82, hasCuda: false, hasHardwareAv1: true },
  },
  {
    key: 'GPU-AMD-7800XT',
    pattern: /\bRX\s*7800\s*XT\b/i,
    score: 16800,
    profile: { gaming1080pIndex: 94, gaming1440pIndex: 98, creatorComputeIndex: 70, hasCuda: false, hasHardwareAv1: true },
  },
  {
    key: 'GPU-AMD-7700XT',
    pattern: /\bRX\s*7700\s*XT\b/i,
    score: 14600,
    profile: { gaming1080pIndex: 83, gaming1440pIndex: 84, creatorComputeIndex: 62, hasCuda: false, hasHardwareAv1: true },
  },
  {
    key: 'GPU-AMD-7600',
    pattern: /\bRX\s*7600\b/i,
    score: 9600,
    profile: { gaming1080pIndex: 55, gaming1440pIndex: 49, creatorComputeIndex: 42, hasCuda: false, hasHardwareAv1: true },
  },
  {
    key: 'GPU-AMD-6700XT',
    pattern: /\bRX\s*6700\s*XT\b/i,
    score: 11800,
    profile: { gaming1080pIndex: 67, gaming1440pIndex: 66, creatorComputeIndex: 48, hasCuda: false, hasHardwareAv1: false },
  },
  {
    key: 'GPU-AMD-6650XT',
    pattern: /\bRX\s*6650\s*XT\b/i,
    score: 8900,
    profile: { gaming1080pIndex: 52, gaming1440pIndex: 47, creatorComputeIndex: 38, hasCuda: false, hasHardwareAv1: false },
  },
  {
    key: 'GPU-AMD-6600',
    pattern: /\bRX\s*6600\b/i,
    score: 7900,
    profile: { gaming1080pIndex: 45, gaming1440pIndex: 40, creatorComputeIndex: 34, hasCuda: false, hasHardwareAv1: false },
  },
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
    benchmarkProfile: null,
    isEstimated: false,
    estimationMethod: null,
    referenceComponentId: null,
  };
}

function roundToHundred(value: number): number {
  return Math.max(100, Math.round(value / 100) * 100);
}

function roundOneDecimal(value: number): number {
  return Math.round(value * 10) / 10;
}

function normalizeModelText(name: string): string {
  return name
    .replace(/\((.*?)\)/g, ' $1 ')
    .replace(/\b(asus|msi|gigabyte|asrock|sapphire|zotac|galax|palit|colorful|dual|ventus|aero|tuf|rog|prime|challenger|pulse|oc|black|white|trắng|đen|rgb|argb)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function detectArchVendor(name: string, brand?: string | null): 'NVIDIA' | 'AMD' | 'INTEL' | 'OTHER' {
  const txt = `${brand ?? ''} ${name}`.toUpperCase();
  if (/\b(RTX|GTX|GEFORCE|NVIDIA|CUDA)\b/.test(txt)) return 'NVIDIA';
  if (/\b(RYZEN|RADEON|RX\s*\d|AMD)\b/.test(txt)) return 'AMD';
  if (/\b(INTEL|CORE\s*I|CORE\s*ULTRA|ARC\s*[AB])\b/.test(txt)) return 'INTEL';
  return 'OTHER';
}

function hasExtraVariantToken(text: string): { suffix: string; multiplier: number; label: string } | null {
  for (const v of VARIANT_SCALERS) {
    if (v.pattern.test(text)) return v;
  }
  return null;
}

function scaleProfile(
  profile: Omit<HardwareBenchmarkProfileDto, 'confidence' | 'sourceSummary'>,
  multiplier: number,
  confidence: 'MEASURED' | 'ESTIMATED',
  sourceSummary: string,
): HardwareBenchmarkProfileDto {
  return {
    ...(profile.singleCoreIndex != null ? { singleCoreIndex: roundOneDecimal(profile.singleCoreIndex * multiplier) } : {}),
    ...(profile.multiCoreIndex != null ? { multiCoreIndex: roundOneDecimal(profile.multiCoreIndex * multiplier) } : {}),
    ...(profile.igpuIndex != null ? { igpuIndex: roundOneDecimal(profile.igpuIndex) } : {}),
    ...(profile.gaming1080pIndex != null ? { gaming1080pIndex: roundOneDecimal(profile.gaming1080pIndex * multiplier) } : {}),
    ...(profile.gaming1440pIndex != null ? { gaming1440pIndex: roundOneDecimal(profile.gaming1440pIndex * multiplier) } : {}),
    ...(profile.creatorComputeIndex != null ? { creatorComputeIndex: roundOneDecimal(profile.creatorComputeIndex * multiplier) } : {}),
    ...(profile.hasCuda !== undefined ? { hasCuda: profile.hasCuda } : {}),
    ...(profile.hasHardwareAv1 !== undefined ? { hasHardwareAv1: profile.hasHardwareAv1 } : {}),
    confidence,
    sourceSummary,
  };
}

function interpolateKnnProfile(
  input: BenchmarkResolveInput,
  estimatedScore: number,
  peers: BenchmarkPeer[],
): { profile: HardwareBenchmarkProfileDto; refPeer: BenchmarkPeer; usedKnnCount: number } {
  const targetVendor = detectArchVendor(input.name, input.brand);
  const scoredPeers = peers
    .filter((p) => p.category === input.category && p.benchmarkScore != null && p.benchmarkScore > 0)
    .map((p) => {
      const peerVendor = detectArchVendor(p.name, p.brand);
      const sameVendor = targetVendor !== 'OTHER' && peerVendor === targetVendor;
      const vendorPenalty = sameVendor ? 0 : 1.5;
      const priceDist =
        input.priceVnd > 0 && p.priceVnd > 0
          ? Math.abs(Math.log(input.priceVnd / p.priceVnd))
          : 0.8;
      const vramDist =
        input.category === 'GPU' && input.vramGb != null && p.vramGb != null
          ? Math.abs(input.vramGb - p.vramGb) / 16
          : 0.35;
      const tdpDist =
        input.tdpWatts != null && p.tdpWatts != null
          ? Math.abs(input.tdpWatts - p.tdpWatts) / 150
          : 0.25;
      const dist = vendorPenalty + priceDist * 1.2 + vramDist * 1.0 + tdpDist * 0.5;
      const weight = 1 / (dist + 0.15);
      return { peer: p, dist, weight, sameVendor };
    })
    .sort((a, b) => a.dist - b.dist);

  const sameArchNeighbors = scoredPeers.filter((s) => s.sameVendor).slice(0, 3);
  const neighbors = (sameArchNeighbors.length > 0 ? sameArchNeighbors : scoredPeers).slice(0, 3);
  const refPeer = neighbors[0]!.peer;

  if (input.category === 'CPU') {
    const baseIdx = (estimatedScore / BASELINE_CPU_BENCH) * 50;
    let wSum = 0;
    let singleRatioSum = 0;
    let multiRatioSum = 0;
    for (const { peer, weight } of neighbors) {
      const peerBase = (peer.benchmarkScore! / BASELINE_CPU_BENCH) * 50;
      const prof = peer.benchmarkProfile;
      const sRatio = prof?.singleCoreIndex ? prof.singleCoreIndex / peerBase : 0.96;
      const mRatio = prof?.multiCoreIndex ? prof.multiCoreIndex / peerBase : 1.02;
      singleRatioSum += sRatio * weight;
      multiRatioSum += mRatio * weight;
      wSum += weight;
    }
    const avgSingle = wSum > 0 ? singleRatioSum / wSum : 0.96;
    const avgMulti = wSum > 0 ? multiRatioSum / wSum : 1.02;
    return {
      refPeer,
      usedKnnCount: neighbors.length,
      profile: {
        singleCoreIndex: roundOneDecimal(Math.min(130, baseIdx * avgSingle)),
        multiCoreIndex: roundOneDecimal(Math.min(160, baseIdx * avgMulti)),
        confidence: 'ESTIMATED',
        sourceSummary: `k-NN (${neighbors.length} CPU ${targetVendor !== 'OTHER' ? targetVendor : 'cùng nhóm'})`,
      },
    };
  }

  // GPU k-NN per-dimension ratio interpolation
  const baseIdx = (estimatedScore / BASELINE_GPU_BENCH) * 50;
  let wSum = 0;
  let r1080Sum = 0;
  let r1440Sum = 0;
  let rCompSum = 0;
  let cudaWeight = 0;
  let av1Weight = 0;
  for (const { peer, weight } of neighbors) {
    const peerBase = (peer.benchmarkScore! / BASELINE_GPU_BENCH) * 50;
    const prof = peer.benchmarkProfile;
    const isNvidia = detectArchVendor(peer.name, peer.brand) === 'NVIDIA';
    r1080Sum += (prof?.gaming1080pIndex ? prof.gaming1080pIndex / peerBase : 1.0) * weight;
    r1440Sum +=
      (prof?.gaming1440pIndex
        ? prof.gaming1440pIndex / peerBase
        : (peer.vramGb ?? 8) >= 12
          ? 1.03
          : 0.94) * weight;
    rCompSum +=
      (prof?.creatorComputeIndex
        ? prof.creatorComputeIndex / peerBase
        : isNvidia
          ? 1.04
          : 0.78) * weight;
    if (prof?.hasCuda ?? isNvidia) cudaWeight += weight;
    if (prof?.hasHardwareAv1 ?? /\b(40\d{2}|50\d{2}|7\d{3})\b/.test(peer.name)) av1Weight += weight;
    wSum += weight;
  }

  const hasCuda =
    targetVendor === 'NVIDIA' ? true : targetVendor === 'AMD' ? false : cudaWeight >= wSum / 2;
  const hasHardwareAv1 =
    av1Weight >= wSum / 2 || /\b(RTX\s*(40|50)|RX\s*(7|8|9))\b/i.test(input.name);
  const vramBonus1440 =
    input.vramGb != null && input.vramGb >= 16
      ? 1.04
      : input.vramGb != null && input.vramGb >= 12
        ? 1.0
        : 0.95;

  return {
    refPeer,
    usedKnnCount: neighbors.length,
    profile: {
      gaming1080pIndex: roundOneDecimal(Math.min(160, baseIdx * (r1080Sum / Math.max(0.001, wSum)))),
      gaming1440pIndex: roundOneDecimal(
        Math.min(165, baseIdx * (r1440Sum / Math.max(0.001, wSum)) * vramBonus1440),
      ),
      creatorComputeIndex: roundOneDecimal(
        Math.min(165, baseIdx * (rCompSum / Math.max(0.001, wSum))),
      ),
      hasCuda,
      hasHardwareAv1,
      confidence: 'ESTIMATED',
      sourceSummary: `k-NN (${neighbors.length} GPU ${targetVendor !== 'OTHER' ? targetVendor : 'cùng nhóm'})`,
    },
  };
}

// Implements: BR-004 (Pure Domain Service — 0% Prisma/Express imports)
export class BenchmarkResolverService {
  resolve(input: BenchmarkResolveInput, peers: BenchmarkPeer[] = []): BenchmarkResolution {
    if (input.category !== 'CPU' && input.category !== 'GPU') {
      return emptyResolution();
    }

    // Layer 3 Override: Admin explicitly supplied multi-dimensional benchmark profile
    if (input.overrideProfile) {
      const baseScore =
        input.category === 'CPU'
          ? roundToHundred(
              (((input.overrideProfile.singleCoreIndex ?? 50) * 0.45 +
                (input.overrideProfile.multiCoreIndex ?? 50) * 0.55) /
                50) *
                BASELINE_CPU_BENCH,
            )
          : roundToHundred(
              (((input.overrideProfile.gaming1080pIndex ?? 50) * 0.35 +
                (input.overrideProfile.gaming1440pIndex ?? 50) * 0.4 +
                (input.overrideProfile.creatorComputeIndex ?? 50) * 0.25) /
                50) *
                BASELINE_GPU_BENCH,
            );
      return {
        benchmarkScore: baseScore,
        benchmarkSource: input.overrideProfile.sourceSummary || 'Admin Verified Benchmark',
        benchmarkVersion: BENCHMARK_VERSION,
        benchmarkProfile: input.overrideProfile,
        isEstimated: input.overrideProfile.confidence === 'ESTIMATED',
        estimationMethod:
          input.overrideProfile.confidence === 'ESTIMATED'
            ? 'Admin cấu hình hồ sơ benchmark ước lượng'
            : null,
        referenceComponentId: null,
      };
    }

    const normalized = normalizeModelText(input.name);
    const table = input.category === 'CPU' ? VERIFIED_CPU_BENCHMARKS : VERIFIED_GPU_BENCHMARKS;

    // Layer 1: Exact canonical model-family match (Verified multi-dimensional profile)
    for (const entry of table) {
      if (entry.pattern.test(normalized)) {
        const remainder = normalized.replace(entry.pattern, ' ');
        const extraVariant = hasExtraVariantToken(remainder);
        if (extraVariant && input.category === 'GPU') {
          const estScore = roundToHundred(entry.score * extraVariant.multiplier);
          return {
            benchmarkScore: estScore,
            benchmarkSource: ESTIMATED_SOURCE,
            benchmarkVersion: BENCHMARK_VERSION,
            benchmarkProfile: scaleProfile(
              entry.profile,
              extraVariant.multiplier,
              'ESTIMATED',
              `Ước lượng theo dòng ${entry.key} (${extraVariant.suffix} ${extraVariant.label})`,
            ),
            isEstimated: true,
            estimationMethod: `Ước lượng theo dòng ${entry.key} (${extraVariant.suffix} ${extraVariant.label})`,
            referenceComponentId: entry.key,
          };
        }

        const igpuScore =
          input.category === 'CPU' && input.hasIntegratedGpu !== false
            ? (entry.igpuScore ?? null)
            : null;
        const prof: HardwareBenchmarkProfileDto = {
          ...entry.profile,
          ...(input.category === 'CPU' && igpuScore == null ? { igpuIndex: undefined } : {}),
          confidence: 'MEASURED',
          sourceSummary: `${VERIFIED_SOURCE} (${entry.key})`,
        };

        return {
          benchmarkScore: entry.score,
          benchmarkSource: VERIFIED_SOURCE,
          benchmarkVersion: BENCHMARK_VERSION,
          benchmarkProfile: prof,
          isEstimated: false,
          estimationMethod: null,
          referenceComponentId: null,
          ...(input.category === 'CPU' ? { igpuBenchmarkScore: igpuScore } : {}),
        };
      }
    }

    // Layer 2: Same-architecture k-NN peer interpolation across multi-dimensional ratios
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

      if (targetPrice <= lower.priceVnd) {
        const ratio = Math.max(0.5, targetPrice / lower.priceVnd);
        estimatedScore = lower.benchmarkScore! * ratio;
      } else if (targetPrice >= upper.priceVnd) {
        const ratio = Math.min(1.4, targetPrice / upper.priceVnd);
        estimatedScore = upper.benchmarkScore! * ratio;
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
      }

      const roundedScore = roundToHundred(estimatedScore);
      const { profile, refPeer, usedKnnCount } = interpolateKnnProfile(
        input,
        roundedScore,
        verifiedPeers,
      );

      return {
        benchmarkScore: roundedScore,
        benchmarkSource: ESTIMATED_SOURCE,
        benchmarkVersion: BENCHMARK_VERSION,
        benchmarkProfile: profile,
        isEstimated: true,
        estimationMethod: `Nội suy đa chiều k-NN từ ${usedKnnCount} linh kiện đồng kiến trúc gần nhất`,
        referenceComponentId: refPeer.externalSku ?? refPeer.id ?? null,
      };
    }

    // Layer 3 fallback: safe null (Solver skips candidate cleanly per BR-004)
    return emptyResolution();
  }
}
