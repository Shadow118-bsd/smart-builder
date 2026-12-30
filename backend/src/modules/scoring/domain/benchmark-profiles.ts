import type { ComponentRecord, WorkloadRecord } from '../../catalog/contracts/index.js';

export interface WorkloadProfileConfig {
  id: string;
  wSingleCore: number;
  wMultiCore: number;
  wGaming1080: number;
  wGaming1440: number;
  wCompute: number;
  preferCuda: boolean;
  recommendedVramGb: number;
  monitorBudgetRatio: number;
  monitorFloorVnd: number;
  monitorCapVnd: number;
}

export interface HardwareBenchmarkProfile {
  singleCoreIndex?: number;
  multiCoreIndex?: number;
  igpuIndex?: number;
  gaming1080pIndex?: number;
  gaming1440pIndex?: number;
  creatorComputeIndex?: number;
  hasCuda?: boolean;
  hasHardwareAv1?: boolean;
  confidence: 'MEASURED' | 'ESTIMATED';
  sourceSummary: string;
}

export const BASELINE_CPU_BENCH = 12000;
export const BASELINE_GPU_BENCH = 8800;

export const WORKLOAD_PROFILES: Record<string, WorkloadProfileConfig> = {
  gaming_1080p: {
    id: 'gaming_1080p',
    wSingleCore: 0.35,
    wMultiCore: 0.0,
    wGaming1080: 0.65,
    wGaming1440: 0.0,
    wCompute: 0.0,
    preferCuda: false,
    recommendedVramGb: 8,
    monitorBudgetRatio: 0.2,
    monitorFloorVnd: 2_800_000,
    monitorCapVnd: 5_000_000,
  },
  gaming_2k_aaa: {
    id: 'gaming_2k_aaa',
    wSingleCore: 0.2,
    wMultiCore: 0.05,
    wGaming1080: 0.0,
    wGaming1440: 0.75,
    wCompute: 0.0,
    preferCuda: false,
    recommendedVramGb: 12,
    monitorBudgetRatio: 0.22,
    monitorFloorVnd: 4_500_000,
    monitorCapVnd: 8_500_000,
  },
  video_editing_4k: {
    id: 'video_editing_4k',
    wSingleCore: 0.15,
    wMultiCore: 0.4,
    wGaming1080: 0.0,
    wGaming1440: 0.0,
    wCompute: 0.45,
    preferCuda: true,
    recommendedVramGb: 12,
    monitorBudgetRatio: 0.28,
    monitorFloorVnd: 5_500_000,
    monitorCapVnd: 12_000_000,
  },
  web_dev_docker: {
    id: 'web_dev_docker',
    wSingleCore: 0.3,
    wMultiCore: 0.55,
    wGaming1080: 0.0,
    wGaming1440: 0.0,
    wCompute: 0.15,
    preferCuda: false,
    recommendedVramGb: 4,
    monitorBudgetRatio: 0.22,
    monitorFloorVnd: 3_500_000,
    monitorCapVnd: 7_500_000,
  },
  office_igpu: {
    id: 'office_igpu',
    wSingleCore: 0.55,
    wMultiCore: 0.3,
    wGaming1080: 0.15,
    wGaming1440: 0.0,
    wCompute: 0.0,
    preferCuda: false,
    recommendedVramGb: 0,
    monitorBudgetRatio: 0.2,
    monitorFloorVnd: 2_200_000,
    monitorCapVnd: 4_000_000,
  },
  graphic_design_2d: {
    id: 'graphic_design_2d',
    wSingleCore: 0.45,
    wMultiCore: 0.25,
    wGaming1080: 0.0,
    wGaming1440: 0.0,
    wCompute: 0.3,
    preferCuda: false,
    recommendedVramGb: 8,
    monitorBudgetRatio: 0.3,
    monitorFloorVnd: 5_000_000,
    monitorCapVnd: 10_500_000,
  },
  '3d_render_ai': {
    id: '3d_render_ai',
    wSingleCore: 0.1,
    wMultiCore: 0.3,
    wGaming1080: 0.0,
    wGaming1440: 0.0,
    wCompute: 0.6,
    preferCuda: true,
    recommendedVramGb: 12,
    monitorBudgetRatio: 0.24,
    monitorFloorVnd: 5_000_000,
    monitorCapVnd: 10_000_000,
  },
};

export const HARDWARE_BENCHMARK_PROFILES: Record<string, HardwareBenchmarkProfile> = {
  // CPUs (baseline CPU-INT-12400F = 50)
  'CPU-AMD-5600': {
    singleCoreIndex: 48,
    multiCoreIndex: 48,
    confidence: 'MEASURED',
    sourceSummary: 'PassMark / Cinebench R23',
  },
  'CPU-INT-12400F': {
    singleCoreIndex: 50,
    multiCoreIndex: 50,
    confidence: 'MEASURED',
    sourceSummary: 'PassMark Baseline / Cinebench R23',
  },
  'CPU-INT-12400': {
    singleCoreIndex: 50,
    multiCoreIndex: 51,
    igpuIndex: 12.5,
    confidence: 'MEASURED',
    sourceSummary: 'PassMark / Notebookcheck',
  },
  'CPU-INT-13400F': {
    singleCoreIndex: 54,
    multiCoreIndex: 69,
    confidence: 'MEASURED',
    sourceSummary: 'PassMark / Cinebench R23',
  },
  'CPU-AMD-7600': {
    singleCoreIndex: 61,
    multiCoreIndex: 68,
    igpuIndex: 11.4,
    confidence: 'MEASURED',
    sourceSummary: 'PassMark / Cinebench R23',
  },
  'CPU-AMD-8600G': {
    singleCoreIndex: 57,
    multiCoreIndex: 65,
    igpuIndex: 26.1,
    confidence: 'MEASURED',
    sourceSummary: 'PassMark / Notebookcheck',
  },
  'CPU-AMD-7700': {
    singleCoreIndex: 63,
    multiCoreIndex: 92,
    igpuIndex: 11.4,
    confidence: 'MEASURED',
    sourceSummary: 'PassMark / Cinebench R23',
  },
  'CPU-INT-14600K': {
    singleCoreIndex: 66,
    multiCoreIndex: 102,
    igpuIndex: 13.6,
    confidence: 'MEASURED',
    sourceSummary: 'PassMark / Cinebench R23',
  },

  // GPUs (baseline GPU-NV-3060-12G = 50)
  'GPU-AMD-6600-8G': {
    gaming1080pIndex: 45,
    gaming1440pIndex: 40,
    creatorComputeIndex: 34,
    hasCuda: false,
    hasHardwareAv1: false,
    confidence: 'MEASURED',
    sourceSummary: 'TechPowerUp / PassMark',
  },
  'GPU-NV-3060-12G': {
    gaming1080pIndex: 50,
    gaming1440pIndex: 50,
    creatorComputeIndex: 50,
    hasCuda: true,
    hasHardwareAv1: false,
    confidence: 'MEASURED',
    sourceSummary: 'TechPowerUp / PugetBench Baseline',
  },
  'GPU-NV-4060-8G': {
    gaming1080pIndex: 61,
    gaming1440pIndex: 56,
    creatorComputeIndex: 58,
    hasCuda: true,
    hasHardwareAv1: true,
    confidence: 'MEASURED',
    sourceSummary: 'TechPowerUp / PugetBench',
  },
  'GPU-NV-4060TI-16G': {
    gaming1080pIndex: 74,
    gaming1440pIndex: 71,
    creatorComputeIndex: 76,
    hasCuda: true,
    hasHardwareAv1: true,
    confidence: 'ESTIMATED',
    sourceSummary: 'Estimated from RTX 4060 Ti series',
  },
  'GPU-AMD-7700XT-12G': {
    gaming1080pIndex: 83,
    gaming1440pIndex: 84,
    creatorComputeIndex: 62,
    hasCuda: false,
    hasHardwareAv1: true,
    confidence: 'MEASURED',
    sourceSummary: 'TechPowerUp / PassMark',
  },
  'GPU-NV-4070S-12G': {
    gaming1080pIndex: 100,
    gaming1440pIndex: 104,
    creatorComputeIndex: 98,
    hasCuda: true,
    hasHardwareAv1: true,
    confidence: 'MEASURED',
    sourceSummary: 'TechPowerUp / PugetBench',
  },
};

export function getWorkloadProfile(workloadOrId: string | WorkloadRecord): WorkloadProfileConfig {
  const id = typeof workloadOrId === 'string' ? workloadOrId : workloadOrId.id;
  const preset = WORKLOAD_PROFILES[id];
  if (preset) return preset;

  if (typeof workloadOrId === 'object') {
    const wl = workloadOrId;
    const cpuW = Math.min(0.9, Math.max(0.1, wl.alphaCpu));
    const gpuW = Math.max(0, 1 - cpuW);
    const wSingleCore = Math.round(cpuW * 0.45 * 100) / 100;
    const wMultiCore = Math.round((cpuW - wSingleCore) * 100) / 100;

    let wGaming1080 = 0;
    let wGaming1440 = 0;
    let wCompute = 0;
    if (wl.minVramGb >= 12) {
      wGaming1440 = Math.round(gpuW * 0.5 * 100) / 100;
      wCompute = Math.round(gpuW * 0.35 * 100) / 100;
      wGaming1080 = Math.round(Math.max(0, gpuW - wGaming1440 - wCompute) * 100) / 100;
    } else {
      wGaming1080 = Math.round(gpuW * 0.55 * 100) / 100;
      wCompute = Math.round(gpuW * 0.25 * 100) / 100;
      wGaming1440 = Math.round(Math.max(0, gpuW - wGaming1080 - wCompute) * 100) / 100;
    }

    return {
      id: wl.id,
      wSingleCore,
      wMultiCore,
      wGaming1080,
      wGaming1440,
      wCompute,
      preferCuda: wl.minVramGb >= 12 && wl.alphaCpu <= 0.45,
      recommendedVramGb: wl.minVramGb,
      monitorBudgetRatio: wl.minVramGb >= 12 ? 0.22 : 0.2,
      monitorFloorVnd: wl.minVramGb >= 12 ? 4_500_000 : 2_800_000,
      monitorCapVnd: wl.minVramGb >= 12 ? 8_500_000 : 5_500_000,
    };
  }

  return WORKLOAD_PROFILES.gaming_2k_aaa!;
}

export function resolveHardwareProfile(part: ComponentRecord): HardwareBenchmarkProfile {
  // Priority 1: DB-stored multi-dimensional benchmark profile (Admin override / resolver output)
  if (part.benchmarkProfile) {
    return part.benchmarkProfile;
  }

  // Priority 2: Seed SKU fallback table
  const known = part.externalSku ? HARDWARE_BENCHMARK_PROFILES[part.externalSku] : undefined;
  if (known) return known;

  // Priority 3: Heuristic fallback derivation
  if (part.category === 'CPU') {
    const baseIdx = part.benchmarkScore
      ? (part.benchmarkScore / BASELINE_CPU_BENCH) * 50
      : 45;
    const igpuIdx = part.igpuBenchmarkScore
      ? (part.igpuBenchmarkScore / BASELINE_GPU_BENCH) * 50
      : undefined;
    return {
      singleCoreIndex: Math.min(120, baseIdx * 0.96),
      multiCoreIndex: Math.min(140, baseIdx * 1.02),
      igpuIndex: igpuIdx,
      confidence: part.isEstimated ? 'ESTIMATED' : 'MEASURED',
      sourceSummary: part.benchmarkSource ?? 'Derived from CPU benchmarkScore',
    };
  }

  if (part.category === 'GPU') {
    const baseIdx = part.benchmarkScore
      ? (part.benchmarkScore / BASELINE_GPU_BENCH) * 50
      : 45;
    const isNvidia =
      part.name.toUpperCase().includes('RTX') ||
      part.name.toUpperCase().includes('GTX') ||
      part.name.toUpperCase().includes('NVIDIA');
    return {
      gaming1080pIndex: Math.min(140, baseIdx),
      gaming1440pIndex: Math.min(140, baseIdx * ((part.vramGb ?? 8) >= 12 ? 1.02 : 0.94)),
      creatorComputeIndex: Math.min(140, baseIdx * (isNvidia ? 1.06 : 0.85)),
      hasCuda: isNvidia,
      hasHardwareAv1: part.name.toUpperCase().includes('40') || part.name.toUpperCase().includes('7'),
      confidence: part.isEstimated ? 'ESTIMATED' : 'MEASURED',
      sourceSummary: part.benchmarkSource ?? 'Derived from GPU benchmarkScore',
    };
  }

  return {
    confidence: 'ESTIMATED',
    sourceSummary: part.benchmarkSource ?? 'Spec sheet',
  };
}
