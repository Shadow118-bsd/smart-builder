import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { ALL_SEED_COMPONENTS, SEED_WORKLOADS } from './catalog-data.js';
import { getCategorySlotGroup } from '../src/modules/catalog/contracts/index.js';
import { hashPassword } from '../src/shared/utils/password.js';

const prisma = new PrismaClient();

async function main() {
  for (const w of SEED_WORKLOADS) {
    await prisma.workload.upsert({
      where: { id: w.id },
      update: {
        name: w.name,
        description: w.description,
        alphaCpu: w.alphaCpu,
        betaPerf: w.betaPerf,
        betaFit: w.betaFit,
        betaValue: w.betaValue,
        minRamGb: w.minRamGb,
        minVramGb: w.minVramGb,
        minSsdGb: w.minSsdGb,
      },
      create: w,
    });
  }

  for (const c of ALL_SEED_COMPONENTS) {
    const slotGroup = c.slotGroup ?? getCategorySlotGroup(c.category);
    await prisma.component.upsert({
      where: { externalSku: c.externalSku },
      update: {
        name: c.name,
        brand: c.brand,
        category: c.category,
        slotGroup,
        priceVnd: c.priceVnd,
        stockQuantity: c.stockQuantity,
        imageUrl: c.imageUrl,
        colorTheme: c.colorTheme,
        specVerified: c.specVerified,
        specSource: c.specSource,
        socket: c.socket ?? null,
        tdpWatts: c.tdpWatts ?? null,
        ramType: c.ramType ?? null,
        ramSlots: c.ramSlots ?? null,
        ramSticks: c.ramSticks ?? null,
        ramCapacityGb: c.ramCapacityGb ?? null,
        formFactor: c.formFactor ?? null,
        supportedFormFactors: c.supportedFormFactors ?? [],
        psuWattage: c.psuWattage ?? null,
        psuEfficiency: c.psuEfficiency ?? null,
        pcie8PinCount: c.pcie8PinCount ?? null,
        has12vhpwr: c.has12vhpwr ?? null,
        eps8PinCount: c.eps8PinCount ?? null,
        gpuLengthMm: c.gpuLengthMm ?? null,
        maxGpuLengthMm: c.maxGpuLengthMm ?? null,
        vramGb: c.vramGb ?? null,
        coolerType: c.coolerType ?? null,
        coolerHeightMm: c.coolerHeightMm ?? null,
        maxCoolerHeightMm: c.maxCoolerHeightMm ?? null,
        radiatorSizeMm: c.radiatorSizeMm ?? null,
        supportedRadiatorSizesMm: c.supportedRadiatorSizesMm ?? [],
        supportedSockets: c.supportedSockets ?? [],
        ssdCapacityGb: c.ssdCapacityGb ?? null,
        ssdInterface: c.ssdInterface ?? null,
        hasIntegratedGpu: c.hasIntegratedGpu ?? null,
        igpuBenchmarkScore: c.igpuBenchmarkScore ?? null,
        driveBays35: c.driveBays35 ?? null,
        maxFans120mm: c.maxFans120mm ?? null,
        availablePcieSlots: c.availablePcieSlots ?? null,
        hasIntegratedWifi: c.hasIntegratedWifi ?? null,
        hddCapacityGb: c.hddCapacityGb ?? null,
        fanSizeMm: c.fanSizeMm ?? null,
        expansionType: c.expansionType ?? null,
        screenSizeInch: c.screenSizeInch ?? null,
        resolution: c.resolution ?? null,
        refreshRateHz: c.refreshRateHz ?? null,
        panelType: c.panelType ?? null,
        srgbCoverage: c.srgbCoverage ?? null,
        benchmarkScore: c.benchmarkScore ?? null,
        benchmarkSource: c.benchmarkSource ?? null,
        benchmarkVersion: c.benchmarkVersion ?? null,
        isEstimated: c.isEstimated ?? false,
        estimationMethod: c.estimationMethod ?? null,
        referenceComponentId: c.referenceComponentId ?? null,
      },
      create: {
        ...c,
        slotGroup,
        supportedFormFactors: c.supportedFormFactors ?? [],
        supportedRadiatorSizesMm: c.supportedRadiatorSizesMm ?? [],
        supportedSockets: c.supportedSockets ?? [],
        isEstimated: c.isEstimated ?? false,
      },
    });
  }

  // Soft-deactivate any legacy -TMP seed records so re-seeding an existing DB never shows duplicates
  const deactivatedTmp = await prisma.component.updateMany({
    where: { externalSku: { endsWith: '-TMP' }, isActive: true },
    data: { isActive: false },
  });

  await prisma.user.upsert({
    where: { email: 'user@smartpc.example' },
    update: {},
    create: {
      email: 'user@smartpc.example',
      fullName: 'Minh Khoa',
      passwordHash: hashPassword('UserDemo123!'),
      role: 'USER',
    },
  });

  await prisma.user.upsert({
    where: { email: 'admin@smartpc.example' },
    update: {},
    create: {
      email: 'admin@smartpc.example',
      fullName: 'Quản trị Kho PC',
      passwordHash: hashPassword('AdminDemo123!'),
      role: 'ADMIN',
    },
  });

  console.log(
    `Seeded ${SEED_WORKLOADS.length} workloads, ${ALL_SEED_COMPONENTS.length} official 3-tier components, deactivated ${deactivatedTmp.count} legacy -TMP records, and 2 demo users.`,
  );
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
