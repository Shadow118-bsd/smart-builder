import { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { ValidationAppError } from '../../../shared/errors/app-error.js';

const SafeImageUrlSchema = z
  .string()
  .trim()
  .refine(
    (val) =>
      val.startsWith('/assets/') ||
      val.startsWith('https://') ||
      val.startsWith('http://localhost'),
    'imageUrl phải là đường dẫn nội bộ /assets/ hoặc https:// hợp lệ',
  );

export const ImportComponentItemSchema = z
  .object({
    externalSku: z.string().trim().min(2).max(64),
    name: z.string().trim().min(2).max(200),
    brand: z.string().trim().min(1).max(80),
    category: z.enum([
      'CPU',
      'MAINBOARD',
      'RAM',
      'GPU',
      'PSU',
      'CASE',
      'COOLER',
      'SSD',
      'HDD',
      'CASE_FAN',
      'EXPANSION_CARD',
      'MONITOR',
      'KEYBOARD',
      'MOUSE',
      'AUDIO',
    ]),
    slotGroup: z.enum(['CORE', 'EXPANSION', 'PERIPHERAL']).optional(),
    priceVnd: z.number().int().positive(),
    stockQuantity: z.number().int().min(0).default(10),
    imageUrl: SafeImageUrlSchema.default('/assets/parts/cpu.svg'),
    colorTheme: z.enum(['BLACK', 'WHITE', 'SILVER', 'ANY']).default('BLACK'),
    specVerified: z.boolean().default(false),
    specSource: z.string().trim().max(120).optional(),
    socket: z.string().trim().nullable().optional(),
    tdpWatts: z.number().int().positive().nullable().optional(),
    ramType: z.string().trim().nullable().optional(),
    ramSlots: z.number().int().positive().nullable().optional(),
    ramSticks: z.number().int().positive().nullable().optional(),
    ramCapacityGb: z.number().int().positive().nullable().optional(),
    formFactor: z.string().trim().nullable().optional(),
    supportedFormFactors: z.array(z.string()).optional(),
    psuWattage: z.number().int().positive().nullable().optional(),
    psuEfficiency: z.string().trim().nullable().optional(),
    pcie8PinCount: z.number().int().min(0).nullable().optional(),
    has12vhpwr: z.boolean().nullable().optional(),
    eps8PinCount: z.number().int().min(0).nullable().optional(),
    gpuLengthMm: z.number().int().positive().nullable().optional(),
    maxGpuLengthMm: z.number().int().positive().nullable().optional(),
    vramGb: z.number().int().min(0).nullable().optional(),
    coolerType: z.string().trim().nullable().optional(),
    coolerHeightMm: z.number().int().positive().nullable().optional(),
    maxCoolerHeightMm: z.number().int().positive().nullable().optional(),
    radiatorSizeMm: z.number().int().positive().nullable().optional(),
    supportedRadiatorSizesMm: z.array(z.number().int().positive()).optional(),
    supportedSockets: z.array(z.string()).optional(),
    ssdCapacityGb: z.number().int().positive().nullable().optional(),
    ssdInterface: z.string().trim().nullable().optional(),
    hasIntegratedGpu: z.boolean().nullable().optional(),
    igpuBenchmarkScore: z.number().int().min(0).nullable().optional(),
    driveBays35: z.number().int().min(0).nullable().optional(),
    maxFans120mm: z.number().int().min(0).nullable().optional(),
    availablePcieSlots: z.number().int().min(0).nullable().optional(),
    hasIntegratedWifi: z.boolean().nullable().optional(),
    hddCapacityGb: z.number().int().positive().nullable().optional(),
    fanSizeMm: z.number().int().positive().nullable().optional(),
    expansionType: z.string().trim().nullable().optional(),
    screenSizeInch: z.number().positive().nullable().optional(),
    resolution: z.string().trim().nullable().optional(),
    refreshRateHz: z.number().int().positive().nullable().optional(),
    panelType: z.string().trim().nullable().optional(),
    srgbCoverage: z.number().int().min(0).max(100).nullable().optional(),
    benchmarkScore: z.number().int().positive().nullable().optional(),
    benchmarkSource: z.string().nullable().optional(),
    benchmarkVersion: z.string().nullable().optional(),
    isEstimated: z.boolean().optional(),
    estimationMethod: z.string().nullable().optional(),
    referenceComponentId: z.string().nullable().optional(),
  })
  .strict();

export const BulkImportPayloadSchema = z
  .object({
    sourceName: z.string().trim().min(1).max(100).default('External Feed'),
    items: z.array(ImportComponentItemSchema).min(1).max(200),
  })
  .strict();

export class CatalogSourceAdapter {
  constructor(private readonly prisma: PrismaClient) {}

  async importBatch(rawPayload: unknown) {
    const parsed = BulkImportPayloadSchema.safeParse(rawPayload);
    if (!parsed.success) {
      throw new ValidationAppError('INVALID_IMPORT_PAYLOAD', 'Dữ liệu nhập kho không hợp lệ', parsed.error.issues);
    }

    const { sourceName, items } = parsed.data;
    const now = new Date();
    let created = 0;
    let updated = 0;

    for (const item of items) {
      const existing = await this.prisma.component.findUnique({
        where: { externalSku: item.externalSku },
      });

      const data = {
        name: item.name,
        brand: item.brand,
        category: item.category,
        priceVnd: item.priceVnd,
        stockQuantity: item.stockQuantity,
        imageUrl: item.imageUrl,
        colorTheme: item.colorTheme,
        specVerified: item.specVerified,
        specSource: item.specSource ?? sourceName,
        priceSyncedAt: now,
        socket: item.socket ?? null,
        tdpWatts: item.tdpWatts ?? null,
        ramType: item.ramType ?? null,
        ramSlots: item.ramSlots ?? null,
        ramSticks: item.ramSticks ?? null,
        ramCapacityGb: item.ramCapacityGb ?? null,
        formFactor: item.formFactor ?? null,
        supportedFormFactors: item.supportedFormFactors ?? [],
        psuWattage: item.psuWattage ?? null,
        psuEfficiency: item.psuEfficiency ?? null,
        pcie8PinCount: item.pcie8PinCount ?? null,
        has12vhpwr: item.has12vhpwr ?? null,
        eps8PinCount: item.eps8PinCount ?? null,
        gpuLengthMm: item.gpuLengthMm ?? null,
        maxGpuLengthMm: item.maxGpuLengthMm ?? null,
        vramGb: item.vramGb ?? null,
        coolerType: item.coolerType ?? null,
        coolerHeightMm: item.coolerHeightMm ?? null,
        maxCoolerHeightMm: item.maxCoolerHeightMm ?? null,
        radiatorSizeMm: item.radiatorSizeMm ?? null,
        supportedRadiatorSizesMm: item.supportedRadiatorSizesMm ?? [],
        supportedSockets: item.supportedSockets ?? [],
        ssdCapacityGb: item.ssdCapacityGb ?? null,
        ssdInterface: item.ssdInterface ?? null,
        benchmarkScore: item.benchmarkScore ?? null,
        benchmarkSource: item.benchmarkSource ?? null,
        benchmarkVersion: item.benchmarkVersion ?? null,
        isEstimated: item.isEstimated ?? false,
        estimationMethod: item.estimationMethod ?? null,
        referenceComponentId: item.referenceComponentId ?? null,
      };

      if (existing) {
        // Keep admin-verified specs intact if incoming payload is unverified
        await this.prisma.component.update({
          where: { id: existing.id },
          data: existing.specVerified && !item.specVerified
            ? { priceVnd: item.priceVnd, stockQuantity: item.stockQuantity, imageUrl: item.imageUrl, priceSyncedAt: now }
            : data,
        });
        updated++;
      } else {
        await this.prisma.component.create({
          data: { externalSku: item.externalSku, ...data },
        });
        created++;
      }
    }

    return { sourceName, totalProcessed: items.length, created, updated };
  }
}
