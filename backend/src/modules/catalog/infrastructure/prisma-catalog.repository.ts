import { Prisma, PrismaClient, type Component, type Workload } from '@prisma/client';
import { ConflictAppError } from '../../../shared/errors/app-error.js';
import type {
  CatalogFilter,
  CatalogQueryPort,
  ComponentRecord,
  InventoryPort,
  StockReserveItem,
  WorkloadRecord,
} from '../contracts/index.js';

function mapComponent(row: Component): ComponentRecord {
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
    const where: Prisma.ComponentWhereInput = { isActive: true };
    if (filter.category) where.category = filter.category;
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

  async reserveStockAtomic(tx: unknown, orderId: string, items: StockReserveItem[]): Promise<void> {
    const client = tx as Prisma.TransactionClient;
    for (const item of items) {
      const updated = await client.component.updateMany({
        where: {
          id: item.componentId,
          isActive: true,
          stockQuantity: { gte: item.quantity },
        },
        data: {
          stockQuantity: { decrement: item.quantity },
        },
      });
      if (updated.count === 0) {
        throw new ConflictAppError(
          'OUT_OF_STOCK',
          `Linh kiện "${item.componentName ?? item.componentId}" không đủ tồn kho.`,
          { componentId: item.componentId, componentName: item.componentName },
        );
      }
      await client.stockReservation.create({
        data: {
          orderId,
          componentId: item.componentId,
          quantity: item.quantity,
          status: 'RESERVED',
        },
      });
    }
  }

  async releaseStock(tx: unknown, orderId: string): Promise<void> {
    const client = tx as Prisma.TransactionClient;
    const reservations = await client.stockReservation.findMany({
      where: { orderId, status: 'RESERVED' },
    });
    for (const res of reservations) {
      await client.component.update({
        where: { id: res.componentId },
        data: { stockQuantity: { increment: res.quantity } },
      });
      await client.stockReservation.update({
        where: { id: res.id },
        data: { status: 'RELEASED' },
      });
    }
  }
}
