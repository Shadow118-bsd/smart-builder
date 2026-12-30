export type CoreComponentCategory =
  | 'CPU'
  | 'MAINBOARD'
  | 'RAM'
  | 'GPU'
  | 'PSU'
  | 'CASE'
  | 'COOLER'
  | 'SSD';

export type ExpansionComponentCategory = 'HDD' | 'CASE_FAN' | 'EXPANSION_CARD';

export type PeripheralComponentCategory = 'MONITOR' | 'KEYBOARD' | 'MOUSE' | 'AUDIO';

export type ComponentCategory =
  | CoreComponentCategory
  | ExpansionComponentCategory
  | PeripheralComponentCategory;

export type SlotGroup = 'CORE' | 'EXPANSION' | 'PERIPHERAL';

export const CORE_CATEGORIES: CoreComponentCategory[] = [
  'CPU',
  'MAINBOARD',
  'RAM',
  'GPU',
  'PSU',
  'CASE',
  'COOLER',
  'SSD',
];

export const EXPANSION_CATEGORIES: ExpansionComponentCategory[] = [
  'HDD',
  'CASE_FAN',
  'EXPANSION_CARD',
];

export const PERIPHERAL_CATEGORIES: PeripheralComponentCategory[] = [
  'MONITOR',
  'KEYBOARD',
  'MOUSE',
  'AUDIO',
];

export const ALL_COMPONENT_CATEGORIES: ComponentCategory[] = [
  ...CORE_CATEGORIES,
  ...EXPANSION_CATEGORIES,
  ...PERIPHERAL_CATEGORIES,
];

export function getCategorySlotGroup(category: ComponentCategory): SlotGroup {
  if ((EXPANSION_CATEGORIES as string[]).includes(category)) return 'EXPANSION';
  if ((PERIPHERAL_CATEGORIES as string[]).includes(category)) return 'PERIPHERAL';
  return 'CORE';
}

export interface HardwareBenchmarkProfileDto {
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

export interface ComponentRecord {
  id: string;
  externalSku: string | null;
  name: string;
  brand: string;
  category: ComponentCategory;
  slotGroup?: SlotGroup;
  priceVnd: number;
  stockQuantity: number;
  imageUrl: string;
  colorTheme: string;
  isActive: boolean;
  specVerified: boolean;
  specSource: string | null;
  priceSyncedAt: Date | null;

  socket: string | null;
  tdpWatts: number | null;
  ramType: string | null;
  ramSlots: number | null;
  ramSticks: number | null;
  ramCapacityGb: number | null;
  ramSpeedMhz?: number | null;
  casLatency?: number | null;
  isEcc?: boolean | null;
  formFactor: string | null;
  supportedFormFactors: string[];
  psuWattage: number | null;
  psuEfficiency: string | null;
  pcie8PinCount: number | null;
  has12vhpwr: boolean | null;
  eps8PinCount: number | null;
  gpuLengthMm: number | null;
  maxGpuLengthMm: number | null;
  vramGb: number | null;
  coolerType: string | null;
  coolerHeightMm: number | null;
  maxCoolerHeightMm: number | null;
  radiatorSizeMm: number | null;
  supportedRadiatorSizesMm: number[];
  supportedSockets: string[];
  ssdCapacityGb: number | null;
  ssdInterface: string | null;

  // iGPU, Tier 2 (R8–R10) & Tier 3 peripheral attributes
  hasIntegratedGpu?: boolean | null;
  igpuBenchmarkScore?: number | null;
  driveBays35?: number | null;
  maxFans120mm?: number | null;
  availablePcieSlots?: number | null;
  hasIntegratedWifi?: boolean | null;
  hddCapacityGb?: number | null;
  fanSizeMm?: number | null;
  expansionType?: string | null;
  screenSizeInch?: number | null;
  resolution?: string | null;
  refreshRateHz?: number | null;
  panelType?: string | null;
  srgbCoverage?: number | null;

  benchmarkScore: number | null;
  benchmarkSource: string | null;
  benchmarkVersion: string | null;
  benchmarkProfile?: HardwareBenchmarkProfileDto | null;
  isEstimated: boolean;
  estimationMethod: string | null;
  referenceComponentId: string | null;
}

export interface WorkloadRecord {
  id: string;
  name: string;
  description: string;
  alphaCpu: number;
  betaPerf: number;
  betaFit: number;
  betaValue: number;
  minRamGb: number;
  minVramGb: number;
  minSsdGb: number;
}

export interface CreateWorkloadInput {
  id: string;
  name: string;
  description: string;
  alphaCpu: number;
  betaPerf: number;
  betaFit: number;
  betaValue: number;
  minRamGb: number;
  minVramGb: number;
  minSsdGb: number;
}

export type UpdateWorkloadInput = Partial<Omit<CreateWorkloadInput, 'id'>>;

export interface CatalogFilter {
  category?: ComponentCategory;
  slotGroup?: SlotGroup;
  tier?: SlotGroup;
  brand?: string;
  minPrice?: number;
  maxPrice?: number;
  inStockOnly?: boolean;
  includeInactive?: boolean;
  q?: string;
  specVerified?: boolean;
  isEstimated?: boolean;
}

export interface CatalogQueryPort {
  findComponents(filter?: CatalogFilter): Promise<ComponentRecord[]>;
  findComponentById(id: string): Promise<ComponentRecord | null>;
  findComponentsByIds(ids: string[]): Promise<ComponentRecord[]>;
  findWorkloadById(id: string): Promise<WorkloadRecord | null>;
  listWorkloads(): Promise<WorkloadRecord[]>;
}

export interface StockReserveItem {
  componentId: string;
  quantity: number;
  componentName?: string;
}

export interface InventoryPort {
  reserveStockAtomic(tx: unknown, orderId: string, items: StockReserveItem[]): Promise<void>;
  releaseStock(tx: unknown, orderId: string): Promise<void>;
}
