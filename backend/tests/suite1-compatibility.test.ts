import { describe, expect, it } from 'vitest';
import { SEED_COMPONENTS } from '../prisma/catalog-data.js';
import type { ComponentRecord } from '../src/modules/catalog/contracts/index.js';
import { CompatibilityEngine } from '../src/modules/compatibility/index.js';

function makePart(sku: string, overrides: Partial<ComponentRecord> = {}): ComponentRecord {
  const seed = SEED_COMPONENTS.find((c) => c.externalSku === sku);
  if (!seed) throw new Error(`Seed SKU not found: ${sku}`);
  return {
    id: sku,
    externalSku: seed.externalSku,
    name: seed.name,
    brand: seed.brand,
    category: seed.category,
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

describe('Suite 1: CompatibilityEngine (R1–R7 & VerificationStatus)', () => {
  const engine = new CompatibilityEngine();

  it('returns isCompatible=true and verificationStatus=VERIFIED when all 7 rules pass', () => {
    const res = engine.evaluate(validIntelBuild());
    expect(res.isCompatible).toBe(true);
    expect(res.verificationStatus).toBe('VERIFIED');
    expect(res.checkedRules).toEqual(['R1', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7']);
    expect(res.issues).toHaveLength(0);
  });

  it('detects R1 CPU-Mainboard socket mismatch (VERIFIED fail)', () => {
    const build = validIntelBuild();
    build.mainboard = makePart('MB-MSI-B650M-P'); // AM5 mainboard with LGA1700 CPU
    build.ram = makePart('RAM-CRS-32G-D5');
    const res = engine.evaluate(build);
    expect(res.isCompatible).toBe(false);
    expect(res.verificationStatus).toBe('VERIFIED');
    expect(res.issues.some((i) => i.ruleId === 'R1')).toBe(true);
  });

  it('detects R2 RAM generation and slot count violations', () => {
    const build = validIntelBuild();
    build.ram = makePart('RAM-CRS-32G-D5'); // DDR5 on DDR4 board
    const res = engine.evaluate(build);
    expect(res.isCompatible).toBe(false);
    expect(res.issues.some((i) => i.ruleId === 'R2')).toBe(true);

    const buildSlots = validIntelBuild();
    buildSlots.mainboard = makePart('MB-ASROCK-H610M-D4', { ramSlots: 1 });
    const resSlots = engine.evaluate(buildSlots);
    expect(resSlots.isCompatible).toBe(false);
    expect(resSlots.issues.some((i) => i.ruleId === 'R2')).toBe(true);
  });

  it('detects R3 Mainboard-Case form factor mismatch', () => {
    const build = validIntelBuild();
    build.mainboard = makePart('MB-MSI-B760M-D4', { formFactor: 'ATX' }); // mATX case
    const res = engine.evaluate(build);
    expect(res.isCompatible).toBe(false);
    expect(res.issues.some((i) => i.ruleId === 'R3')).toBe(true);
  });

  it('detects R4 PSU wattage insufficiency and R5 connector shortage', () => {
    const build = validIntelBuild();
    build.gpu = makePart('GPU-NV-4070S-12G', { tdpWatts: 300, pcie8PinCount: 3, has12vhpwr: false });
    build.psu = makePart('PSU-MSI-550BN', { psuWattage: 400, pcie8PinCount: 2, has12vhpwr: false });
    const res = engine.evaluate(build);
    expect(res.isCompatible).toBe(false);
    expect(res.issues.some((i) => i.ruleId === 'R4')).toBe(true);
    expect(res.issues.some((i) => i.ruleId === 'R5')).toBe(true);
  });

  it('detects R6 GPU length clearance & R7 cooler height / AIO radiator clearance', () => {
    const build = validIntelBuild();
    build.casePart = makePart('CASE-XIG-NYX3F', {
      maxGpuLengthMm: 220,
      maxCoolerHeightMm: 145,
      supportedRadiatorSizesMm: [120],
    });
    build.gpu = makePart('GPU-NV-4060TI-16G'); // 281mm > 220mm
    build.cooler = makePart('CLR-TR-PA120'); // 155mm > 145mm
    const res = engine.evaluate(build);
    expect(res.isCompatible).toBe(false);
    expect(res.issues.some((i) => i.ruleId === 'R6')).toBe(true);
    expect(res.issues.some((i) => i.ruleId === 'R7')).toBe(true);

    const aioBuild = validIntelBuild();
    aioBuild.casePart = makePart('CASE-XIG-NYX3F', { supportedRadiatorSizesMm: [120] });
    aioBuild.cooler = makePart('CLR-DC-LS520'); // 240mm AIO
    const aioRes = engine.evaluate(aioBuild);
    expect(aioRes.isCompatible).toBe(false);
    expect(aioRes.issues.some((i) => i.ruleId === 'R7')).toBe(true);
  });

  it('handles PARTIAL verificationStatus (missing TDP -> checkedRules omits R4 + WARN_UNKNOWN_TDP) and PARTIAL+fail', () => {
    const partialOk = validIntelBuild();
    partialOk.gpu = makePart('GPU-NV-3060-12G', { tdpWatts: null });
    const resOk = engine.evaluate(partialOk);
    expect(resOk.isCompatible).toBe(true);
    expect(resOk.verificationStatus).toBe('PARTIAL');
    expect(resOk.checkedRules).not.toContain('R4');
    expect(resOk.warnings.some((w) => w.code === 'WARN_UNKNOWN_TDP')).toBe(true);

    // Case 4: Hard conflict + unverified rule -> isCompatible=false & verificationStatus=PARTIAL
    const partialFail = validIntelBuild();
    partialFail.gpu = makePart('GPU-NV-4060TI-16G', { tdpWatts: null, gpuLengthMm: 350 });
    const resFail = engine.evaluate(partialFail);
    expect(resFail.isCompatible).toBe(false);
    expect(resFail.verificationStatus).toBe('PARTIAL');
    expect(resFail.issues.some((i) => i.ruleId === 'R6')).toBe(true);
  });

  it('emits WARN_ESTIMATED_BENCHMARK and supports partial Custom Workbench checks', () => {
    const est = validIntelBuild();
    est.gpu = makePart('GPU-NV-4060TI-16G');
    const resEst = engine.evaluate(est);
    expect(resEst.warnings.some((w) => w.code === 'WARN_ESTIMATED_BENCHMARK')).toBe(true);

    const workbenchPartial = engine.evaluate({
      cpu: makePart('CPU-AMD-7600'),
      mainboard: makePart('MB-MSI-B650M-P'),
    });
    expect(workbenchPartial.isCompatible).toBe(true);
    expect(workbenchPartial.verificationStatus).toBe('PARTIAL');
    expect(workbenchPartial.checkedRules).toEqual(['R1']);
  });
});
