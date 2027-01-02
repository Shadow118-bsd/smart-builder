import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import { SEED_COMPONENTS, SEED_WORKLOADS } from '../prisma/catalog-data.js';
import { aggregate } from '../src/shared/utils/core-quantity.js';
import { errorMiddleware } from '../src/shared/http/error.middleware.js';
import {
  getCategorySlotGroup,
  type CatalogQueryPort,
  type ComponentRecord,
  type WorkloadRecord,
} from '../src/modules/catalog/contracts/index.js';
import {
  CompatibilityEngine,
  createCompatibilityRouter,
} from '../src/modules/compatibility/index.js';

function makePart(sku: string, overrides: Partial<ComponentRecord> = {}): ComponentRecord {
  const seed = SEED_COMPONENTS.find((c) => c.externalSku === sku);
  if (!seed) throw new Error(`Seed SKU not found: ${sku}`);
  return {
    id: sku,
    externalSku: seed.externalSku,
    name: seed.name,
    brand: seed.brand,
    category: seed.category,
    slotGroup: seed.slotGroup ?? getCategorySlotGroup(seed.category),
    priceVnd: seed.priceVnd,
    stockQuantity: seed.stockQuantity,
    imageUrl: seed.imageUrl,
    colorTheme: seed.colorTheme,
    isActive: true,
    specVerified: seed.specVerified,
    specSource: seed.specSource,
    priceSyncedAt: null,
    socket: seed.socket ?? null,
    tdpWatts: seed.tdpWatts ?? null,
    ramType: seed.ramType ?? null,
    ramSlots: seed.ramSlots ?? null,
    ramSticks: seed.ramSticks ?? null,
    ramCapacityGb: seed.ramCapacityGb ?? null,
    formFactor: seed.formFactor ?? null,
    supportedFormFactors: seed.supportedFormFactors ?? [],
    psuWattage: seed.psuWattage ?? null,
    psuEfficiency: seed.psuEfficiency ?? null,
    pcie8PinCount: seed.pcie8PinCount ?? null,
    has12vhpwr: seed.has12vhpwr ?? null,
    eps8PinCount: seed.eps8PinCount ?? null,
    gpuLengthMm: seed.gpuLengthMm ?? null,
    maxGpuLengthMm: seed.maxGpuLengthMm ?? null,
    vramGb: seed.vramGb ?? null,
    coolerType: seed.coolerType ?? null,
    coolerHeightMm: seed.coolerHeightMm ?? null,
    maxCoolerHeightMm: seed.maxCoolerHeightMm ?? null,
    radiatorSizeMm: seed.radiatorSizeMm ?? null,
    supportedRadiatorSizesMm: seed.supportedRadiatorSizesMm ?? [],
    supportedSockets: seed.supportedSockets ?? [],
    ssdCapacityGb: seed.ssdCapacityGb ?? null,
    ssdInterface: seed.ssdInterface ?? null,
    hasIntegratedGpu: seed.hasIntegratedGpu ?? null,
    igpuBenchmarkScore: seed.igpuBenchmarkScore ?? null,
    driveBays35: seed.driveBays35 ?? null,
    maxFans120mm: seed.maxFans120mm ?? null,
    availablePcieSlots: seed.availablePcieSlots ?? null,
    hasIntegratedWifi: seed.hasIntegratedWifi ?? null,
    hddCapacityGb: seed.hddCapacityGb ?? null,
    fanSizeMm: seed.fanSizeMm ?? null,
    expansionType: seed.expansionType ?? null,
    screenSizeInch: seed.screenSizeInch ?? null,
    resolution: seed.resolution ?? null,
    refreshRateHz: seed.refreshRateHz ?? null,
    panelType: seed.panelType ?? null,
    srgbCoverage: seed.srgbCoverage ?? null,
    benchmarkScore: seed.benchmarkScore ?? null,
    benchmarkSource: seed.benchmarkSource ?? null,
    benchmarkVersion: seed.benchmarkVersion ?? null,
    isEstimated: seed.isEstimated ?? false,
    estimationMethod: seed.estimationMethod ?? null,
    referenceComponentId: seed.referenceComponentId ?? null,
    ...overrides,
  };
}

function validIntelBuild() {
  return {
    cpu: makePart('CPU-INT-12400F'),
    mainboard: makePart('MB-MSI-B760M-D4'),
    ram: makePart('RAM-KST-16G-D4'),
    gpu: makePart('GPU-NV-3060-12G'),
    psu: makePart('PSU-CM-650-V2'),
    casePart: makePart('CASE-MNT-AIR100'),
    cooler: makePart('CLR-TR-PA120'),
    ssd: makePart('SSD-WD-SN770-1T'),
  };
}

function validIgpuBuild() {
  return {
    cpu: makePart('CPU-INT-12400'),
    mainboard: makePart('MB-MSI-B760M-D4'),
    ram: makePart('RAM-KST-16G-D4'),
    gpu: null,
    psu: makePart('PSU-CM-650-V2'),
    casePart: makePart('CASE-MNT-AIR100'),
    cooler: makePart('CLR-TR-PA120'),
    ssd: makePart('SSD-WD-SN770-1T'),
    useIgpu: true,
  };
}

describe('Suite 1: CompatibilityEngine (R1–R10, iGPU, Soft Warnings & VerificationStatus)', () => {
  const engine = new CompatibilityEngine();

  describe('Group 1: Core Rules R1–R7 (Pass, Fail, Boundaries, Missing Specs & Multi-Issue)', () => {
    it('returns isCompatible=true and verificationStatus=VERIFIED when all 7 core rules pass', () => {
      const res = engine.evaluate(validIntelBuild());
      expect(res.isCompatible).toBe(true);
      expect(res.verificationStatus).toBe('VERIFIED');
      expect(res.checkedRules).toEqual(['R1', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7']);
      expect(res.issues).toHaveLength(0);
    });

    it('validates R1 CPU-Mainboard socket match, mismatch, and missing socket spec', () => {
      const mismatch = validIntelBuild();
      mismatch.mainboard = makePart('MB-MSI-B650M-P'); // AM5 mainboard with LGA1700 CPU
      mismatch.ram = makePart('RAM-CRS-32G-D5');
      const resMismatch = engine.evaluate(mismatch);
      expect(resMismatch.isCompatible).toBe(false);
      expect(resMismatch.verificationStatus).toBe('VERIFIED');
      expect(resMismatch.issues.some((i) => i.ruleId === 'R1')).toBe(true);

      const missingSocket = validIntelBuild();
      missingSocket.cpu = makePart('CPU-INT-12400F', { socket: null });
      const resMissing = engine.evaluate(missingSocket);
      expect(resMissing.isCompatible).toBe(true);
      expect(resMissing.verificationStatus).toBe('PARTIAL');
      expect(resMissing.checkedRules).not.toContain('R1');
      expect(resMissing.checkedRules).not.toContain('R7');
    });

    it('validates R2 RAM generation, exact slot boundary, quantities.RAM=2, simultaneous violations & missing spec', () => {
      // Exact slot boundary: 2 sticks on 2-slot board passes
      const boundaryPass = validIntelBuild();
      boundaryPass.mainboard = makePart('MB-ASROCK-H610M-D4'); // 2 DDR4 slots
      boundaryPass.ram = makePart('RAM-KST-16G-D4'); // 2 sticks
      expect(engine.evaluate(boundaryPass).isCompatible).toBe(true);

      // quantities.RAM = 2 via aggregate(): 4 sticks pass on B760M (4 slots), fail on H610M (2 slots)
      const doubleRamB760 = validIntelBuild();
      doubleRamB760.ram = aggregate(makePart('RAM-KST-16G-D4'), { RAM: 2 });
      expect(engine.evaluate(doubleRamB760).isCompatible).toBe(true);

      const doubleRamH610 = validIntelBuild();
      doubleRamH610.mainboard = makePart('MB-ASROCK-H610M-D4');
      doubleRamH610.ram = aggregate(makePart('RAM-KST-16G-D4'), { RAM: 2 });
      const resDoubleFail = engine.evaluate(doubleRamH610);
      expect(resDoubleFail.isCompatible).toBe(false);
      expect(resDoubleFail.issues.some((i) => i.ruleId === 'R2')).toBe(true);

      // Simultaneous type mismatch AND slot count exceeded -> emits 2 distinct R2 issues
      const bothFail = validIntelBuild();
      bothFail.mainboard = makePart('MB-ASROCK-H610M-D4', { ramSlots: 1 });
      bothFail.ram = makePart('RAM-CRS-32G-D5'); // DDR5 (2 sticks) vs DDR4 (1 slot)
      const resBoth = engine.evaluate(bothFail);
      expect(resBoth.isCompatible).toBe(false);
      expect(resBoth.issues.filter((i) => i.ruleId === 'R2')).toHaveLength(2);

      // Missing spec -> PARTIAL & omits R2
      const missingRam = validIntelBuild();
      missingRam.ram = makePart('RAM-KST-16G-D4', { ramSticks: null });
      const resMissing = engine.evaluate(missingRam);
      expect(resMissing.isCompatible).toBe(true);
      expect(resMissing.verificationStatus).toBe('PARTIAL');
      expect(resMissing.checkedRules).not.toContain('R2');
    });

    it('validates R3 Mainboard-Case form factor match, mismatch & missing spec', () => {
      const atxOk = validIntelBuild();
      atxOk.mainboard = makePart('MB-MSI-B760M-D4', { formFactor: 'ATX' });
      atxOk.casePart = makePart('CASE-NZXT-H5-FLOW'); // Supports ATX, mATX, ITX
      expect(engine.evaluate(atxOk).isCompatible).toBe(true);

      const mismatch = validIntelBuild();
      mismatch.mainboard = makePart('MB-MSI-B760M-D4', { formFactor: 'ATX' }); // mATX case
      const resMismatch = engine.evaluate(mismatch);
      expect(resMismatch.isCompatible).toBe(false);
      expect(resMismatch.issues.some((i) => i.ruleId === 'R3')).toBe(true);

      const emptySupport = validIntelBuild();
      emptySupport.casePart = makePart('CASE-MNT-AIR100', { supportedFormFactors: [] });
      const resEmpty = engine.evaluate(emptySupport);
      expect(resEmpty.verificationStatus).toBe('PARTIAL');
      expect(resEmpty.checkedRules).not.toContain('R3');
    });

    it('validates R4 PSU wattage exact boundary, addon loads, WARN_UNKNOWN_TDP, and missing psuWattage', () => {
      // CPU 65 + GPU 170 + Base 70 + (2*HDD 16 + 3*FAN 9 + 1*CARD 10 = 35) = 340W
      const addons = [
        { component: makePart('HDD-WD-BLUE-2TB'), quantity: 2 },
        { component: makePart('FAN-ARCTIC-P12'), quantity: 3 },
        { component: makePart('WIFI-TP-AX3000'), quantity: 1 },
      ];
      const exactPass = validIntelBuild();
      exactPass.psu = makePart('PSU-CM-650-V2', { psuWattage: 340 });
      expect(engine.evaluate({ ...exactPass, addons }).isCompatible).toBe(true);

      const oneWattShort = validIntelBuild();
      oneWattShort.psu = makePart('PSU-CM-650-V2', { psuWattage: 339 });
      const resShort = engine.evaluate({ ...oneWattShort, addons });
      expect(resShort.isCompatible).toBe(false);
      expect(resShort.issues.some((i) => i.ruleId === 'R4')).toBe(true);

      // Missing GPU TDP -> PARTIAL + WARN_UNKNOWN_TDP
      const noTdp = validIntelBuild();
      noTdp.gpu = makePart('GPU-NV-3060-12G', { tdpWatts: null });
      const resNoTdp = engine.evaluate(noTdp);
      expect(resNoTdp.verificationStatus).toBe('PARTIAL');
      expect(resNoTdp.checkedRules).not.toContain('R4');
      expect(resNoTdp.warnings.some((w) => w.code === 'WARN_UNKNOWN_TDP')).toBe(true);

      // Missing ONLY psuWattage -> PARTIAL, omits R4, MUST NOT emit WARN_UNKNOWN_TDP
      const noPsuWatt = validIntelBuild();
      noPsuWatt.psu = makePart('PSU-CM-650-V2', { psuWattage: null });
      const resNoPsuWatt = engine.evaluate(noPsuWatt);
      expect(resNoPsuWatt.verificationStatus).toBe('PARTIAL');
      expect(resNoPsuWatt.checkedRules).not.toContain('R4');
      expect(resNoPsuWatt.warnings.some((w) => w.code === 'WARN_UNKNOWN_TDP')).toBe(false);
    });

    it('validates R5 EPS 8-pin, 12VHPWR native/adapter fallback, PCIe boundary, simultaneous errors & missing spec', () => {
      // Native 12VHPWR passes even with only 1 PCIe 8-pin
      const native12v = validIntelBuild();
      native12v.gpu = makePart('GPU-NV-4070S-12G');
      native12v.psu = makePart('PSU-CRS-750-GL', { pcie8PinCount: 1, has12vhpwr: true });
      expect(engine.evaluate(native12v).isCompatible).toBe(true);

      // 12VHPWR GPU with non-12VHPWR PSU: 2 PCIe 8-pin passes, 1 fails
      const adapterPass = validIntelBuild();
      adapterPass.gpu = makePart('GPU-NV-4070S-12G');
      adapterPass.psu = makePart('PSU-CM-650-V2', { pcie8PinCount: 2, has12vhpwr: false });
      expect(engine.evaluate(adapterPass).isCompatible).toBe(true);

      const adapterFail = validIntelBuild();
      adapterFail.gpu = makePart('GPU-NV-4070S-12G');
      adapterFail.psu = makePart('PSU-CM-650-V2', { pcie8PinCount: 1, has12vhpwr: false });
      expect(engine.evaluate(adapterFail).issues.some((i) => i.ruleId === 'R5')).toBe(true);

      // Non-12VHPWR exact PCIe boundary
      const pcieExact = validIntelBuild();
      pcieExact.gpu = makePart('GPU-AMD-7700XT-12G'); // 2 PCIe 8-pin
      pcieExact.psu = makePart('PSU-MSI-550BN', { pcie8PinCount: 2, psuWattage: 650 });
      expect(engine.evaluate(pcieExact).isCompatible).toBe(true);

      // Simultaneous EPS 8-pin shortage AND PCIe shortage -> emits 2 R5 issues
      const bothFail = validIntelBuild();
      bothFail.gpu = makePart('GPU-AMD-7700XT-12G'); // 2 PCIe 8-pin
      bothFail.psu = makePart('PSU-CM-650-V2', { eps8PinCount: 0, pcie8PinCount: 1, has12vhpwr: false });
      const resBoth = engine.evaluate(bothFail);
      expect(resBoth.isCompatible).toBe(false);
      expect(resBoth.issues.filter((i) => i.ruleId === 'R5')).toHaveLength(2);

      // Missing connector spec -> PARTIAL & omits R5
      const missingSpec = validIntelBuild();
      missingSpec.psu = makePart('PSU-CM-650-V2', { eps8PinCount: null });
      const resMissing = engine.evaluate(missingSpec);
      expect(resMissing.verificationStatus).toBe('PARTIAL');
      expect(resMissing.checkedRules).not.toContain('R5');
    });

    it('validates R6 GPU length clearance exact boundary, overflow & missing spec', () => {
      const exact = validIntelBuild();
      exact.gpu = makePart('GPU-NV-4060TI-16G', { gpuLengthMm: 280 });
      exact.casePart = makePart('CASE-XIG-NYX3F'); // maxGpuLengthMm = 280
      expect(engine.evaluate(exact).isCompatible).toBe(true);

      const overflow = validIntelBuild();
      overflow.gpu = makePart('GPU-NV-4060TI-16G', { gpuLengthMm: 281 });
      overflow.casePart = makePart('CASE-XIG-NYX3F');
      expect(engine.evaluate(overflow).issues.some((i) => i.ruleId === 'R6')).toBe(true);

      const missing = validIntelBuild();
      missing.casePart = makePart('CASE-XIG-NYX3F', { maxGpuLengthMm: null });
      const resMissing = engine.evaluate(missing);
      expect(resMissing.verificationStatus).toBe('PARTIAL');
      expect(resMissing.checkedRules).not.toContain('R6');
    });

    it('validates R7 cooler socket, air height boundary, AIO radiator, simultaneous errors & early partial checks', () => {
      // Exact air height boundary pass vs +1mm fail
      const airExact = validIntelBuild();
      airExact.cooler = makePart('CLR-TR-PA120', { coolerHeightMm: 161 });
      airExact.casePart = makePart('CASE-MNT-AIR100'); // maxCoolerHeightMm = 161
      expect(engine.evaluate(airExact).isCompatible).toBe(true);

      const airTall = validIntelBuild();
      airTall.cooler = makePart('CLR-TR-PA120', { coolerHeightMm: 162 });
      airTall.casePart = makePart('CASE-MNT-AIR100');
      expect(engine.evaluate(airTall).issues.some((i) => i.ruleId === 'R7')).toBe(true);

      // AIO radiator supported vs unsupported
      const aioOk = validIntelBuild();
      aioOk.cooler = makePart('CLR-DC-LS520'); // 240mm
      aioOk.casePart = makePart('CASE-MNT-AIR100'); // [120, 240]
      expect(engine.evaluate(aioOk).isCompatible).toBe(true);

      const aioFail = validIntelBuild();
      aioFail.casePart = makePart('CASE-XIG-NYX3F', { supportedRadiatorSizesMm: [120] });
      aioFail.cooler = makePart('CLR-DC-LS520'); // 240mm AIO
      expect(engine.evaluate(aioFail).issues.some((i) => i.ruleId === 'R7')).toBe(true);

      // Simultaneous socket mismatch AND height overflow -> emits 2 R7 issues
      const bothFail = validIntelBuild();
      bothFail.cooler = makePart('CLR-TR-PA120', { supportedSockets: ['AM5'], coolerHeightMm: 180 });
      bothFail.casePart = makePart('CASE-MNT-AIR100'); // max 161
      const resBoth = engine.evaluate(bothFail);
      expect(resBoth.isCompatible).toBe(false);
      expect(resBoth.issues.filter((i) => i.ruleId === 'R7')).toHaveLength(2);

      // Early partial Workbench check: CPU + Cooler socket mismatch without Case
      const earlySocket = engine.evaluate({
        cpu: makePart('CPU-INT-12400F'),
        cooler: makePart('CLR-TR-PA120', { supportedSockets: ['AM5'] }),
      });
      expect(earlySocket.isCompatible).toBe(false);
      expect(earlySocket.verificationStatus).toBe('PARTIAL');
      expect(earlySocket.checkedRules).not.toContain('R7');
      expect(earlySocket.issues.some((i) => i.ruleId === 'R7')).toBe(true);

      // Early partial Workbench check: Case + Cooler height overflow without CPU
      const earlyHeight = engine.evaluate({
        casePart: makePart('CASE-XIG-NYX3F', { maxCoolerHeightMm: 145 }),
        cooler: makePart('CLR-TR-PA120'), // 155mm
      });
      expect(earlyHeight.isCompatible).toBe(false);
      expect(earlyHeight.verificationStatus).toBe('PARTIAL');
      expect(earlyHeight.checkedRules).not.toContain('R7');
      expect(earlyHeight.issues.some((i) => i.ruleId === 'R7')).toBe(true);

      // Missing coolerType -> PARTIAL & omits R7
      const noType = validIntelBuild();
      noType.cooler = makePart('CLR-TR-PA120', { coolerType: null });
      const resNoType = engine.evaluate(noType);
      expect(resNoType.verificationStatus).toBe('PARTIAL');
      expect(resNoType.checkedRules).not.toContain('R7');
    });
  });

  describe('Group 2: useIgpu Branch', () => {
    it('passes VERIFIED with 7 core slots + iGPU CPU and exempts GPU length & PCIe checks', () => {
      const intelIgpu = engine.evaluate({
        ...validIgpuBuild(),
        psu: makePart('PSU-MSI-550BN', { psuWattage: 135, pcie8PinCount: 0, has12vhpwr: false }),
      });
      expect(intelIgpu.isCompatible).toBe(true);
      expect(intelIgpu.verificationStatus).toBe('VERIFIED');
      expect(intelIgpu.checkedRules).toEqual(['R1', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7']);

      const amdIgpu = engine.evaluate({
        ...validIgpuBuild(),
        cpu: makePart('CPU-AMD-8600G'),
        mainboard: makePart('MB-MSI-B650M-P'),
        ram: makePart('RAM-CRS-32G-D5'),
      });
      expect(amdIgpu.isCompatible).toBe(true);
      expect(amdIgpu.verificationStatus).toBe('VERIFIED');
    });

    it('fails R4 immediately when CPU lacks iGPU — both with PSU and without PSU (partial Workbench)', () => {
      const fullNoIgpu = validIgpuBuild();
      fullNoIgpu.cpu = makePart('CPU-INT-12400F'); // hasIntegratedGpu: false
      const resFull = engine.evaluate(fullNoIgpu);
      expect(resFull.isCompatible).toBe(false);
      expect(resFull.verificationStatus).toBe('VERIFIED');
      expect(resFull.issues.some((i) => i.ruleId === 'R4')).toBe(true);

      const earlyNoIgpu = engine.evaluate({
        cpu: makePart('CPU-INT-12400F'),
        useIgpu: true,
      });
      expect(earlyNoIgpu.isCompatible).toBe(false);
      expect(earlyNoIgpu.verificationStatus).toBe('PARTIAL');
      expect(earlyNoIgpu.checkedRules).not.toContain('R4');
      expect(earlyNoIgpu.issues.some((i) => i.ruleId === 'R4' && i.message.includes('iGPU'))).toBe(true);
    });

    it('handles missing hasIntegratedGpu, underpowered PSU, missing EPS, missing CPU TDP & missing Case under useIgpu', () => {
      const unknownIgpu = validIgpuBuild();
      unknownIgpu.cpu = makePart('CPU-INT-12400', { hasIntegratedGpu: null });
      const resUnknown = engine.evaluate(unknownIgpu);
      expect(resUnknown.verificationStatus).toBe('PARTIAL');
      expect(resUnknown.checkedRules).not.toContain('R4');

      const lowWatt = validIgpuBuild();
      lowWatt.psu = makePart('PSU-CM-650-V2', { psuWattage: 134 }); // needs 65 + 70 = 135W
      expect(engine.evaluate(lowWatt).issues.some((i) => i.ruleId === 'R4')).toBe(true);

      const noEps = validIgpuBuild();
      noEps.psu = makePart('PSU-CM-650-V2', { eps8PinCount: 0 });
      expect(engine.evaluate(noEps).issues.some((i) => i.ruleId === 'R5')).toBe(true);

      const noCpuTdp = validIgpuBuild();
      noCpuTdp.cpu = makePart('CPU-INT-12400', { tdpWatts: null });
      const resNoTdp = engine.evaluate(noCpuTdp);
      expect(resNoTdp.verificationStatus).toBe('PARTIAL');
      expect(resNoTdp.warnings.some((w) => w.code === 'WARN_UNKNOWN_TDP')).toBe(true);

      const noCase = validIgpuBuild();
      const resNoCase = engine.evaluate({ ...noCase, casePart: null });
      expect(resNoCase.verificationStatus).toBe('PARTIAL');
      expect(resNoCase.checkedRules).not.toContain('R6');
    });

    it('ignores useIgpu flag when a discrete GPU is installed', () => {
      const withDiscrete = {
        ...validIntelBuild(),
        useIgpu: true,
        psu: makePart('PSU-CM-650-V2', { psuWattage: 200 }), // OK for iGPU (135W), fails discrete (305W)
      };
      const res = engine.evaluate(withDiscrete);
      expect(res.isCompatible).toBe(false);
      expect(res.issues.some((i) => i.ruleId === 'R4')).toBe(true);
    });
  });

  describe('Group 3: Tier 2 Expansion Rules (R8–R10) & WARN_REDUNDANT_WIFI', () => {
    it('omits R8–R10 from checkedRules when no addons are attached and stays VERIFIED', () => {
      const res = engine.evaluate(validIntelBuild());
      expect(res.checkedRules).not.toContain('R8');
      expect(res.checkedRules).not.toContain('R9');
      expect(res.checkedRules).not.toContain('R10');
      expect(res.verificationStatus).toBe('VERIFIED');
    });

    it('validates R8 HDD bays exact boundary, summed rows, driveBays35=0, and null spec', () => {
      const exact = engine.evaluate({
        ...validIntelBuild(),
        addons: [
          { component: makePart('HDD-WD-BLUE-2TB'), quantity: 1 },
          { component: makePart('HDD-WD-BLUE-2TB'), quantity: 1 },
        ],
      });
      expect(exact.isCompatible).toBe(true);
      expect(exact.checkedRules).toContain('R8');

      const zeroBay = engine.evaluate({
        ...validIntelBuild(),
        casePart: makePart('CASE-MNT-AIR100', { driveBays35: 0 }),
        addons: [{ component: makePart('HDD-WD-BLUE-2TB'), quantity: 1 }],
      });
      expect(zeroBay.isCompatible).toBe(false);
      expect(zeroBay.issues.some((i) => i.ruleId === 'R8')).toBe(true);

      const nullBay = engine.evaluate({
        ...validIntelBuild(),
        casePart: makePart('CASE-MNT-AIR100', { driveBays35: null }),
        addons: [{ component: makePart('HDD-WD-BLUE-2TB'), quantity: 1 }],
      });
      expect(nullBay.isCompatible).toBe(true);
      expect(nullBay.verificationStatus).toBe('PARTIAL');
      expect(nullBay.checkedRules).not.toContain('R8');
    });

    it('validates R9 Case fans exact boundary, overflow, and null spec', () => {
      const pass = engine.evaluate({
        ...validIntelBuild(),
        addons: [{ component: makePart('FAN-ARCTIC-P12'), quantity: 6 }],
      });
      expect(pass.isCompatible).toBe(true);
      expect(pass.checkedRules).toContain('R9');

      const fail = engine.evaluate({
        ...validIntelBuild(),
        addons: [{ component: makePart('FAN-ARCTIC-P12'), quantity: 7 }],
      });
      expect(fail.isCompatible).toBe(false);
      expect(fail.issues.some((i) => i.ruleId === 'R9')).toBe(true);

      const missing = engine.evaluate({
        ...validIntelBuild(),
        casePart: makePart('CASE-MNT-AIR100', { maxFans120mm: null }),
        addons: [{ component: makePart('FAN-ARCTIC-P12'), quantity: 2 }],
      });
      expect(missing.verificationStatus).toBe('PARTIAL');
      expect(missing.checkedRules).not.toContain('R9');
    });

    it('validates R10 PCIe expansion slots and WARN_REDUNDANT_WIFI (including hyphenated Wi-Fi names)', () => {
      // MB-MSI-B760M-D4 has availablePcieSlots=2 and hasIntegratedWifi=true
      const passWithWifiWarn = engine.evaluate({
        ...validIntelBuild(),
        addons: [
          {
            component: makePart('WIFI-TP-AX3000', {
              expansionType: null,
              name: 'TP-Link Archer TX3000E Wi-Fi 6 PCIe',
            }),
            quantity: 2,
          },
        ],
      });
      expect(passWithWifiWarn.isCompatible).toBe(true);
      expect(passWithWifiWarn.checkedRules).toContain('R10');
      expect(passWithWifiWarn.warnings.some((w) => w.code === 'WARN_REDUNDANT_WIFI')).toBe(true);

      const failSlots = engine.evaluate({
        ...validIntelBuild(),
        addons: [{ component: makePart('WIFI-TP-AX3000'), quantity: 3 }],
      });
      expect(failSlots.isCompatible).toBe(false);
      expect(failSlots.issues.some((i) => i.ruleId === 'R10')).toBe(true);

      const missingSlots = engine.evaluate({
        ...validIntelBuild(),
        mainboard: makePart('MB-MSI-B760M-D4', { availablePcieSlots: null }),
        addons: [{ component: makePart('WIFI-TP-AX3000'), quantity: 1 }],
      });
      expect(missingSlots.verificationStatus).toBe('PARTIAL');
      expect(missingSlots.checkedRules).not.toContain('R10');

      // Non-Wi-Fi board OR non-Wi-Fi card -> no WARN_REDUNDANT_WIFI
      const nonWifiBoard = engine.evaluate({
        ...validIntelBuild(),
        mainboard: makePart('MB-ASROCK-H610M-D4'), // hasIntegratedWifi: false
        addons: [{ component: makePart('WIFI-TP-AX3000'), quantity: 1 }],
      });
      expect(nonWifiBoard.warnings.some((w) => w.code === 'WARN_REDUNDANT_WIFI')).toBe(false);

      const captureCard = engine.evaluate({
        ...validIntelBuild(),
        addons: [
          {
            component: makePart('WIFI-TP-AX3000', {
              name: 'Elgato 4K60 Pro Capture Card',
              expansionType: 'CAPTURE_CARD',
            }),
            quantity: 1,
          },
        ],
      });
      expect(captureCard.warnings.some((w) => w.code === 'WARN_REDUNDANT_WIFI')).toBe(false);
    });
  });

  describe('Group 4: Tier 3 Peripherals & Soft Warnings', () => {
    it('emits WARN_MONITOR_RES_GPU_MISMATCH for 2K/QHD/4K/UHD/>=144Hz on iGPU or weak GPU only', () => {
      const qhdOnIgpu = engine.evaluate({
        ...validIgpuBuild(),
        peripherals: [makePart('MON-ASUS-27QHD-180', { resolution: 'QHD' })],
      });
      expect(qhdOnIgpu.isCompatible).toBe(true);
      expect(qhdOnIgpu.warnings.some((w) => w.code === 'WARN_MONITOR_RES_GPU_MISMATCH')).toBe(true);

      const uhdOnWeakGpu = engine.evaluate({
        ...validIntelBuild(),
        gpu: makePart('GPU-AMD-6600-8G', { benchmarkScore: 6000 }),
        peripherals: [makePart('MON-DELL-27QHD-SRGB', { resolution: 'UHD', refreshRateHz: 60 })],
      });
      expect(uhdOnWeakGpu.isCompatible).toBe(true);
      expect(uhdOnWeakGpu.warnings.some((w) => w.code === 'WARN_MONITOR_RES_GPU_MISMATCH')).toBe(true);

      // Capable GPU (>= 7500) -> no warning
      const capableGpu = engine.evaluate({
        ...validIntelBuild(), // RTX 3060 score 8800
        peripherals: [makePart('MON-ASUS-27QHD-180')],
      });
      expect(capableGpu.warnings.some((w) => w.code === 'WARN_MONITOR_RES_GPU_MISMATCH')).toBe(false);

      // 1080p 75Hz monitor on iGPU -> no warning
      const basicMon = engine.evaluate({
        ...validIgpuBuild(),
        peripherals: [makePart('MON-LG-24FHD-144', { resolution: '1080p', refreshRateHz: 75 })],
      });
      expect(basicMon.warnings.some((w) => w.code === 'WARN_MONITOR_RES_GPU_MISMATCH')).toBe(false);

      // Non-monitor peripherals never fail compatibility
      const nonMonitors = engine.evaluate({
        ...validIntelBuild(),
        peripherals: [
          makePart('KB-KEYCHRON-K2'),
          makePart('MS-LOGI-G304'),
          makePart('AUD-HYPERX-CLOUD2'),
        ],
      });
      expect(nonMonitors.isCompatible).toBe(true);
      expect(nonMonitors.verificationStatus).toBe('VERIFIED');
    });

    it('emits WARN_ESTIMATED_BENCHMARK naming affected slots across Tier 1, Tier 2, and Tier 3 parts and WARN_INCOMPLETE_SLOTS when core missing', () => {
      const estTier1 = validIntelBuild();
      estTier1.gpu = makePart('GPU-NV-4060TI-16G');
      const warn1 = engine
        .evaluate(estTier1)
        .warnings.find((w) => w.code === 'WARN_ESTIMATED_BENCHMARK');
      expect(warn1?.message).toBe(
        'GPU đang dùng điểm hiệu năng ước lượng.',
      );

      const estTier2 = engine.evaluate({
        ...validIntelBuild(),
        addons: [{ component: makePart('HDD-WD-BLUE-2TB', { isEstimated: true }), quantity: 1 }],
      });
      expect(
        estTier2.warnings.find((w) => w.code === 'WARN_ESTIMATED_BENCHMARK')?.message,
      ).toBe('Ổ cứng HDD đang dùng điểm hiệu năng ước lượng.');

      const estTier3 = engine.evaluate({
        ...validIntelBuild(),
        peripherals: [makePart('KB-KEYCHRON-K2', { isEstimated: true })],
      });
      expect(
        estTier3.warnings.find((w) => w.code === 'WARN_ESTIMATED_BENCHMARK')?.message,
      ).toBe('Bàn phím đang dùng điểm hiệu năng ước lượng.');

      const estMulti = engine.evaluate({
        ...validIntelBuild(),
        gpu: makePart('GPU-NV-4060TI-16G'),
        addons: [{ component: makePart('HDD-WD-BLUE-2TB', { isEstimated: true }), quantity: 1 }],
      });
      expect(
        estMulti.warnings.find((w) => w.code === 'WARN_ESTIMATED_BENCHMARK')?.message,
      ).toBe('GPU, Ổ cứng HDD đang dùng điểm hiệu năng ước lượng.');

      const incomplete = engine.evaluate({
        cpu: makePart('CPU-AMD-7600'),
        mainboard: makePart('MB-MSI-B650M-P'),
      });
      expect(incomplete.isCompatible).toBe(true);
      expect(incomplete.verificationStatus).toBe('PARTIAL');
      expect(incomplete.checkedRules).toEqual(['R1']);
      expect(incomplete.warnings.some((w) => w.code === 'WARN_INCOMPLETE_SLOTS')).toBe(true);
    });

    it('emits WARN_VRM_CPU_MISMATCH for high-TDP CPU on entry chipset mainboard only (non-blocking)', () => {
      const highTdpOnEntry = engine.evaluate({
        ...validIntelBuild(),
        cpu: makePart('CPU-INT-14600K', { tdpWatts: 125 }),
        mainboard: makePart('MB-ASROCK-H610M-D4'),
      });
      expect(highTdpOnEntry.isCompatible).toBe(true);
      expect(highTdpOnEntry.warnings.some((w) => w.code === 'WARN_VRM_CPU_MISMATCH')).toBe(true);

      const highTdpOnMid = engine.evaluate({
        ...validIntelBuild(),
        cpu: makePart('CPU-INT-14600K', { tdpWatts: 125 }),
        mainboard: makePart('MB-MSI-B760M-D4'),
      });
      expect(highTdpOnMid.warnings.some((w) => w.code === 'WARN_VRM_CPU_MISMATCH')).toBe(false);
    });

    it('emits WARN_COOLER_TDP_MISMATCH for high-TDP CPU on single-tower air cooler only (non-blocking)', () => {
      const weakCooler = engine.evaluate({
        ...validIntelBuild(),
        cpu: makePart('CPU-INT-14600K', { tdpWatts: 125 }),
        cooler: makePart('CLR-ID-SE214', { coolerType: 'SINGLE_TOWER' }),
      });
      expect(weakCooler.isCompatible).toBe(true);
      expect(weakCooler.warnings.some((w) => w.code === 'WARN_COOLER_TDP_MISMATCH')).toBe(true);

      const dualTower = engine.evaluate({
        ...validIntelBuild(),
        cpu: makePart('CPU-INT-14600K', { tdpWatts: 125 }),
        cooler: makePart('CLR-TR-PA120', { coolerType: 'DUAL_TOWER' }),
      });
      expect(dualTower.warnings.some((w) => w.code === 'WARN_COOLER_TDP_MISMATCH')).toBe(false);

      const aioCooler = engine.evaluate({
        ...validIntelBuild(),
        cpu: makePart('CPU-INT-14600K', { tdpWatts: 125 }),
        cooler: makePart('CLR-DC-LS520', { coolerType: 'AIO' }),
      });
      expect(aioCooler.warnings.some((w) => w.code === 'WARN_COOLER_TDP_MISMATCH')).toBe(false);
    });

    it('emits WARN_PSU_HEADROOM_LOW between 1.0x and 1.25x required wattage for both discrete GPU and useIgpu', () => {
      // Discrete: CPU 65 + GPU 170 + base 70 = 305W; 1.25x = 382W
      const discreteTight = engine.evaluate({
        ...validIntelBuild(),
        psu: makePart('PSU-CM-650-V2', { psuWattage: 350 }),
      });
      expect(discreteTight.isCompatible).toBe(true);
      expect(discreteTight.warnings.some((w) => w.code === 'WARN_PSU_HEADROOM_LOW')).toBe(true);

      const discreteSafe = engine.evaluate({
        ...validIntelBuild(),
        psu: makePart('PSU-CM-650-V2', { psuWattage: 400 }),
      });
      expect(discreteSafe.warnings.some((w) => w.code === 'WARN_PSU_HEADROOM_LOW')).toBe(false);

      // useIgpu: CPU 65 + base 70 = 135W; 1.25x = 169W
      const igpuTight = engine.evaluate({
        ...validIgpuBuild(),
        psu: makePart('PSU-MSI-550BN', { psuWattage: 150, pcie8PinCount: 0, has12vhpwr: false }),
      });
      expect(igpuTight.isCompatible).toBe(true);
      expect(igpuTight.warnings.some((w) => w.code === 'WARN_PSU_HEADROOM_LOW')).toBe(true);

      const igpuSafe = engine.evaluate({
        ...validIgpuBuild(),
        psu: makePart('PSU-MSI-550BN', { psuWattage: 200, pcie8PinCount: 0, has12vhpwr: false }),
      });
      expect(igpuSafe.warnings.some((w) => w.code === 'WARN_PSU_HEADROOM_LOW')).toBe(false);
    });
  });

  describe('Group 5: All 4 Truth-Table States (isCompatible × verificationStatus)', () => {
    it('covers (true, VERIFIED), (false, VERIFIED), (true, PARTIAL), and (false, PARTIAL)', () => {
      // (true, VERIFIED)
      const tv = engine.evaluate(validIntelBuild());
      expect(tv.isCompatible).toBe(true);
      expect(tv.verificationStatus).toBe('VERIFIED');

      // (false, VERIFIED)
      const fv = engine.evaluate({
        ...validIntelBuild(),
        mainboard: makePart('MB-MSI-B650M-P'),
        ram: makePart('RAM-CRS-32G-D5'),
      });
      expect(fv.isCompatible).toBe(false);
      expect(fv.verificationStatus).toBe('VERIFIED');

      // (true, PARTIAL): R1–R7 verified, R8 missing driveBays35
      const tp = engine.evaluate({
        ...validIntelBuild(),
        casePart: makePart('CASE-MNT-AIR100', { driveBays35: null }),
        addons: [{ component: makePart('HDD-WD-BLUE-2TB'), quantity: 1 }],
      });
      expect(tp.isCompatible).toBe(true);
      expect(tp.verificationStatus).toBe('PARTIAL');
      expect(tp.checkedRules).toEqual(['R1', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7']);

      // (false, PARTIAL): Hard R6 conflict + unverified R4 TDP
      const fp = engine.evaluate({
        ...validIntelBuild(),
        gpu: makePart('GPU-NV-4060TI-16G', { tdpWatts: null, gpuLengthMm: 350 }),
      });
      expect(fp.isCompatible).toBe(false);
      expect(fp.verificationStatus).toBe('PARTIAL');
      expect(fp.issues.some((i) => i.ruleId === 'R6')).toBe(true);
    });
  });
});

describe('Group 6: POST /api/compatibility/check HTTP Integration Tests', () => {
  const uuidFor = (index: number) =>
    `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`;

  function createTestApi() {
    const skuToUuid = new Map<string, string>();
    const records: ComponentRecord[] = SEED_COMPONENTS.map((seed, idx) => {
      const id = uuidFor(idx + 1);
      skuToUuid.set(seed.externalSku, id);
      return makePart(seed.externalSku, { id });
    });
    const byId = new Map(records.map((r) => [r.id, r]));
    const workloads: WorkloadRecord[] = SEED_WORKLOADS.map((w) => ({ ...w }));

    const fakeCatalog: CatalogQueryPort = {
      findComponents: async () => records,
      findComponentById: async (id) => byId.get(id) ?? null,
      findComponentsByIds: async (ids) => ids.map((id) => byId.get(id)).filter((x): x is ComponentRecord => Boolean(x)),
      findWorkloadById: async (id) => workloads.find((w) => w.id === id) ?? null,
      listWorkloads: async () => workloads,
    };

    const app = express();
    app.use(express.json());
    app.use('/api/compatibility', createCompatibilityRouter({} as PrismaClient, { catalog: fakeCatalog }));
    app.use(errorMiddleware);

    return { app, idOf: (sku: string) => skuToUuid.get(sku)!, partOf: (sku: string) => byId.get(skuToUuid.get(sku)!)! };
  }

  it('evaluates full 3-tier build with quantities, splits PC vs peripheral prices, and returns FULL scores', async () => {
    const { app, idOf, partOf } = createTestApi();
    const res = await request(app)
      .post('/api/compatibility/check')
      .send({
        componentIds: {
          cpuId: idOf('CPU-INT-12400F'),
          mainId: idOf('MB-MSI-B760M-D4'),
          ramId: idOf('RAM-KST-16G-D4'),
          gpuId: idOf('GPU-NV-3060-12G'),
          psuId: idOf('PSU-CM-650-V2'),
          caseId: idOf('CASE-MNT-AIR100'),
          coolerId: idOf('CLR-TR-PA120'),
          ssdId: idOf('SSD-WD-SN770-1T'),
        },
        quantities: { RAM: 2, SSD: 2 },
        addons: [
          { componentId: idOf('HDD-WD-BLUE-2TB'), quantity: 1 },
          { componentId: idOf('FAN-ARCTIC-P12'), quantity: 2 },
          { componentId: idOf('WIFI-TP-AX3000'), quantity: 1 },
        ],
        peripheralIds: [idOf('MON-ASUS-27QHD-180'), idOf('KB-KEYCHRON-K2')],
        workloadId: 'gaming_1080p',
      });

    expect(res.status).toBe(200);
    const data = res.body.data;
    expect(data.isCompatible).toBe(true);
    expect(data.verificationStatus).toBe('VERIFIED');
    expect(data.filledSlotsCount).toBe(8);
    expect(data.checkedRules).toEqual(['R1', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7', 'R8', 'R9', 'R10']);
    expect(data.scores.benchmarkStatus).toBe('FULL');

    const expectedPeriphs =
      partOf('MON-ASUS-27QHD-180').priceVnd + partOf('KB-KEYCHRON-K2').priceVnd;
    expect(data.peripheralsTotalPriceVnd).toBe(expectedPeriphs);
    expect(data.totalPriceVnd).toBe(data.pcTotalPriceVnd + data.peripheralsTotalPriceVnd);
  });

  it('supports useIgpu with gpuId=null (filledSlotsCount=8, VERIFIED) and partial Workbench builds (PARTIAL_LIVE)', async () => {
    const { app, idOf } = createTestApi();
    const igpuRes = await request(app)
      .post('/api/compatibility/check')
      .send({
        componentIds: {
          cpuId: idOf('CPU-INT-12400'),
          mainId: idOf('MB-MSI-B760M-D4'),
          ramId: idOf('RAM-KST-16G-D4'),
          gpuId: null,
          psuId: idOf('PSU-CM-650-V2'),
          caseId: idOf('CASE-MNT-AIR100'),
          coolerId: idOf('CLR-TR-PA120'),
          ssdId: idOf('SSD-WD-SN770-1T'),
        },
        useIgpu: true,
        workloadId: 'non_existent_workload',
      });

    expect(igpuRes.status).toBe(200);
    expect(igpuRes.body.data.isCompatible).toBe(true);
    expect(igpuRes.body.data.verificationStatus).toBe('VERIFIED');
    expect(igpuRes.body.data.filledSlotsCount).toBe(8);

    const partialRes = await request(app)
      .post('/api/compatibility/check')
      .send({
        componentIds: {
          cpuId: idOf('CPU-INT-12400F'),
          ramId: idOf('RAM-KST-16G-D4'),
        },
      });
    expect(partialRes.status).toBe(200);
    expect(partialRes.body.data.verificationStatus).toBe('PARTIAL');
    expect(partialRes.body.data.filledSlotsCount).toBe(2);
    expect(partialRes.body.data.scores.benchmarkStatus).toBe('PARTIAL_LIVE');
  });

  it('deduplicates peripheralIds and merges duplicate addon entries', async () => {
    const { app, idOf, partOf } = createTestApi();
    const monId = idOf('MON-ASUS-27QHD-180');
    const hddId = idOf('HDD-WD-BLUE-2TB');

    const res = await request(app)
      .post('/api/compatibility/check')
      .send({
        componentIds: { cpuId: idOf('CPU-INT-12400'), caseId: idOf('CASE-MNT-AIR100') },
        useIgpu: true,
        addons: [
          { componentId: hddId, quantity: 2 },
          { componentId: hddId, quantity: 1 }, // Merged = 3 > 2 bays -> R8 fail
        ],
        peripheralIds: [monId, monId],
      });

    expect(res.status).toBe(200);
    expect(res.body.data.peripheralsTotalPriceVnd).toBe(partOf('MON-ASUS-27QHD-180').priceVnd);
    const monWarnings = res.body.data.warnings.filter(
      (w: { code: string }) => w.code === 'WARN_MONITOR_RES_GPU_MISMATCH',
    );
    expect(monWarnings).toHaveLength(1);
    expect(res.body.data.issues.some((i: { ruleId: string }) => i.ruleId === 'R8')).toBe(true);
  });

  it('rejects empty payload, missing UUIDs, category mismatches, unknown fields & invalid quantities', async () => {
    const { app, idOf } = createTestApi();

    const emptyRes = await request(app)
      .post('/api/compatibility/check')
      .send({ componentIds: {} });
    expect(emptyRes.status).toBe(400);
    expect(emptyRes.body.error.code).toBe('INVALID_COMPONENT_IDS');

    const missingUuid = '99999999-9999-4999-8999-999999999999';
    const missingRes = await request(app)
      .post('/api/compatibility/check')
      .send({ componentIds: { cpuId: missingUuid } });
    expect(missingRes.status).toBe(400);
    expect(missingRes.body.error.code).toBe('INVALID_COMPONENT_IDS');
    expect(missingRes.body.error.details.missingIds).toEqual([missingUuid]);

    const wrongCoreRes = await request(app)
      .post('/api/compatibility/check')
      .send({ componentIds: { cpuId: idOf('GPU-NV-3060-12G') } });
    expect(wrongCoreRes.status).toBe(400);
    expect(wrongCoreRes.body.error.code).toBe('INVALID_COMPONENT_IDS');

    const wrongAddonRes = await request(app)
      .post('/api/compatibility/check')
      .send({
        componentIds: {},
        addons: [{ componentId: idOf('CPU-INT-12400F'), quantity: 1 }],
      });
    expect(wrongAddonRes.status).toBe(400);
    expect(wrongAddonRes.body.error.code).toBe('INVALID_COMPONENT_IDS');

    const wrongPeriphRes = await request(app)
      .post('/api/compatibility/check')
      .send({
        componentIds: {},
        peripheralIds: [idOf('HDD-WD-BLUE-2TB')],
      });
    expect(wrongPeriphRes.status).toBe(400);
    expect(wrongPeriphRes.body.error.code).toBe('INVALID_COMPONENT_IDS');

    const addonOverflowRes = await request(app)
      .post('/api/compatibility/check')
      .send({
        componentIds: {},
        addons: [
          { componentId: idOf('FAN-ARCTIC-P12'), quantity: 8 },
          { componentId: idOf('FAN-ARCTIC-P12'), quantity: 5 },
        ],
      });
    expect(addonOverflowRes.status).toBe(400);
    expect(addonOverflowRes.body.error.code).toBe('INVALID_COMPONENT_IDS');

    const extraFieldRes = await request(app)
      .post('/api/compatibility/check')
      .send({ componentIds: { cpuId: idOf('CPU-INT-12400F') }, isAdmin: true });
    expect(extraFieldRes.status).toBe(400);
    expect(extraFieldRes.body.error.code).toBe('VALIDATION_ERROR');

    const badQtyRes = await request(app)
      .post('/api/compatibility/check')
      .send({ componentIds: { ramId: idOf('RAM-KST-16G-D4') }, quantities: { RAM: 3 } });
    expect(badQtyRes.status).toBe(400);
    expect(badQtyRes.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('Regression: R5 rejects a 3x8-pin 12VHPWR GPU on a 2x8-pin non-12VHPWR PSU', () => {
    const build = validIntelBuild();
    build.gpu = makePart('GPU-NV-4070S-12G', {
      has12vhpwr: true,
      pcie8PinCount: 3,
      tdpWatts: 320,
    });
    build.psu = {
      ...build.psu!,
      psuWattage: 750,
      has12vhpwr: false,
      pcie8PinCount: 2,
      eps8PinCount: 1,
    };
    const res = new CompatibilityEngine().evaluate(build);
    expect(res.isCompatible).toBe(false);
    expect(res.issues.some((i) => i.ruleId === 'R5')).toBe(true);
  });
});
