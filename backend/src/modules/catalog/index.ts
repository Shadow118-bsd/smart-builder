export { PrismaCatalogRepository, mapComponent } from './infrastructure/prisma-catalog.repository.js';
export { createCatalogRouter } from './presentation/catalog.routes.js';
export { CatalogSourceAdapter, parseCatalogCsv } from './application/catalog-source.adapter.js';
export { SpecExtractorService, deterministicExtractSpec } from './application/spec-extractor.service.js';
export { BenchmarkResolverService } from './domain/benchmark-resolver.service.js';
export type { BenchmarkResolution, BenchmarkPeer } from './domain/benchmark-resolver.service.js';
export {
  ALL_COMPONENT_CATEGORIES,
  CORE_CATEGORIES,
  EXPANSION_CATEGORIES,
  PERIPHERAL_CATEGORIES,
  getCategorySlotGroup,
} from './contracts/index.js';
export type {
  CatalogFilter,
  CatalogQueryPort,
  ComponentCategory,
  ComponentRecord,
  CoreComponentCategory,
  ExpansionComponentCategory,
  HardwareBenchmarkProfileDto,
  InventoryPort,
  PeripheralComponentCategory,
  SlotGroup,
  StockReserveItem,
  WorkloadRecord,
} from './contracts/index.js';
