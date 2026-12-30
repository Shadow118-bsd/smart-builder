import { Prisma, PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { ValidationAppError } from '../../../shared/errors/app-error.js';
import { getCategorySlotGroup } from '../contracts/index.js';
import {
  BenchmarkResolverService,
  type BenchmarkPeer,
} from '../domain/benchmark-resolver.service.js';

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

const BenchmarkProfileSchema = z
  .object({
    singleCoreIndex: z.number().positive().max(300).optional(),
    multiCoreIndex: z.number().positive().max(400).optional(),
    igpuIndex: z.number().min(0).max(200).optional(),
    gaming1080pIndex: z.number().positive().max(300).optional(),
    gaming1440pIndex: z.number().positive().max(300).optional(),
    creatorComputeIndex: z.number().positive().max(300).optional(),
    hasCuda: z.boolean().optional(),
    hasHardwareAv1: z.boolean().optional(),
    confidence: z.enum(['MEASURED', 'ESTIMATED']).default('MEASURED'),
    sourceSummary: z.string().trim().min(1).max(200).default('Admin Verified'),
  })
  .strict();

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
    ramSpeedMhz: z.number().int().positive().nullable().optional(),
    casLatency: z.number().int().positive().nullable().optional(),
    isEcc: z.boolean().nullable().optional(),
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
    benchmarkProfile: BenchmarkProfileSchema.nullable().optional(),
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

const CsvImportEnvelopeSchema = z
  .object({
    sourceName: z.string().trim().min(1).max(100).default('CSV Import'),
    csvText: z.string().trim().min(1).max(500_000),
  })
  .strict();

const NUMERIC_CSV_FIELDS = new Set([
  'priceVnd',
  'stockQuantity',
  'tdpWatts',
  'ramSlots',
  'ramSticks',
  'ramCapacityGb',
  'ramSpeedMhz',
  'casLatency',
  'psuWattage',
  'pcie8PinCount',
  'eps8PinCount',
  'gpuLengthMm',
  'maxGpuLengthMm',
  'vramGb',
  'coolerHeightMm',
  'maxCoolerHeightMm',
  'radiatorSizeMm',
  'ssdCapacityGb',
  'igpuBenchmarkScore',
  'driveBays35',
  'maxFans120mm',
  'availablePcieSlots',
  'hddCapacityGb',
  'fanSizeMm',
  'screenSizeInch',
  'refreshRateHz',
  'srgbCoverage',
  'benchmarkScore',
]);

const BOOLEAN_CSV_FIELDS = new Set([
  'specVerified',
  'has12vhpwr',
  'hasIntegratedGpu',
  'hasIntegratedWifi',
  'isEcc',
  'isEstimated',
]);

const STRING_ARRAY_CSV_FIELDS = new Set(['supportedFormFactors', 'supportedSockets']);
const NUMBER_ARRAY_CSV_FIELDS = new Set(['supportedRadiatorSizesMm']);

function parseCsvRows(csvText: string): string[][] {
  const cleaned = csvText.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i]!;
    const next = cleaned[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentCell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentCell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      currentRow.push(currentCell);
      currentCell = '';
    } else if (ch === '\r' && next === '\n') {
      currentRow.push(currentCell);
      rows.push(currentRow);
      currentRow = [];
      currentCell = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      currentRow.push(currentCell);
      rows.push(currentRow);
      currentRow = [];
      currentCell = '';
    } else {
      currentCell += ch;
    }
  }

  if (inQuotes) {
    throw new ValidationAppError('INVALID_CSV_FORMAT', 'Dữ liệu CSV có dấu ngoặc kép chưa được đóng đúng cách');
  }

  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(currentCell);
    rows.push(currentRow);
  }

  return rows.filter((row) => row.some((cell) => cell.trim().length > 0));
}

function coerceCsvCell(header: string, rawCell: string): unknown {
  const trimmed = rawCell.trim();
  if (trimmed === '') return undefined;
  if (trimmed.toLowerCase() === 'null') return null;

  if (NUMBER_ARRAY_CSV_FIELDS.has(header)) {
    const parts = trimmed
      .split(/[|;]/)
      .map((p) => p.trim())
      .filter(Boolean);
    return parts.map((p) => Number(p));
  }

  if (STRING_ARRAY_CSV_FIELDS.has(header)) {
    return trimmed
      .split(/[|;]/)
      .map((p) => p.trim())
      .filter(Boolean);
  }

  if (BOOLEAN_CSV_FIELDS.has(header)) {
    const lower = trimmed.toLowerCase();
    if (lower === 'true' || lower === '1' || lower === 'yes') return true;
    if (lower === 'false' || lower === '0' || lower === 'no') return false;
    return trimmed; // let Zod reject with descriptive error
  }

  if (NUMERIC_CSV_FIELDS.has(header)) {
    const num = Number(trimmed);
    return Number.isNaN(num) ? trimmed : num;
  }

  return trimmed;
}

export function parseCatalogCsv(csvText: string): Record<string, unknown>[] {
  const rows = parseCsvRows(csvText);
  if (rows.length < 2) {
    throw new ValidationAppError(
      'INVALID_CSV_FORMAT',
      'CSV phải có ít nhất 1 dòng tiêu đề và 1 dòng dữ liệu linh kiện',
    );
  }

  const headers = rows[0]!.map((h) => h.trim());
  if (headers.some((h) => h.length === 0)) {
    throw new ValidationAppError('INVALID_CSV_FORMAT', 'Dòng tiêu đề CSV không được có cột trống');
  }

  return rows.slice(1).map((row) => {
    const record: Record<string, unknown> = {};
    for (let i = 0; i < headers.length; i++) {
      const header = headers[i]!;
      const value = coerceCsvCell(header, row[i] ?? '');
      if (value !== undefined) {
        record[header] = value;
      }
    }
    return record;
  });
}

export class CatalogSourceAdapter {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly benchmarkResolver = new BenchmarkResolverService(),
  ) {}

  // Implements: FR-006, BR-004
  async importBatch(rawPayload: unknown) {
    let normalizedPayload: unknown = rawPayload;

    if (typeof rawPayload === 'string') {
      normalizedPayload = {
        sourceName: 'CSV Import',
        items: parseCatalogCsv(rawPayload),
      };
    } else if (
      rawPayload &&
      typeof rawPayload === 'object' &&
      'csvText' in rawPayload &&
      !('items' in rawPayload)
    ) {
      const csvParsed = CsvImportEnvelopeSchema.safeParse(rawPayload);
      if (!csvParsed.success) {
        throw new ValidationAppError(
          'INVALID_IMPORT_PAYLOAD',
          'Dữ liệu CSV nhập kho không hợp lệ',
          csvParsed.error.issues,
        );
      }
      normalizedPayload = {
        sourceName: csvParsed.data.sourceName,
        items: parseCatalogCsv(csvParsed.data.csvText),
      };
    }

    const parsed = BulkImportPayloadSchema.safeParse(normalizedPayload);
    if (!parsed.success) {
      throw new ValidationAppError(
        'INVALID_IMPORT_PAYLOAD',
        'Dữ liệu nhập kho không hợp lệ',
        parsed.error.issues,
      );
    }

    const { sourceName, items } = parsed.data;
    const now = new Date();

    const runUpserts = async (client: Prisma.TransactionClient) => {
      let created = 0;
      let updated = 0;

      // Load verified CPU/GPU peers once if any incoming item needs automatic benchmark resolution
      const needsAutoBenchmark = items.some(
        (item) =>
          (item.category === 'CPU' || item.category === 'GPU') &&
          item.benchmarkScore == null &&
          !item.benchmarkProfile,
      );
      let peers: BenchmarkPeer[] = [];
      if (needsAutoBenchmark && typeof client.component.findMany === 'function') {
        const rows = await client.component.findMany({
          where: {
            category: { in: ['CPU', 'GPU'] },
            isActive: true,
            isEstimated: false,
            benchmarkScore: { not: null },
          },
        });
        peers = rows.map((r) => ({
          id: r.id,
          externalSku: r.externalSku,
          name: r.name,
          brand: r.brand,
          category: r.category,
          priceVnd: r.priceVnd,
          vramGb: r.vramGb,
          tdpWatts: r.tdpWatts,
          benchmarkScore: r.benchmarkScore,
          benchmarkProfile: (r.benchmarkProfileJson as BenchmarkPeer['benchmarkProfile']) ?? null,
          isEstimated: r.isEstimated,
        }));
      }

      for (const item of items) {
        const existing = await client.component.findUnique({
          where: { externalSku: item.externalSku },
        });

        const canonicalSlotGroup = getCategorySlotGroup(item.category);

        const shouldAutoResolve =
          (item.category === 'CPU' || item.category === 'GPU') &&
          (item.benchmarkScore == null || Boolean(item.benchmarkProfile));
        const resolved = shouldAutoResolve
          ? this.benchmarkResolver.resolve(
              {
                name: item.name,
                brand: item.brand,
                category: item.category,
                priceVnd: item.priceVnd,
                vramGb: item.vramGb,
                tdpWatts: item.tdpWatts,
                hasIntegratedGpu: item.hasIntegratedGpu,
                overrideProfile: item.benchmarkProfile ?? null,
              },
              peers,
            )
          : null;

        const nextProfile = resolved
          ? (resolved.benchmarkProfile ?? null)
          : (item.benchmarkProfile ?? null);

        const data = {
          name: item.name,
          brand: item.brand,
          category: item.category,
          slotGroup: canonicalSlotGroup,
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
          ramSpeedMhz: item.ramSpeedMhz ?? null,
          casLatency: item.casLatency ?? null,
          isEcc: item.isEcc ?? null,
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
          // iGPU, Tier 2 (R8–R10) & Tier 3 peripheral specs
          hasIntegratedGpu: item.hasIntegratedGpu ?? null,
          igpuBenchmarkScore:
            item.igpuBenchmarkScore ?? (resolved?.igpuBenchmarkScore ?? null),
          driveBays35: item.driveBays35 ?? null,
          maxFans120mm: item.maxFans120mm ?? null,
          availablePcieSlots: item.availablePcieSlots ?? null,
          hasIntegratedWifi: item.hasIntegratedWifi ?? null,
          hddCapacityGb: item.hddCapacityGb ?? null,
          fanSizeMm: item.fanSizeMm ?? null,
          expansionType: item.expansionType ?? null,
          screenSizeInch: item.screenSizeInch ?? null,
          resolution: item.resolution ?? null,
          refreshRateHz: item.refreshRateHz ?? null,
          panelType: item.panelType ?? null,
          srgbCoverage: item.srgbCoverage ?? null,
          benchmarkScore: resolved ? resolved.benchmarkScore : (item.benchmarkScore ?? null),
          benchmarkSource: resolved ? resolved.benchmarkSource : (item.benchmarkSource ?? null),
          benchmarkVersion: resolved ? resolved.benchmarkVersion : (item.benchmarkVersion ?? null),
          benchmarkProfileJson: nextProfile
            ? (nextProfile as unknown as Prisma.InputJsonValue)
            : Prisma.JsonNull,
          isEstimated: resolved ? resolved.isEstimated : (item.isEstimated ?? false),
          estimationMethod: resolved ? resolved.estimationMethod : (item.estimationMethod ?? null),
          referenceComponentId: resolved
            ? resolved.referenceComponentId
            : (item.referenceComponentId ?? null),
        };

        if (existing) {
          // Keep admin-verified specs intact if incoming payload is unverified
          await client.component.update({
            where: { id: existing.id },
            data:
              existing.specVerified && !item.specVerified
                ? {
                    priceVnd: item.priceVnd,
                    stockQuantity: item.stockQuantity,
                    imageUrl: item.imageUrl,
                    priceSyncedAt: now,
                  }
                : data,
          });
          updated++;
        } else {
          await client.component.create({
            data: { externalSku: item.externalSku, ...data },
          });
          created++;
        }
      }

      return { sourceName, totalProcessed: items.length, created, updated };
    };

    if (typeof this.prisma.$transaction === 'function') {
      return this.prisma.$transaction((tx) => runUpserts(tx));
    }
    return runUpserts(this.prisma as unknown as Prisma.TransactionClient);
  }
}
