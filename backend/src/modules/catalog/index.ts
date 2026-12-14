export { PrismaCatalogRepository } from './infrastructure/prisma-catalog.repository.js';
export { createCatalogRouter } from './presentation/catalog.routes.js';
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
  InventoryPort,
  PeripheralComponentCategory,
  SlotGroup,
  StockReserveItem,
  WorkloadRecord,
} from './contracts/index.js';
