import { describe, it, expect } from 'vitest';
import request from 'supertest';
import crypto from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import { createApp } from '../src/app.js';
import {
  BenchmarkResolverService,
  type ComponentRecord,
  type WorkloadRecord,
} from '../src/modules/catalog/index.js';
import { OptimizationSolver } from '../src/modules/optimization/index.js';
import {
  AdvisoryAuditService,
  GeminiLlmAdapter,
  extractMultiSlotRequirements,
  createDefaultRequirementState,
  resolveMentionedParts,
} from '../src/modules/aiAssistant/index.js';

function makeComp(
  partial: Partial<ComponentRecord> &
    Pick<ComponentRecord, 'id' | 'name' | 'brand' | 'category' | 'priceVnd'>,
): ComponentRecord {
  return {
    externalSku: partial.id,
    slotGroup:
      partial.category === 'HDD' ||
      partial.category === 'CASE_FAN' ||
      partial.category === 'EXPANSION_CARD'
        ? 'EXPANSION'
        : partial.category === 'MONITOR' ||
            partial.category === 'KEYBOARD' ||
            partial.category === 'MOUSE' ||
            partial.category === 'AUDIO'
          ? 'PERIPHERAL'
          : 'CORE',
    stockQuantity: 10,
    imageUrl: '/assets/parts/cpu.svg',
    colorTheme: 'BLACK',
    isActive: true,
    specVerified: true,
    specSource: 'TEST',
    priceSyncedAt: null,
    socket: null,
    tdpWatts: null,
    ramType: null,
    ramSlots: null,
    ramSticks: null,
    ramCapacityGb: null,
    ramSpeedMhz: null,
    casLatency: null,
    isEcc: false,
    formFactor: null,
    supportedFormFactors: [],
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
    supportedRadiatorSizesMm: [],
    supportedSockets: [],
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
    benchmarkScore: null,
    benchmarkSource: null,
    benchmarkVersion: null,
    benchmarkProfile: null,
    isEstimated: false,
    estimationMethod: null,
    referenceComponentId: null,
    ...partial,
  };
}

const WL_3D_AI: WorkloadRecord = {
  id: '3d_render_ai',
  name: '3D Kiến trúc & AI Local',
  description: 'GPU CUDA VRAM lớn',
  alphaCpu: 0.35,
  betaPerf: 0.5,
  betaFit: 0.3,
  betaValue: 0.2,
  minRamGb: 32,
  minVramGb: 12,
  minSsdGb: 1000,
};

const WL_OFFICE: WorkloadRecord = {
  id: 'office_igpu',
  name: 'Văn phòng & Học tập',
  description: 'Đồ họa tích hợp tiết kiệm',
  alphaCpu: 0.85,
  betaPerf: 0.25,
  betaFit: 0.35,
  betaValue: 0.4,
  minRamGb: 16,
  minVramGb: 0,
  minSsdGb: 500,
};

function buildBaseCatalog(): ComponentRecord[] {
  return [
    makeComp({
      id: 'cpu-12400',
      name: 'Intel Core i5-12400',
      brand: 'Intel',
      category: 'CPU',
      priceVnd: 3_490_000,
      socket: 'LGA1700',
      tdpWatts: 65,
      hasIntegratedGpu: true,
      igpuBenchmarkScore: 2200,
      benchmarkScore: 12100,
    }),
    makeComp({
      id: 'cpu-14600k',
      name: 'Intel Core i5-14600K',
      brand: 'Intel',
      category: 'CPU',
      priceVnd: 7_490_000,
      socket: 'LGA1700',
      tdpWatts: 125,
      hasIntegratedGpu: true,
      igpuBenchmarkScore: 2400,
      benchmarkScore: 22400,
    }),
    makeComp({
      id: 'cpu-7700',
      name: 'AMD Ryzen 7 7700',
      brand: 'AMD',
      category: 'CPU',
      priceVnd: 7_190_000,
      socket: 'AM5',
      tdpWatts: 65,
      hasIntegratedGpu: true,
      igpuBenchmarkScore: 2000,
      benchmarkScore: 21500,
    }),
    makeComp({
      id: 'mb-h610',
      name: 'ASRock H610M-HVS/M.2 R2.0 (DDR4)',
      brand: 'ASRock',
      category: 'MAINBOARD',
      priceVnd: 1_850_000,
      socket: 'LGA1700',
      ramType: 'DDR4',
      ramSlots: 2,
      formFactor: 'mATX',
      availablePcieSlots: 1,
      hasIntegratedWifi: false,
    }),
    makeComp({
      id: 'mb-b760-wifi',
      name: 'MSI MAG B760M MORTAR WIFI (DDR5)',
      brand: 'MSI',
      category: 'MAINBOARD',
      priceVnd: 4_390_000,
      socket: 'LGA1700',
      ramType: 'DDR5',
      ramSlots: 4,
      formFactor: 'mATX',
      availablePcieSlots: 2,
      hasIntegratedWifi: true,
    }),
    makeComp({
      id: 'mb-b650-wifi',
      name: 'MSI PRO B650M-A WIFI (AM5)',
      brand: 'MSI',
      category: 'MAINBOARD',
      priceVnd: 3_790_000,
      socket: 'AM5',
      ramType: 'DDR5',
      ramSlots: 4,
      formFactor: 'mATX',
      availablePcieSlots: 2,
      hasIntegratedWifi: true,
    }),
    makeComp({
      id: 'ram-d4-16',
      name: 'Kingston Fury Beast 16GB (2x8GB) DDR4 3200MHz CL16',
      brand: 'Kingston',
      category: 'RAM',
      priceVnd: 990_000,
      ramType: 'DDR4',
      ramSticks: 2,
      ramCapacityGb: 16,
      ramSpeedMhz: 3200,
      casLatency: 16,
      benchmarkScore: 3200,
    }),
    makeComp({
      id: 'ram-d5-16',
      name: 'Kingston Fury 16GB (2x8GB) DDR5 5600MHz CL36',
      brand: 'Kingston',
      category: 'RAM',
      priceVnd: 1_490_000,
      ramType: 'DDR5',
      ramSticks: 2,
      ramCapacityGb: 16,
      ramSpeedMhz: 5600,
      casLatency: 36,
      benchmarkScore: 5200,
    }),
    makeComp({
      id: 'ram-d5-32',
      name: 'Corsair Vengeance 32GB (2x16GB) DDR5 6000MHz CL30',
      brand: 'Corsair',
      category: 'RAM',
      priceVnd: 2_690_000,
      ramType: 'DDR5',
      ramSticks: 2,
      ramCapacityGb: 32,
      ramSpeedMhz: 6000,
      casLatency: 30,
      benchmarkScore: 6800,
    }),
    makeComp({
      id: 'ram-d5-64',
      name: 'G.Skill Trident Z5 64GB (2x32GB) DDR5 6000MHz CL30',
      brand: 'G.Skill',
      category: 'RAM',
      priceVnd: 5_290_000,
      ramType: 'DDR5',
      ramSticks: 2,
      ramCapacityGb: 64,
      ramSpeedMhz: 6000,
      casLatency: 30,
      benchmarkScore: 7600,
    }),
    makeComp({
      id: 'gpu-rx6600',
      name: 'Sapphire Pulse RX 6600 8GB',
      brand: 'Sapphire',
      category: 'GPU',
      priceVnd: 5_190_000,
      vramGb: 8,
      tdpWatts: 132,
      gpuLengthMm: 193,
      pcie8PinCount: 1,
      has12vhpwr: false,
      benchmarkScore: 7900,
    }),
    makeComp({
      id: 'gpu-4070s',
      name: 'ASUS Dual GeForce RTX 4070 SUPER 12GB',
      brand: 'ASUS',
      category: 'GPU',
      priceVnd: 16_490_000,
      vramGb: 12,
      tdpWatts: 220,
      gpuLengthMm: 267,
      pcie8PinCount: 2,
      has12vhpwr: true,
      benchmarkScore: 17900,
    }),
    makeComp({
      id: 'psu-550',
      name: 'MSI MAG A550BN 550W 80+ Bronze',
      brand: 'MSI',
      category: 'PSU',
      priceVnd: 1_150_000,
      psuWattage: 550,
      psuEfficiency: 'BRONZE',
      eps8PinCount: 1,
      pcie8PinCount: 2,
      has12vhpwr: false,
    }),
    makeComp({
      id: 'psu-750g',
      name: 'Corsair RM750e 750W 80+ Gold ATX 3.0',
      brand: 'Corsair',
      category: 'PSU',
      priceVnd: 2_690_000,
      psuWattage: 750,
      psuEfficiency: 'GOLD',
      eps8PinCount: 2,
      pcie8PinCount: 3,
      has12vhpwr: true,
    }),
    makeComp({
      id: 'case-matx',
      name: 'DeepCool CH370 Mesh mATX',
      brand: 'DeepCool',
      category: 'CASE',
      priceVnd: 1_390_000,
      supportedFormFactors: ['mATX', 'ITX'],
      maxGpuLengthMm: 320,
      maxCoolerHeightMm: 165,
      supportedRadiatorSizesMm: [240, 360],
      driveBays35: 2,
      maxFans120mm: 6,
    }),
    makeComp({
      id: 'cooler-air',
      name: 'ID-COOLING SE-214-XT',
      brand: 'ID-COOLING',
      category: 'COOLER',
      priceVnd: 450_000,
      coolerType: 'AIR',
      coolerHeightMm: 150,
      supportedSockets: ['LGA1700', 'AM5', 'AM4'],
    }),
    makeComp({
      id: 'cooler-dual',
      name: 'Thermalright Peerless Assassin PA120 SE Dual',
      brand: 'Thermalright',
      category: 'COOLER',
      priceVnd: 950_000,
      coolerType: 'AIR',
      coolerHeightMm: 155,
      supportedSockets: ['LGA1700', 'AM5', 'AM4'],
    }),
    makeComp({
      id: 'ssd-500',
      name: 'Kingston NV2 500GB NVMe Gen4',
      brand: 'Kingston',
      category: 'SSD',
      priceVnd: 990_000,
      ssdCapacityGb: 500,
      ssdInterface: 'NVMe_PCIe4',
      benchmarkScore: 3500,
    }),
    makeComp({
      id: 'ssd-1000',
      name: 'WD Black SN770 1TB NVMe Gen4',
      brand: 'WD',
      category: 'SSD',
      priceVnd: 1_890_000,
      ssdCapacityGb: 1000,
      ssdInterface: 'NVMe_PCIe4',
      benchmarkScore: 5150,
    }),
    makeComp({
      id: 'ssd-2000',
      name: 'Samsung 990 Pro 2TB NVMe Gen4',
      brand: 'Samsung',
      category: 'SSD',
      priceVnd: 4_290_000,
      ssdCapacityGb: 2000,
      ssdInterface: 'NVMe_PCIe4',
      benchmarkScore: 7450,
    }),
    makeComp({
      id: 'hdd-1tb',
      name: 'WD Blue 1TB 3.5" SATA',
      brand: 'WD',
      category: 'HDD',
      priceVnd: 1_190_000,
      hddCapacityGb: 1000,
    }),
    makeComp({
      id: 'hdd-2tb',
      name: 'Seagate Barracuda 2TB 3.5" SATA',
      brand: 'Seagate',
      category: 'HDD',
      priceVnd: 1_690_000,
      hddCapacityGb: 2000,
    }),
    makeComp({
      id: 'wifi-card',
      name: 'TP-Link Archer TX55E Wi-Fi 6 PCIe',
      brand: 'TP-Link',
      category: 'EXPANSION_CARD',
      priceVnd: 990_000,
      expansionType: 'WIFI',
    }),
    makeComp({
      id: 'mon-fhd',
      name: 'LG UltraGear 24GN65R 24" FHD 144Hz IPS',
      brand: 'LG',
      category: 'MONITOR',
      priceVnd: 3_290_000,
      screenSizeInch: 24,
      resolution: '1080p',
      refreshRateHz: 144,
      panelType: 'IPS',
      srgbCoverage: 99,
    }),
    makeComp({
      id: 'mon-2k-color',
      name: 'Dell UltraSharp U2724D 27" 2K IPS 100% sRGB',
      brand: 'Dell',
      category: 'MONITOR',
      priceVnd: 7_490_000,
      screenSizeInch: 27,
      resolution: '2K',
      refreshRateHz: 120,
      panelType: 'IPS',
      srgbCoverage: 100,
    }),
    makeComp({
      id: 'mon-fhd-60',
      name: 'Office Monitor 24" FHD 60Hz VA',
      brand: 'Samsung',
      category: 'MONITOR',
      priceVnd: 2_190_000,
      screenSizeInch: 24,
      resolution: '1080p',
      refreshRateHz: 60,
      panelType: 'VA',
      srgbCoverage: 90,
    }),
  ];
}

describe('Suite 8 — Consultative Zero-Tech Advisor, Skyline Pareto, 3-Tier Benchmarks & Surplus Policy', () => {
  it('1) Dynamic Skyline Pareto solves 1,000-SKU catalog quickly without dropping feature strata (48GB/64GB RAM, Wi-Fi board)', () => {
    const base = buildBaseCatalog();
    const bigCatalog: ComponentRecord[] = [...base];

    // Add ~975 extra SKUs across RAM (including 48GB non-standard & ECC), CPUs, GPUs, Boards, Coolers, SSDs
    for (let i = 0; i < 180; i++) {
      const cap = [8, 16, 24, 32, 48, 64][i % 6]!;
      bigCatalog.push(
        makeComp({
          id: `syn-ram-${i}`,
          name: `SynRAM ${cap}GB DDR5 ${5600 + (i % 3) * 400}MHz CL${30 + (i % 6) * 2}${i % 9 === 0 ? ' ECC' : ''}`,
          brand: i % 2 === 0 ? 'Corsair' : 'G.Skill',
          category: 'RAM',
          priceVnd: 1_200_000 + cap * 80_000 + (i % 10) * 50_000,
          ramType: 'DDR5',
          ramSticks: 2,
          ramCapacityGb: cap,
          ramSpeedMhz: 5600 + (i % 3) * 400,
          casLatency: 30 + (i % 6) * 2,
          isEcc: i % 9 === 0,
          benchmarkScore: 4500 + cap * 40 + (i % 3) * 150,
        }),
      );
    }
    for (let i = 0; i < 200; i++) {
      bigCatalog.push(
        makeComp({
          id: `syn-gpu-${i}`,
          name: `SynGPU RTX ${i % 2 === 0 ? '4070 SUPER' : '4060'} Edition ${i}`,
          brand: i % 2 === 0 ? 'ASUS' : 'MSI',
          category: 'GPU',
          priceVnd: 8_000_000 + (i % 10) * 1_100_000 + (i % 7) * 80_000,
          vramGb: i % 2 === 0 ? 12 : 8,
          tdpWatts: i % 2 === 0 ? 220 : 115,
          gpuLengthMm: 240 + (i % 5) * 15,
          pcie8PinCount: 2,
          has12vhpwr: i % 2 === 0,
          benchmarkScore: i % 2 === 0 ? 17500 + (i % 5) * 120 : 10500 + (i % 5) * 100,
        }),
      );
    }
    for (let i = 0; i < 200; i++) {
      bigCatalog.push(
        makeComp({
          id: `syn-cpu-${i}`,
          name: `SynCPU Core ${i % 2 === 0 ? 'i5-14600K' : 'i5-12400'} Lot ${i}`,
          brand: 'Intel',
          category: 'CPU',
          priceVnd: (i % 2 === 0 ? 7_600_000 : 3_600_000) + (i % 10) * 100_000,
          socket: 'LGA1700',
          tdpWatts: i % 2 === 0 ? 125 : 65,
          hasIntegratedGpu: true,
          igpuBenchmarkScore: 2200,
          benchmarkScore: i % 2 === 0 ? 22000 + (i % 4) * 100 : 12000 + (i % 4) * 100,
        }),
      );
    }
    for (let i = 0; i < 200; i++) {
      bigCatalog.push(
        makeComp({
          id: `syn-mb-${i}`,
          name: `SynMB B760M ${i % 3 === 0 ? 'WIFI' : 'PRO'} v${i}`,
          brand: 'MSI',
          category: 'MAINBOARD',
          priceVnd: 3_900_000 + (i % 10) * 150_000,
          socket: 'LGA1700',
          ramType: 'DDR5',
          ramSlots: 4,
          formFactor: 'mATX',
          availablePcieSlots: 2,
          hasIntegratedWifi: i % 3 === 0,
        }),
      );
    }
    for (let i = 0; i < 200; i++) {
      bigCatalog.push(
        makeComp({
          id: `syn-ssd-${i}`,
          name: `SynSSD ${i % 2 === 0 ? '1TB' : '2TB'} NVMe v${i}`,
          brand: 'WD',
          category: 'SSD',
          priceVnd: (i % 2 === 0 ? 1_900_000 : 4_100_000) + (i % 10) * 90_000,
          ssdCapacityGb: i % 2 === 0 ? 1000 : 2000,
          ssdInterface: 'NVMe_PCIe4',
          benchmarkScore: 5000 + (i % 10) * 150,
        }),
      );
    }

    expect(bigCatalog.length).toBeGreaterThanOrEqual(1000);

    const solver = new OptimizationSolver();
    const start = performance.now();
    const results = solver.solve({
      components: bigCatalog,
      workload: WL_3D_AI,
      budgetVnd: 40_000_000,
      objectivePolicy: 'BEST_BALANCED',
      includeAddons: ['EXPANSION_CARD'],
      topK: 1,
    });
    const elapsedMs = performance.now() - start;

    expect(results.length).toBe(1);
    const best = results[0]!;
    expect(best.compatibility.isCompatible).toBe(true);
    expect(best.compatibility.verificationStatus).toBe('VERIFIED');
    expect(best.slots.ram.ramCapacityGb).toBeGreaterThanOrEqual(32);
    expect(best.totalPriceVnd).toBeLessThanOrEqual(40_000_000);
    expect(elapsedMs).toBeLessThan(500);
  });

  it('2) 3-Tier BenchmarkResolverService resolves model-family MEASURED, k-NN ESTIMATED (CUDA preserved), and Admin override', () => {
    const resolver = new BenchmarkResolverService();

    // Tier 1: canonical model-family lookup (not tied to externalSku)
    const rtx5070 = resolver.resolve({
      name: 'Gigabyte Windforce RTX 5070 12GB OC',
      brand: 'Gigabyte',
      category: 'GPU',
      priceVnd: 18_990_000,
      vramGb: 12,
    });
    expect(rtx5070.isEstimated).toBe(false);
    expect(rtx5070.benchmarkProfile?.confidence).toBe('MEASURED');
    expect(rtx5070.benchmarkProfile?.hasCuda).toBe(true);
    expect(rtx5070.benchmarkProfile?.gaming1440pIndex).toBeGreaterThan(100);

    const ryzen9700x = resolver.resolve({
      name: 'AMD Ryzen 7 9700X Box',
      brand: 'AMD',
      category: 'CPU',
      priceVnd: 8_990_000,
      hasIntegratedGpu: true,
    });
    expect(ryzen9700x.isEstimated).toBe(false);
    expect(ryzen9700x.benchmarkProfile?.singleCoreIndex).toBeGreaterThan(70);

    // Tier 2: brand-new unknown NVIDIA 16GB GPU -> k-NN same-architecture interpolation
    const peers = [
      {
        id: 'p1',
        name: 'ASUS Dual RTX 4060 Ti 16GB',
        brand: 'ASUS',
        category: 'GPU' as const,
        priceVnd: 11_500_000,
        vramGb: 16,
        tdpWatts: 165,
        benchmarkScore: 13100,
        isEstimated: false,
        benchmarkProfile: {
          gaming1080pIndex: 74,
          gaming1440pIndex: 71,
          creatorComputeIndex: 76,
          hasCuda: true,
          hasHardwareAv1: true,
          confidence: 'MEASURED' as const,
          sourceSummary: 'Seed',
        },
      },
      {
        id: 'p2',
        name: 'MSI RTX 4070 Ti SUPER 16GB',
        brand: 'MSI',
        category: 'GPU' as const,
        priceVnd: 22_000_000,
        vramGb: 16,
        tdpWatts: 285,
        benchmarkScore: 19800,
        isEstimated: false,
        benchmarkProfile: {
          gaming1080pIndex: 114,
          gaming1440pIndex: 120,
          creatorComputeIndex: 118,
          hasCuda: true,
          hasHardwareAv1: true,
          confidence: 'MEASURED' as const,
          sourceSummary: 'Seed',
        },
      },
    ];
    const unknownNv = resolver.resolve(
      {
        name: 'Zotac GeForce RTX 5999 Future 16GB',
        brand: 'Zotac',
        category: 'GPU',
        priceVnd: 16_000_000,
        vramGb: 16,
        tdpWatts: 220,
      },
      peers,
    );
    expect(unknownNv.isEstimated).toBe(true);
    expect(unknownNv.estimationMethod).toContain('k-NN');
    expect(unknownNv.benchmarkProfile?.hasCuda).toBe(true);
    expect(unknownNv.benchmarkProfile?.creatorComputeIndex).toBeGreaterThan(70);

    // Tier 3: Admin explicit override
    const overridden = resolver.resolve({
      name: 'Custom Workstation GPU',
      brand: 'NVIDIA',
      category: 'GPU',
      priceVnd: 30_000_000,
      overrideProfile: {
        gaming1080pIndex: 90,
        gaming1440pIndex: 95,
        creatorComputeIndex: 150,
        hasCuda: true,
        hasHardwareAv1: true,
        confidence: 'MEASURED',
        sourceSummary: 'Lab Verified',
      },
    });
    expect(overridden.isEstimated).toBe(false);
    expect(overridden.benchmarkProfile?.creatorComputeIndex).toBe(150);
  });

  it('3) Context-aware Tier 2 skips redundant Wi-Fi card when Mainboard has integrated Wi-Fi & respects HDD 2TB spec', () => {
    const catalog = buildBaseCatalog();
    const solver = new OptimizationSolver();
    const results = solver.solve({
      components: catalog,
      workload: WL_3D_AI,
      budgetVnd: 45_000_000,
      objectivePolicy: 'BEST_BALANCED',
      includeAddons: ['EXPANSION_CARD', 'HDD'],
      addonSpecs: [{ category: 'HDD', minCapacityGb: 2000, quantity: 1 }],
      topK: 1,
    });

    const best = results[0]!;
    expect(best.slots.mainboard.hasIntegratedWifi).toBe(true);
    expect(best.addons.some((a) => a.component.category === 'EXPANSION_CARD')).toBe(false);
    expect(best.advisoryNotes?.some((n) => /wi-?fi/i.test(n))).toBe(true);
    const hdd = best.addons.find((a) => a.component.category === 'HDD');
    expect(hdd?.component.hddCapacityGb).toBe(2000);
  });

  it('4) Surplus budget policy upgrades cleanly on 60M 3D build & respects diminishing-returns cap on 40M office_igpu', () => {
    const catalog = buildBaseCatalog();
    const solver = new OptimizationSolver();

    const high3d = solver.solve({
      components: catalog,
      workload: WL_3D_AI,
      budgetVnd: 60_000_000,
      objectivePolicy: 'BEST_BALANCED',
      topK: 1,
    })[0]!;
    expect(high3d.surplusAdvice).toBeTruthy();
    expect(high3d.surplusAdvice!.surplusVnd).toBeGreaterThan(3_000_000);
    expect(high3d.surplusAdvice!.recommendedUpgrades.length).toBeGreaterThan(0);

    const office40 = solver.solve({
      components: catalog,
      workload: WL_OFFICE,
      budgetVnd: 40_000_000,
      objectivePolicy: 'BEST_BALANCED',
      useIgpu: true,
      topK: 1,
    })[0]!;
    // Must NEVER waste 40M office budget on 64GB RAM or 2TB SSD
    expect(office40.slots.ram.ramCapacityGb).toBeLessThanOrEqual(16);
    expect(office40.slots.ssd.ssdCapacityGb).toBeLessThanOrEqual(1000);
    expect(office40.surplusAdvice).toBeTruthy();
  });

  it('5) Zero-tech consultative loop extracts experience desires, resolves mentioned parts, audits 3 layers, and renders FACT_RENDERER fallback', async () => {
    const catalog = buildBaseCatalog();
    const state = createDefaultRequirementState();
    const extracted = extractMultiSlotRequirements(
      'Mình làm 3D kiến trúc, ngân sách 20 triệu, phòng ngủ chạy êm, màn sắc nét chuẩn màu, chuột mượt nhẹ, thêm HDD 2TB và 3 quạt case, bạn bảo lấy i5-14600K với main H610 và RTX 4070 SUPER',
      state,
    );

    expect(extracted.nextState.budgetVnd).toBe(20_000_000);
    expect(extracted.nextState.experienceFilters?.minMonitorSrgb).toBe(99);
    expect(extracted.nextState.experienceFilters?.preferErgonomicMouse).toBe(true);
    expect(extracted.nextState.experienceFilters?.preferQuiet).toBe(true);
    expect(extracted.nextState.addonSpecs?.some((s) => s.category === 'HDD' && s.minCapacityGb === 2000)).toBe(true);
    expect(extracted.nextState.addonSpecs?.some((s) => s.category === 'CASE_FAN' && s.quantity === 3)).toBe(true);

    const mentioned = resolveMentionedParts(
      'bạn bảo lấy i5-14600K với main H610 và RTX 4070 SUPER',
      catalog,
    );
    expect(mentioned.some((p) => p.id === 'cpu-14600k')).toBe(true);
    expect(mentioned.some((p) => p.id === 'mb-h610')).toBe(true);
    expect(mentioned.some((p) => p.id === 'gpu-4070s')).toBe(true);

    const auditSvc = new AdvisoryAuditService();
    const factSheet = auditSvc.audit({
      mentionedParts: mentioned,
      state: extracted.nextState,
      workload: WL_3D_AI,
      activeComponents: catalog,
      budgetVnd: 20_000_000,
    });
    expect(factSheet.findings.some((f) => f.code === 'WARN_VRM_CPU_MISMATCH')).toBe(true);
    expect(factSheet.findings.some((f) => f.code === 'WARN_BUDGET_OVERFLOW')).toBe(true);
    expect(factSheet.keepMentionsBudgetGapVnd).toBeGreaterThan(0);

    const llm = new GeminiLlmAdapter({ apiKey: '' });
    const advisory = await llm.generateSalesAdvisory({
      userMessage: 'bạn bảo lấy i5-14600K với main H610 và RTX 4070 SUPER',
      factSheet,
    });
    expect(advisory.source).toBe('FACT_RENDERER');
    expect(advisory.summaryText).toContain('H610');
  });

  it('6) Full HTTP integration: /api/assistant/chat advisory + surplus, /api/compatibility/check, /api/assistant/explain-build, and /api/builds/custom with quantities', async () => {
    // Use real UUIDs so Zod .uuid() validations run identically to production
    const uuidOf = (key: string) => {
      const hex = crypto.createHash('sha256').update(key).digest('hex');
      return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
    };

    const baseCatalog = buildBaseCatalog().map((c) => ({
      ...c,
      id: uuidOf(c.id),
      createdAt: new Date(),
      updatedAt: new Date(),
      benchmarkProfileJson: c.benchmarkProfile ?? null,
    }));
    const byKey = (k: string) => uuidOf(k);
    const workloads = [WL_3D_AI, WL_OFFICE].map((w) => ({
      ...w,
      createdAt: new Date(),
      updatedAt: new Date(),
    }));

    const buildStore = new Map<string, Record<string, unknown>>();
    const convStore = new Map<string, Record<string, unknown>>();

    const mockPrisma = {
      component: {
        findMany: async ({ where }: { where?: { id?: { in?: string[] }; category?: string; isActive?: boolean; stockQuantity?: { gt?: number } } } = {}) => {
          let rows = [...baseCatalog];
          if (where?.id?.in) rows = rows.filter((r) => where.id!.in!.includes(r.id));
          if (where?.category) rows = rows.filter((r) => r.category === where.category);
          if (where?.isActive) rows = rows.filter((r) => r.isActive);
          if (where?.stockQuantity?.gt !== undefined) {
            rows = rows.filter((r) => r.stockQuantity > where.stockQuantity!.gt!);
          }
          return rows;
        },
        findUnique: async ({ where }: { where: { id?: string; externalSku?: string } }) =>
          baseCatalog.find((r) => (where.id ? r.id === where.id : r.externalSku === where.externalSku)) ?? null,
      },
      workload: {
        findMany: async () => workloads,
        findUnique: async ({ where }: { where: { id: string } }) =>
          workloads.find((w) => w.id === where.id) ?? null,
      },
      build: {
        create: async ({ data }: { data: Record<string, unknown> }) => {
          const rec = {
            id: crypto.randomUUID(),
            ruleVersion: 'R1-R10-v2.0',
            isPublic: true,
            createdAt: new Date(),
            ...data,
          };
          buildStore.set(rec.id as string, rec);
          return rec;
        },
        findUnique: async ({ where }: { where: { id: string } }) =>
          buildStore.get(where.id) ?? null,
      },
      conversationContext: {
        findUnique: async ({ where }: { where: { id: string } }) =>
          convStore.get(where.id) ?? null,
        create: async ({ data }: { data: Record<string, unknown> }) => {
          const rec = { ...data, createdAt: new Date(), updatedAt: new Date() };
          convStore.set(String(data.id), rec);
          return rec;
        },
        upsert: async ({ where, update, create }: { where: { id: string }; update: Record<string, unknown>; create: Record<string, unknown> }) => {
          const existing = convStore.get(where.id);
          const next = existing ? { ...existing, ...update, updatedAt: new Date() } : { ...create, createdAt: new Date(), updatedAt: new Date() };
          convStore.set(where.id, next);
          return next;
        },
      },
      auditLog: {
        create: async ({ data }: { data: Record<string, unknown> }) => ({ id: crypto.randomUUID(), ...data }),
      },
    } as unknown as PrismaClient;

    const app = createApp({ prisma: mockPrisma });

    // (A) Zero-tech consultative flow on /api/assistant/chat
    const convId = crypto.randomUUID();
    const chatRes = await request(app)
      .post('/api/assistant/chat')
      .send({
        conversationId: convId,
        skipInterview: true,
        message: 'Mình làm 3D kiến trúc, ngân sách 32 triệu, bạn bảo lấy i5-14600K với main H610 và RTX 4070 SUPER',
      });
    expect(chatRes.status).toBe(200);
    expect(chatRes.body.data.salesAdvisory?.hasFindings).toBe(true);
    expect(chatRes.body.data.salesAdvisory.options.map((o: { id: string }) => o.id)).toEqual([
      'TECH_RECOMMENDED',
      'KEEP_MENTIONS',
    ]);
    expect(chatRes.body.data.build).toBeTruthy();

    const keepOpt = chatRes.body.data.salesAdvisory.options.find(
      (o: { id: string }) => o.id === 'KEEP_MENTIONS',
    );
    const keepRes = await request(app)
      .post('/api/assistant/chat')
      .send({
        conversationId: convId,
        message: keepOpt.title,
        requirementOverride: keepOpt.requirementOverride,
      });
    expect(keepRes.status).toBe(200);
    // At 32M, keeping i5-14600K + RTX 4070 SUPER requires DDR5 B760M + 32GB -> returns 200 with tradeoffOptions
    const nextBudget =
      keepRes.body.data.build?.totalPriceVnd ??
      keepRes.body.data.tradeoffOptions?.find((t: { id: string }) => t.id === 'INCREASE_BUDGET')?.estimatedPriceVnd;
    expect(nextBudget).toBeGreaterThan(32_000_000);

    const keepFundedRes = await request(app)
      .post('/api/assistant/chat')
      .send({
        conversationId: convId,
        message: 'Chấp nhận nâng ngân sách để giữ CPU và GPU đã chọn',
        requirementOverride: {
          ...keepOpt.requirementOverride,
          budgetVnd: Math.ceil(nextBudget / 1_000_000) * 1_000_000,
        },
      });
    expect(keepFundedRes.status).toBe(200);
    expect(keepFundedRes.body.data.build).toBeTruthy();
    expect(
      keepFundedRes.body.data.build.slots.some((s: { componentId: string }) => s.componentId === byKey('cpu-14600k')),
    ).toBe(true);
    expect(
      keepFundedRes.body.data.build.slots.some((s: { componentId: string }) => s.componentId === byKey('gpu-4070s')),
    ).toBe(true);

    // (B) Surplus advice at 60M on /api/assistant/chat + 1-click upgrade action
    const surplusRes = await request(app)
      .post('/api/assistant/chat')
      .send({
        conversationId: crypto.randomUUID(),
        message: '3D kiến trúc 60 triệu',
        requirementOverride: {
          workloadId: '3d_render_ai',
          budgetVnd: 60_000_000,
          clearPinnedSlots: true,
          includePeripherals: [],
        },
      });
    expect(surplusRes.status).toBe(200);
    expect(surplusRes.body.data.surplusAdvice).toBeTruthy();
    expect(surplusRes.body.data.surplusAdvice.recommendedUpgrades.length).toBeGreaterThan(0);

    // (C) /api/compatibility/check with quantities: RAM x2 fails R2 on 2-slot H610M, passes on 4-slot B760M
    const r2FailRes = await request(app)
      .post('/api/compatibility/check')
      .send({
        componentIds: {
          cpuId: byKey('cpu-14600k'),
          mainId: byKey('mb-h610'),
          ramId: byKey('ram-d4-16'),
        },
        quantities: { RAM: 2, SSD: 1 },
      });
    expect(r2FailRes.status).toBe(200);
    expect(r2FailRes.body.data.issues.some((i: { ruleId: string }) => i.ruleId === 'R2')).toBe(true);

    const compatOkRes = await request(app)
      .post('/api/compatibility/check')
      .send({
        componentIds: {
          cpuId: byKey('cpu-14600k'),
          mainId: byKey('mb-b760-wifi'),
          ramId: byKey('ram-d5-16'),
          gpuId: byKey('gpu-4070s'),
          psuId: byKey('psu-750g'),
          caseId: byKey('case-matx'),
          coolerId: byKey('cooler-dual'),
          ssdId: byKey('ssd-1000'),
        },
        quantities: { RAM: 2, SSD: 2 },
        workloadId: '3d_render_ai',
      });
    expect(compatOkRes.status).toBe(200);
    expect(compatOkRes.body.data.isCompatible).toBe(true);

    // (D) /api/assistant/explain-build accepts quantities (Bug #1 regression test!)
    const explainRes = await request(app)
      .post('/api/assistant/explain-build')
      .send({
        componentIds: {
          cpuId: byKey('cpu-14600k'),
          mainId: byKey('mb-b760-wifi'),
          ramId: byKey('ram-d5-16'),
          gpuId: byKey('gpu-4070s'),
          psuId: byKey('psu-750g'),
          caseId: byKey('case-matx'),
          coolerId: byKey('cooler-dual'),
          ssdId: byKey('ssd-1000'),
        },
        quantities: { RAM: 2, SSD: 2 },
        workloadId: '3d_render_ai',
      });
    expect(explainRes.status).toBe(200);
    expect(explainRes.body.data.summary).toBeTruthy();

    // (E) /api/builds/custom persists RAM/SSD quantity=2 with unit prices & accurate totalPriceVnd (Bug #3 regression test!)
    const customRes = await request(app)
      .post('/api/builds/custom')
      .send({
        componentIds: {
          cpuId: byKey('cpu-14600k'),
          mainId: byKey('mb-b760-wifi'),
          ramId: byKey('ram-d5-16'),
          gpuId: byKey('gpu-4070s'),
          psuId: byKey('psu-750g'),
          caseId: byKey('case-matx'),
          coolerId: byKey('cooler-dual'),
          ssdId: byKey('ssd-1000'),
        },
        quantities: { RAM: 2, SSD: 2 },
        workloadId: '3d_render_ai',
      });
    expect(customRes.status).toBe(201);
    const ramSlot = customRes.body.data.slots.find((s: { category: string }) => s.category === 'RAM');
    const ssdSlot = customRes.body.data.slots.find((s: { category: string }) => s.category === 'SSD');
    expect(ramSlot.quantity).toBe(2);
    expect(ssdSlot.quantity).toBe(2);
    expect(ramSlot.priceVnd).toBe(1_490_000);
    expect(ssdSlot.priceVnd).toBe(1_890_000);
    const expectedTotal =
      7_490_000 + 4_390_000 + 2 * 1_490_000 + 16_490_000 + 2_690_000 + 1_390_000 + 950_000 + 2 * 1_890_000;
    expect(customRes.body.data.totalPriceVnd).toBe(expectedTotal);

    // (F) Bug 1 regression: follow-up natural message without hardware mentions MUST NOT replay stale salesAdvisory
    const followUpConvId = crypto.randomUUID();
    const turn1Res = await request(app)
      .post('/api/assistant/chat')
      .send({
        conversationId: followUpConvId,
        skipInterview: true,
        message: 'Mình làm 3D kiến trúc, ngân sách 32 triệu, bạn bảo lấy i5-14600K với main H610 và RTX 4070 SUPER',
      });
    expect(turn1Res.status).toBe(200);
    expect(turn1Res.body.data.salesAdvisory?.hasFindings).toBe(true);

    const turn2Res = await request(app)
      .post('/api/assistant/chat')
      .send({
        conversationId: followUpConvId,
        message: 'Đổi ngân sách lên 45 triệu kèm màn hình',
      });
    expect(turn2Res.status).toBe(200);
    expect(turn2Res.body.data.build).toBeTruthy();
    expect(turn2Res.body.data.salesAdvisory).toBeUndefined();
    expect(turn2Res.body.data.requirementState?.mentionedPartIds).toBeUndefined();
  });

  it('Regression: AdvisoryAuditService honors DUAL_TOWER coolerType and resolveMentionedParts matches dynamic catalog model tokens', () => {
    const cpu14600k = makeComp({
      id: 'cpu-14600k-dt',
      name: 'Intel Core i5-14600K',
      brand: 'Intel',
      category: 'CPU',
      priceVnd: 7_490_000,
      socket: 'LGA1700',
      tdpWatts: 125,
      hasIntegratedGpu: true,
      benchmarkScore: 22400,
    });
    const peerlessAssassin = makeComp({
      id: 'clr-pa-dt',
      name: 'Thermalright Peerless Assassin 120 SE',
      brand: 'Thermalright',
      category: 'COOLER',
      priceVnd: 950_000,
      coolerType: 'DUAL_TOWER',
      coolerHeightMm: 155,
      supportedSockets: ['LGA1700', 'AM4', 'AM5'],
    });
    const workload3d: WorkloadRecord = {
      id: '3d_render_ai',
      name: '3D Kiến trúc & AI Local',
      description: 'Render 3D',
      alphaCpu: 0.3,
      betaPerf: 0.55,
      betaFit: 0.25,
      betaValue: 0.2,
      minRamGb: 32,
      minVramGb: 12,
      minSsdGb: 1000,
    };

    // Bug 2 regression: DUAL_TOWER without PA120/DUAL in name MUST NOT trigger WARN_COOLER_TDP_MISMATCH
    const auditSvc = new AdvisoryAuditService();
    const factSheet = auditSvc.audit({
      mentionedParts: [cpu14600k, peerlessAssassin],
      state: createDefaultRequirementState(),
      workload: workload3d,
      activeComponents: [cpu14600k, peerlessAssassin],
      budgetVnd: 35_000_000,
    });
    expect(factSheet.findings.some((f) => f.code === 'WARN_COOLER_TDP_MISMATCH')).toBe(false);

    // Bug 4 regression: dynamic tokens for newly added catalog models NOT in static modelPatterns
    const dynamicCatalog: ComponentRecord[] = [
      makeComp({
        id: 'cpu-9800x3d',
        name: 'AMD Ryzen 7 9800X3D',
        brand: 'AMD',
        category: 'CPU',
        priceVnd: 12_990_000,
        socket: 'AM5',
      }),
      makeComp({
        id: 'mb-b850m',
        name: 'MSI PRO B850M-P WIFI',
        brand: 'MSI',
        category: 'MAINBOARD',
        priceVnd: 4_890_000,
        socket: 'AM5',
      }),
      makeComp({
        id: 'gpu-5070ti',
        name: 'Gigabyte GeForce RTX 5070 Ti Windforce 16GB',
        brand: 'Gigabyte',
        category: 'GPU',
        priceVnd: 23_990_000,
        vramGb: 16,
      }),
      makeComp({
        id: 'ram-ddr5-32',
        name: 'Corsair Vengeance 32GB (2x16GB) DDR5 6000MHz CL36',
        brand: 'Corsair',
        category: 'RAM',
        priceVnd: 2_690_000,
        ramType: 'DDR5',
      }),
      makeComp({
        id: 'psu-750',
        name: 'Corsair RM750e 750W 80+ Gold ATX 3.0',
        brand: 'Corsair',
        category: 'PSU',
        priceVnd: 2_590_000,
        psuWattage: 750,
      }),
    ];

    const matched = resolveMentionedParts(
      'Mình muốn lấy 9800X3D với B850 và RTX 5070 Ti',
      dynamicCatalog,
    );
    expect(matched.map((m) => m.id).sort()).toEqual(['cpu-9800x3d', 'gpu-5070ti', 'mb-b850m']);

    // Generic RAM/PSU specs must NOT trigger false-positive matches
    const noMatch = resolveMentionedParts('RAM 32GB DDR5 6000MHz và nguồn 750W', dynamicCatalog);
    expect(noMatch).toEqual([]);
  });
});
