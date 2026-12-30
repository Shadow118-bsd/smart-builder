import { Prisma, PrismaClient, type Component, type Workload } from '@prisma/client';
import { ConflictAppError, ValidationAppError } from '../../../shared/errors/app-error.js';
import type {
  CatalogFilter,
  CatalogQueryPort,
  ComponentRecord,
  CreateWorkloadInput,
  HardwareBenchmarkProfileDto,
  InventoryPort,
  StockReserveItem,
  UpdateWorkloadInput,
  WorkloadRecord,
} from '../contracts/index.js';

function parseBenchmarkProfileJson(raw: unknown): HardwareBenchmarkProfileDto | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const confidence = obj.confidence === 'MEASURED' || obj.confidence === 'ESTIMATED'
    ? obj.confidence
    : 'ESTIMATED';
  return {
    ...(typeof obj.singleCoreIndex === 'number' ? { singleCoreIndex: obj.singleCoreIndex } : {}),
    ...(typeof obj.multiCoreIndex === 'number' ? { multiCoreIndex: obj.multiCoreIndex } : {}),
    ...(typeof obj.igpuIndex === 'number' ? { igpuIndex: obj.igpuIndex } : {}),
    ...(typeof obj.gaming1080pIndex === 'number' ? { gaming1080pIndex: obj.gaming1080pIndex } : {}),
    ...(typeof obj.gaming1440pIndex === 'number' ? { gaming1440pIndex: obj.gaming1440pIndex } : {}),
    ...(typeof obj.creatorComputeIndex === 'number' ? { creatorComputeIndex: obj.creatorComputeIndex } : {}),
    ...(typeof obj.hasCuda === 'boolean' ? { hasCuda: obj.hasCuda } : {}),
    ...(typeof obj.hasHardwareAv1 === 'boolean' ? { hasHardwareAv1: obj.hasHardwareAv1 } : {}),
    confidence,
    sourceSummary: typeof obj.sourceSummary === 'string' ? obj.sourceSummary : 'DB benchmark profile',
  };
}

export function mapComponent(row: Component): ComponentRecord {
  return {
    id: row.id,
    externalSku: row.externalSku,
    name: row.name,
    brand: row.brand,
    category: row.category,
    slotGroup: row.slotGroup,
    priceVnd: row.priceVnd,
    stockQuantity: row.stockQuantity,
    imageUrl: row.imageUrl,
    colorTheme: row.colorTheme,
    isActive: row.isActive,
    specVerified: row.specVerified,
    specSource: row.specSource,
    priceSyncedAt: row.priceSyncedAt,
    socket: row.socket,
    tdpWatts: row.tdpWatts,
    ramType: row.ramType,
    ramSlots: row.ramSlots,
    ramSticks: row.ramSticks,
    ramCapacityGb: row.ramCapacityGb,
    ramSpeedMhz: row.ramSpeedMhz,
    casLatency: row.casLatency,
    isEcc: row.isEcc,
    formFactor: row.formFactor,
    supportedFormFactors: row.supportedFormFactors,
    psuWattage: row.psuWattage,
    psuEfficiency: row.psuEfficiency,
    pcie8PinCount: row.pcie8PinCount,
    has12vhpwr: row.has12vhpwr,
    eps8PinCount: row.eps8PinCount,
    gpuLengthMm: row.gpuLengthMm,
    maxGpuLengthMm: row.maxGpuLengthMm,
    vramGb: row.vramGb,
    coolerType: row.coolerType,
    coolerHeightMm: row.coolerHeightMm,
    maxCoolerHeightMm: row.maxCoolerHeightMm,
    radiatorSizeMm: row.radiatorSizeMm,
    supportedRadiatorSizesMm: row.supportedRadiatorSizesMm,
    supportedSockets: row.supportedSockets,
    ssdCapacityGb: row.ssdCapacityGb,
    ssdInterface: row.ssdInterface,
    hasIntegratedGpu: row.hasIntegratedGpu,
    igpuBenchmarkScore: row.igpuBenchmarkScore,
    driveBays35: row.driveBays35,
    maxFans120mm: row.maxFans120mm,
    availablePcieSlots: row.availablePcieSlots,
    hasIntegratedWifi: row.hasIntegratedWifi,
    hddCapacityGb: row.hddCapacityGb,
    fanSizeMm: row.fanSizeMm,
    expansionType: row.expansionType,
    screenSizeInch: row.screenSizeInch,
    resolution: row.resolution,
    refreshRateHz: row.refreshRateHz,
    panelType: row.panelType,
    srgbCoverage: row.srgbCoverage,
    benchmarkScore: row.benchmarkScore,
    benchmarkSource: row.benchmarkSource,
    benchmarkVersion: row.benchmarkVersion,
    benchmarkProfile: parseBenchmarkProfileJson(row.benchmarkProfileJson),
    isEstimated: row.isEstimated,
    estimationMethod: row.estimationMethod,
    referenceComponentId: row.referenceComponentId,
  };
}

function mapWorkload(row: Workload): WorkloadRecord {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    alphaCpu: row.alphaCpu,
    betaPerf: row.betaPerf,
    betaFit: row.betaFit,
    betaValue: row.betaValue,
    minRamGb: row.minRamGb,
    minVramGb: row.minVramGb,
    minSsdGb: row.minSsdGb,
  };
}

export class PrismaCatalogRepository implements CatalogQueryPort, InventoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  async findComponents(filter: CatalogFilter = {}): Promise<ComponentRecord[]> {
    const where: Prisma.ComponentWhereInput = filter.includeInactive ? {} : { isActive: true };
    const targetGroup = filter.slotGroup ?? filter.tier;
    if (filter.category) where.category = filter.category;
    if (targetGroup) where.slotGroup = targetGroup;
    if (filter.brand) where.brand = { equals: filter.brand, mode: 'insensitive' };
    if (filter.inStockOnly) where.stockQuantity = { gt: 0 };
    if (filter.specVerified !== undefined) where.specVerified = filter.specVerified;
    if (filter.isEstimated !== undefined) where.isEstimated = filter.isEstimated;
    if (filter.minPrice !== undefined || filter.maxPrice !== undefined) {
      where.priceVnd = {
        ...(filter.minPrice !== undefined ? { gte: filter.minPrice } : {}),
        ...(filter.maxPrice !== undefined ? { lte: filter.maxPrice } : {}),
      };
    }
    if (filter.q) {
      where.OR = [
        { name: { contains: filter.q, mode: 'insensitive' } },
        { brand: { contains: filter.q, mode: 'insensitive' } },
        { externalSku: { contains: filter.q, mode: 'insensitive' } },
      ];
    }
    const rows = await this.prisma.component.findMany({
      where,
      orderBy: [{ category: 'asc' }, { priceVnd: 'asc' }],
    });
    return rows.map(mapComponent);
  }

  async findComponentById(id: string): Promise<ComponentRecord | null> {
    const row = await this.prisma.component.findUnique({ where: { id } });
    return row ? mapComponent(row) : null;
  }

  async findComponentsByIds(ids: string[]): Promise<ComponentRecord[]> {
    if (ids.length === 0) return [];
    const rows = await this.prisma.component.findMany({
      where: { id: { in: ids } },
    });
    return rows.map(mapComponent);
  }

  async findWorkloadById(id: string): Promise<WorkloadRecord | null> {
    const row = await this.prisma.workload.findUnique({ where: { id } });
    return row ? mapWorkload(row) : null;
  }

  async listWorkloads(): Promise<WorkloadRecord[]> {
    const rows = await this.prisma.workload.findMany({ orderBy: { id: 'asc' } });
    return rows.map(mapWorkload);
  }

  async createWorkload(data: CreateWorkloadInput): Promise<WorkloadRecord> {
    try {
      const created = await this.prisma.workload.create({ data });
      return mapWorkload(created);
    } catch (err: unknown) {
      if (err && typeof err === 'object' && 'code' in err && (err as { code?: string }).code === 'P2002') {
        throw new ConflictAppError('WORKLOAD_ALREADY_EXISTS', 'Mã nhu cầu này đã tồn tại');
      }
      throw err;
    }
  }

  async updateWorkload(id: string, data: UpdateWorkloadInput): Promise<WorkloadRecord> {
    const updated = await this.prisma.workload.update({
      where: { id },
      data,
    });
    return mapWorkload(updated);
  }

  async deleteWorkload(id: string): Promise<{ deleted: true; id: string }> {
    const total = await this.prisma.workload.count();
    if (total <= 1) {
      throw new ConflictAppError(
        'LAST_WORKLOAD_REQUIRED',
        'Hệ thống phải giữ tối thiểu 1 nhu cầu sử dụng',
      );
    }
    await this.prisma.workload.delete({ where: { id } });
    return { deleted: true, id };
  }

  async updateComponent(id: string, data: Prisma.ComponentUpdateInput): Promise<ComponentRecord> {
    const updated = await this.prisma.component.update({
      where: { id },
      data,
    });
    return mapComponent(updated);
  }

  async softDeleteComponent(id: string): Promise<ComponentRecord> {
    const updated = await this.prisma.component.update({
      where: { id },
      data: { isActive: false },
    });
    return mapComponent(updated);
  }

  // Implements: BR-008
  async reserveStockAtomic(tx: unknown, orderId: string, items: StockReserveItem[]): Promise<void> {
    const client = tx as Prisma.TransactionClient;

    // Aggregate duplicate componentIds & validate positive integer quantities
    const aggregated = new Map<string, { quantity: number; componentName?: string }>();
    for (const item of items) {
      if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
        throw new ValidationAppError(
          'INVALID_QUANTITY',
          `Số lượng giữ tồn kho không hợp lệ cho "${item.componentName ?? item.componentId}".`,
          { componentId: item.componentId, quantity: item.quantity },
        );
      }
      const prev = aggregated.get(item.componentId);
      if (prev) {
        prev.quantity += item.quantity;
        if (!prev.componentName && item.componentName) prev.componentName = item.componentName;
      } else {
        aggregated.set(item.componentId, {
          quantity: item.quantity,
          componentName: item.componentName,
        });
      }
    }

    // Sort deterministically by componentId to prevent PostgreSQL deadlocks under concurrent orders
    const sortedEntries = [...aggregated.entries()].sort(([a], [b]) => a.localeCompare(b));

    for (const [componentId, info] of sortedEntries) {
      const updated = await client.component.updateMany({
        where: {
          id: componentId,
          isActive: true,
          stockQuantity: { gte: info.quantity },
        },
        data: {
          stockQuantity: { decrement: info.quantity },
        },
      });
      if (updated.count === 0) {
        throw new ConflictAppError(
          'OUT_OF_STOCK',
          `Linh kiện "${info.componentName ?? componentId}" không đủ tồn kho.`,
          { componentId, componentName: info.componentName },
        );
      }
      await client.stockReservation.create({
        data: {
          orderId,
          componentId,
          quantity: info.quantity,
          status: 'RESERVED',
        },
      });
    }
  }

  // Implements: BR-009
  async releaseStock(tx: unknown, orderId: string): Promise<void> {
    const client = tx as Prisma.TransactionClient;
    const reservations = await client.stockReservation.findMany({
      where: { orderId, status: 'RESERVED' },
    });
    for (const res of reservations) {
      // Atomic claim-then-increment prevents double-restock on concurrent cancel requests
      const claimed = await client.stockReservation.updateMany({
        where: { id: res.id, status: 'RESERVED' },
        data: { status: 'RELEASED' },
      });
      if (claimed.count === 1) {
        await client.component.update({
          where: { id: res.componentId },
          data: { stockQuantity: { increment: res.quantity } },
        });
      }
    }
  }
}
