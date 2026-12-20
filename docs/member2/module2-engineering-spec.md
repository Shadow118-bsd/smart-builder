# ĐẶC TẢ KỸ THUẬT & PHÂN TÍCH MODULE 2 (MEMBER 2)
**Dự án:** SPC Hardware Studio (Smart PC Builder V2)  
**Phạm vi sở hữu:** `catalog` (Danh mục 3 tầng, Quản trị kho, AI Spec Extractor, Atomic Inventory) & `compatibility` (Bộ máy kiểm tra tương thích `R1–R10` + nhánh `iGPU`)  
**Mục đích tài liệu:** Làm tài liệu đặc tả chuẩn để Developer trực tiếp thiết kế, cài đặt mã nguồn, tích hợp liên module và viết bộ kiểm thử tự động.

---

# PHẦN 1: PHÂN TÍCH TỔNG QUAN VỀ MODULE 2

## 1.1. Vai trò & Vị trí trong kiến trúc 4 tầng
Trong mô hình **4-Layer Clean Headless Architecture (Modular Monolith — Level 2)** của hệ thống, Module 2 là **nền tảng tri thức phần cứng và nguồn dữ liệu gốc (Source of Truth)** cho toàn bộ dự án:
* Cung cấp danh mục linh kiện **3 tầng** (`Lõi PC` · `Mở rộng nội bộ` · `Ngoại vi`), thông số kỹ thuật chuẩn hóa, điểm benchmark và dữ liệu workload.
* Đảm bảo **tính đúng đắn vật lý/điện năng** của mọi cấu hình PC thông qua bộ máy kiểm tra tương thích tất định **`CompatibilityEngine` (`R1–R10`)** chạy hoàn toàn độc lập (headless, không phụ thuộc AI).
* Đảm bảo **toàn vẹn tồn kho (ACID Atomic)** khi các luồng thương mại đặt đơn hoặc hủy đơn.
* Cung cấp giao diện/API quản trị (**Admin Catalog**) gồm CRUD linh kiện, nhập hàng loạt (`Import JSON/CSV`) và bóc tách thông số tự động từ mô tả thô (`AI Spec Extractor`).

## 1.2. Bản đồ Giao tiếp Liên Module & Ranh giới Bắt buộc

```mermaid
flowchart LR
  M1_Commerce["Module 1: commerce (Cart/Order)"] -- "InventoryPort + CatalogQueryPort" --> M2_Catalog["Module 2: catalog"]
  M1_AI["Module 1: aiAssistant / requirement"] -- "CatalogQueryPort" --> M2_Catalog
  M1_AI -- "CompatibilityEngine.evaluate()" --> M2_Compat["Module 2: compatibility"]
  M3_Opt["Module 3: scoring / optimization / buildHistory / upgrade"] -- "CatalogQueryPort" --> M2_Catalog
  M3_Opt -- "CompatibilityEngine.evaluate()" --> M2_Compat
  M2_Compat -- "ComponentRecord (contracts/)" --> M2_Catalog
  M2_Compat -. "evaluatePartial() tại API /check" .-> M3_Scoring["Module 3: scoring (ScoringEngine)"]
  M2_Catalog --> DB[("PostgreSQL: components, workloads, stock_reservations")]
```

**Quy tắc ranh giới bắt buộc (Veto Rules):**
1. **Chỉ giao tiếp qua `contracts/`:** Module 1 và Module 3 chỉ được import các interface/type từ [catalog/contracts/index.ts](file:///c:/Users/tiger/Documents/smart-builder/backend/src/modules/catalog/contracts/index.ts) và [compatibility/contracts/index.ts](file:///c:/Users/tiger/Documents/smart-builder/backend/src/modules/compatibility/contracts/index.ts) (hoặc barrel `index.ts` của module), **cấm chọc trực tiếp vào `infrastructure/` hay truy vấn thẳng bảng `components`, `workloads`, `stock_reservations`**.
2. **Single Table Ownership:** Module 2 sở hữu độc quyền 3 bảng: `components`, `workloads`, `stock_reservations`. Không viết SQL `JOIN` chéo sang bảng của Module 1 (`orders`, `carts`, `users`) hay Module 3 (`builds`, `saved_builds`).
3. **Domain Pure Class:** `CompatibilityEngine` nằm ở tầng `domain/` phải là **Pure TypeScript Class**, không phụ thuộc Express, Prisma hay LLM SDK để chạy test tốc độ mili-giây và tái sử dụng trực tiếp trong vòng lặp của `OptimizationSolver` và `UpgradeService`.

## 1.3. Các Yêu cầu Chức năng & Luật Nghiệp vụ Liên quan
| Mã | Nội dung trách nhiệm của Module 2 |
| :--- | :--- |
| `FR-001` | API duyệt Gian hàng linh kiện **3 tầng** (lọc theo tầng/loại/hãng/tầm giá/tồn kho/từ khóa) & chi tiết linh kiện. |
| `FR-006` | API Admin quản lý Catalog 3 tầng: tạo, sửa, nhập hàng loạt (`import`), bóc tách spec (`extract-spec`). |
| `FR-007` | API `POST /api/compatibility/check` phục vụ Tự lắp thủ công (`Workbench` 3 tab, `iGPU`, `R1–R10`, tách giá PC/Ngoại vi, trả kèm Partial Live Benchmark). |
| `BR-001` | Thực thi đủ **10 luật cứng `R1–R10`**, nhánh **`useIgpu`**, cộng tải điện phần mở rộng và **cảnh báo mềm Ngoại vi**. |
| `BR-002` | Phân định rõ 4 tổ hợp của `isCompatible` × `verificationStatus` (`VERIFIED` vs `PARTIAL`) và danh sách `checkedRules`. |
| `BR-004` | Quản lý metadata benchmark (`benchmarkScore`, `benchmarkSource`, `benchmarkVersion`, `isEstimated`, `estimationMethod`, `referenceComponentId`) và phát cảnh báo `WARN_ESTIMATED_BENCHMARK`. |
| `BR-008` & `BR-009` | Cung cấp `InventoryPort.reserveStockAtomic()` (trừ kho điều kiện trong DB transaction) và `releaseStock()` (hoàn kho Atomic khi hủy đơn). |

## 1.4. Cấu trúc Thư mục Chuẩn của Module 2
```text
backend/src/modules/
├── catalog/
│   ├── contracts/
│   │   └── index.ts                      # Types, Enums 3 tầng, CatalogQueryPort, InventoryPort
│   ├── application/
│   │   ├── catalog-source.adapter.ts     # Zod Validation & Bulk Import / Upsert (giữ specVerified)
│   │   └── spec-extractor.service.ts     # AI Gemini Spec Extractor + Regex Fallback tất định
│   ├── infrastructure/
│   │   └── prisma-catalog.repository.ts  # Triển khai CatalogQueryPort & InventoryPort bằng Prisma
│   ├── presentation/
│   │   └── catalog.routes.ts             # Express REST Endpoints (/api/catalog/*)
│   └── index.ts                          # Public barrel exports
└── compatibility/
    ├── contracts/
    │   └── index.ts                      # RuleId (R1–R10), BuildSlotsInput, CompatibilityCheckOutput
    ├── domain/
    │   └── compatibility-engine.ts       # Pure Class thực thi 10 luật R1–R10 + iGPU + Warnings
    ├── presentation/
    │   └── compatibility.routes.ts       # Express REST Endpoint (POST /api/compatibility/check)
    └── index.ts                          # Public barrel exports
```
*(Tiện ích dùng chung liên quan ở `backend/src/shared/utils/`: [addon-power.ts](file:///c:/Users/tiger/Documents/smart-builder/backend/src/shared/utils/addon-power.ts) và [core-quantity.ts](file:///c:/Users/tiger/Documents/smart-builder/backend/src/shared/utils/core-quantity.ts)).*

---

# PHẦN 2: PHÂN TÍCH CHUYÊN SÂU MODULE 2 (ĐẶC TẢ CHO DEV)

## 2.1. Thiết kế Cơ sở Dữ liệu (Prisma Schema)

Module 2 quản lý 2 Enum và 3 Model chính trong [schema.prisma](file:///c:/Users/tiger/Documents/smart-builder/backend/prisma/schema.prisma):

### A. Phân loại 3 Tầng Linh kiện (Enums)
```prisma
enum ComponentCategory {
  // Tier 1 — CORE (8 khe lõi PC)
  CPU | MAINBOARD | RAM | GPU | PSU | CASE | COOLER | SSD
  // Tier 2 — EXPANSION (Mở rộng nội bộ — áp dụng R8–R10)
  HDD | CASE_FAN | EXPANSION_CARD
  // Tier 3 — PERIPHERAL (Ngoại vi — tách giá khỏi S_Value, chỉ cảnh báo mềm)
  MONITOR | KEYBOARD | MOUSE | AUDIO
}

enum SlotGroup {
  CORE
  EXPANSION
  PERIPHERAL
}
```
Hàm ánh xạ bắt buộc (`getCategorySlotGroup`):
* `HDD | CASE_FAN | EXPANSION_CARD` → `'EXPANSION'`
* `MONITOR | KEYBOARD | MOUSE | AUDIO` → `'PERIPHERAL'`
* 8 loại còn lại → `'CORE'`

### B. Bảng `components` (Model `Component`)
Chia làm **5 nhóm cột** rõ ràng; mọi cột thông số phần cứng đều **nullable (`?`)** để phân biệt rõ *"chưa có dữ liệu"* (sẽ kích hoạt `PARTIAL`) với giá trị `0`:

| Nhóm cột | Các trường dữ liệu chính | Mục đích & Ràng buộc |
| :--- | :--- | :--- |
| **1. Định danh & Thương mại** | `id (UUID)`, `externalSku (String? @unique)`, `name`, `brand`, `category`, `slotGroup`, `priceVnd (Int)`, `stockQuantity (Int @default(10))`, `imageUrl`, `colorTheme (@default("BLACK"))`, `isActive (@default(true))`, `specVerified (@default(true))`, `specSource?`, `priceSyncedAt?` | Phục vụ hiển thị Gian hàng, quản trị tồn kho, upsert theo `externalSku`, soft-delete qua `isActive`. Index: `@@index([category, isActive])`. |
| **2. Thông số Lõi (`R1–R7`)** | `socket`, `tdpWatts`, `ramType`, `ramSlots`, `ramSticks`, `ramCapacityGb`, `formFactor`, `supportedFormFactors (String[])`, `psuWattage`, `psuEfficiency`, `pcie8PinCount`, `has12vhpwr`, `eps8PinCount`, `gpuLengthMm`, `maxGpuLengthMm`, `vramGb`, `coolerType` (`AIR`/`AIO`), `coolerHeightMm`, `maxCoolerHeightMm`, `radiatorSizeMm`, `supportedRadiatorSizesMm (Int[])`, `supportedSockets (String[])`, `ssdCapacityGb`, `ssdInterface` | Đầu vào tất định cho `CompatibilityEngine` (`R1–R7`) và `OptimizationSolver`. |
| **3. Thông số `iGPU` & Tầng 2 (`R8–R10`)** | `hasIntegratedGpu (Boolean?)`, `igpuBenchmarkScore (Int?)`, `driveBays35 (Int?)`, `maxFans120mm (Int?)`, `availablePcieSlots (Int?)`, `hasIntegratedWifi (Boolean?)`, `hddCapacityGb (Int?)`, `fanSizeMm (Int?)`, `expansionType (String?)` | Hỗ trợ nhánh không GPU rời (`useIgpu`), kiểm tra khay HDD (`R8`), slot quạt (`R9`), khe PCIe (`R10`) và cảnh báo Wi-Fi thừa. |
| **4. Thông số Ngoại vi (Tầng 3)** | `screenSizeInch (Float?)`, `resolution (String?)`, `refreshRateHz (Int?)`, `panelType (String?)`, `srgbCoverage (Int?)` | Phục vụ cảnh báo mềm màn hình vs GPU và pha 1 của Two-Phase Budget Split. |
| **5. Chính sách Benchmark (`BR-004`)** | `benchmarkScore (Int?)`, `benchmarkSource?`, `benchmarkVersion?`, `isEstimated (Boolean @default(false))`, `estimationMethod?`, `referenceComponentId?` | Lưu nguồn điểm chuẩn; nếu ước lượng phải gắn `isEstimated = true` + phương pháp & mã linh kiện tham chiếu. |

### C. Bảng `workloads` & `stock_reservations`
* **`workloads`**: `id` (`gaming_1080p`, `gaming_2k_aaa`, `video_editing_4k`, `web_dev_docker`, `office_igpu`), `name`, `description`, trọng số `alphaCpu`, `betaPerf`, `betaFit`, `betaValue`, ngưỡng tối thiểu `minRamGb`, `minVramGb`, `minSsdGb`.
* **`stock_reservations`**: `id (UUID)`, `orderId (indexed)`, `componentId`, `quantity (Int)`, `status` (`"RESERVED"` | `"RELEASED"`), `createdAt`. Dùng để truy vết chính xác số lượng đã giữ cho từng đơn hàng nhằm hoàn kho Atomic khi hủy đơn.

---

## 2.2. Hợp đồng Công khai (`contracts/`) — Interfaces cho Module khác

Dev bắt buộc duy trì chính xác 2 Port trong [catalog/contracts/index.ts](file:///c:/Users/tiger/Documents/smart-builder/backend/src/modules/catalog/contracts/index.ts):

```ts
export interface CatalogQueryPort {
  findComponents(filter?: CatalogFilter): Promise<ComponentRecord[]>;
  findComponentById(id: string): Promise<ComponentRecord | null>;
  findComponentsByIds(ids: string[]): Promise<ComponentRecord[]>;
  findWorkloadById(id: string): Promise<WorkloadRecord | null>;
  listWorkloads(): Promise<WorkloadRecord[]>;
}

export interface InventoryPort {
  reserveStockAtomic(tx: unknown, orderId: string, items: StockReserveItem[]): Promise<void>;
  releaseStock(tx: unknown, orderId: string): Promise<void>;
}
```
Và hợp đồng của `compatibility` trong [compatibility/contracts/index.ts](file:///c:/Users/tiger/Documents/smart-builder/backend/src/modules/compatibility/contracts/index.ts):
```ts
export type RuleId = 'R1' | 'R2' | 'R3' | 'R4' | 'R5' | 'R6' | 'R7' | 'R8' | 'R9' | 'R10';
export type VerificationStatus = 'VERIFIED' | 'PARTIAL';

export interface CompatibilityCheckOutput {
  isCompatible: boolean;
  verificationStatus: VerificationStatus;
  checkedRules: RuleId[];
  issues: { ruleId: RuleId; severity: 'ERROR'; message: string }[];
  warnings: {
    code:
      | 'WARN_UNKNOWN_TDP'
      | 'WARN_ESTIMATED_BENCHMARK'
      | 'WARN_INCOMPLETE_SLOTS'
      | 'WARN_MONITOR_RES_GPU_MISMATCH'
      | 'WARN_REDUNDANT_WIFI';
    message: string;
  }[];
}
```

---

## 2.3. Phân tích Chuyên sâu Sub-module `catalog`

### 1. Truy vấn & Lọc Danh mục (`PrismaCatalogRepository`)
* Luôn lọc mặc định `isActive: true` trong `findComponents(filter)` để ẩn linh kiện ngừng bán.
* Hỗ trợ lọc kết hợp: `category`, `brand` (case-insensitive), `minPrice` / `maxPrice` (VND), `inStockOnly` (`stockQuantity > 0`), `specVerified`, `isEstimated`, và tìm kiếm `q` theo `name` hoặc `brand` (`contains`, `insensitive`).
* Sắp xếp mặc định: `orderBy: [{ category: 'asc' }, { priceVnd: 'asc' }]`.
* **Lưu ý mở rộng theo đặc tả:** Nên hỗ trợ thêm bộ lọc `slotGroup` / `tier` (`CORE` | `EXPANSION` | `PERIPHERAL`) để Frontend lọc nhanh theo từng tầng.

### 2. Quản lý Tồn kho ACID Atomic (`InventoryPort`) — Điểm Rủi ro Cao
Để chống **Race Condition / Overselling** khi 2 khách cùng đặt món cuối cùng (`stockQuantity == 1`), **TUYỆT ĐỐI CẤM** đọc tồn kho ra RAM rồi mới trừ (`findUnique` → check → `update`).

Bắt buộc thực thi trong `Prisma.TransactionClient` (`tx`) do `commerce` truyền vào:
1. **`reserveStockAtomic(tx, orderId, items)`:**
   * Với mỗi item, chạy **Atomic Conditional Update**:
     ```ts
     const updated = await client.component.updateMany({
       where: { id: item.componentId, isActive: true, stockQuantity: { gte: item.quantity } },
       data: { stockQuantity: { decrement: item.quantity } },
     });
     ```
   * Nếu `updated.count === 0` → ném ngay `ConflictAppError('OUT_OF_STOCK', ...)` để PostgreSQL **rollback toàn bộ transaction đơn hàng**.
   * Nếu thành công → ghi 1 bản ghi vào `stock_reservations` (`orderId`, `componentId`, `quantity`, `status: 'RESERVED'`).
2. **`releaseStock(tx, orderId)`:**
   * Tìm toàn bộ bản ghi `stock_reservations` có `orderId` và `status: 'RESERVED'` (đảm bảo **Idempotent**, gọi lại lần 2 sẽ không cộng trùng kho).
   * Cộng lại `stockQuantity: { increment: res.quantity }` cho từng `componentId` và đổi trạng thái reservation sang `'RELEASED'`.

### 3. Nhập kho Hàng loạt & Bảo vệ Spec (`CatalogSourceAdapter`)
* **Validate nghiêm ngặt (`Strict Allow-list`):** Dùng `BulkImportPayloadSchema` (từ 1 đến 200 items/lần) và `ImportComponentItemSchema.strict()` để từ chối mọi trường lạ.
* **An toàn URL ảnh (`SafeImageUrlSchema`):** Chỉ chấp nhận `/assets/...`, `https://...` hoặc `http://localhost...` (chống `javascript:` URI / SSRF).
* **Quy tắc bảo toàn dữ liệu Admin đã duyệt:** Khi upsert theo `externalSku`, nếu bản ghi hiện tại trong DB đã có `existing.specVerified === true` mà payload mới gửi lên `item.specVerified === false`, chỉ cho phép cập nhật **giá (`priceVnd`), tồn kho (`stockQuantity`), ảnh (`imageUrl`), `priceSyncedAt`** — **không ghi đè thông số kỹ thuật đã xác minh**.

### 4. Bóc tách Thông số bằng AI + Fallback Tất định (`SpecExtractorService`)
* **Input:** `{ rawSpecText: string (5..4000 chars), category }`.
* **Luồng chạy:**
  1. Nếu có `GEMINI_API_KEY`: Gọi `@google/genai` (`responseMimeType: 'application/json'`) với prompt yêu cầu **trả `null` cho mọi trường không xuất hiện rõ trong text, cấm suy đoán**. Parse kết quả qua `ExtractedSpecSchema` (Zod) và **luôn ép `specVerified: false`** để bắt buộc Admin duyệt trước khi lưu.
  2. Nếu không có API key, gọi LLM lỗi, hoặc output không qua Zod: Tự động rơi về **`deterministicExtractSpec(rawText)`** dùng Regex bóc tách `socket`, `tdpWatts`, `ramType`, `formFactor`, `vramGb`, `gpuLengthMm`, `coolerHeightMm` và trả `{ extracted, usedLlm: false }`.

---

## 2.4. Phân tích Chuyên sâu Sub-module `compatibility`

### 1. Ma trận Trạng thái Xác minh (`isCompatible` × `verificationStatus`)
| Tình huống | `isCompatible` | `verificationStatus` | Hành vi hệ thống |
| :--- | :---: | :---: | :--- |
| Đủ dữ liệu lõi (`>= 7` luật & không có luật nào thiếu spec), 0 lỗi | `true` | `'VERIFIED'` | Hợp lệ đưa vào kết quả Solver & cho Lưu / Xuất giỏ trên Workbench. |
| Có ít nhất 1 vi phạm cứng (`issues.length > 0`), đủ dữ liệu | `false` | `'VERIFIED'` | Loại khỏi Solver; chặn Lưu & Xuất giỏ trên Workbench. |
| Chưa phát hiện lỗi, nhưng thiếu slot hoặc thiếu spec (`hasUnverifiedRule == true` hoặc `checkedRules.length < 7`) | `true` | `'PARTIAL'` | Không đưa vào kết quả tư vấn chính thức của Solver. |
| Có vi phạm cứng **và** có luật khác thiếu dữ liệu | `false` | `'PARTIAL'` | Chắc chắn bị loại vì đã có xung đột cứng. |

> **Quy tắc `checkedRules`:** Chỉ push mã luật (`'R1'`..`'R10'`) vào mảng khi **đã đủ 100% thông số đầu vào để đánh giá luật đó**.

### 2. Đặc tả Logic Chi tiết 10 Luật Cứng (`R1–R10`)
Đặt `useIgpuMode = Boolean(slots.useIgpu && !slots.gpu)`.  
Công suất tải nền hệ thống + mở rộng nội bộ (dùng chung với `ScoringEngine` qua [addon-power.ts](file:///c:/Users/tiger/Documents/smart-builder/backend/src/shared/utils/addon-power.ts)):
$$\text{baseWatts} = 70 + 8 \cdot N_{\text{HDD}} + 3 \cdot N_{\text{CASE\_FAN}} + 10 \cdot N_{\text{EXPANSION\_CARD}}$$

| Luật | Điều kiện đủ dữ liệu để check | Điều kiện Hợp lệ (Pass) | Xử lý khi thiếu dữ liệu / Nhánh `iGPU` |
| :---: | :--- | :--- | :--- |
| **R1** | `cpu.socket` & `mainboard.socket` | `cpu.socket === mainboard.socket` | Thiếu → `hasUnverifiedRule = true`. |
| **R2** | `ram.ramType`, `ram.ramSticks`, `mainboard.ramType`, `mainboard.ramSlots` | `ram.ramType === mainboard.ramType` **và** `ram.ramSticks <= mainboard.ramSlots` | Lưu ý: nếu mua 2 kit RAM (`quantities.RAM = 2`), phải nhân đôi `ramSticks` qua `aggregate()` trước khi đưa vào `evaluate()`. |
| **R3** | `mainboard.formFactor` & `casePart.supportedFormFactors.length > 0` | `casePart.supportedFormFactors.includes(mainboard.formFactor)` | Thiếu → `hasUnverifiedRule = true`. |
| **R4** | **Thường:** `psu.psuWattage`, `cpu.tdpWatts`, `gpu.tdpWatts`<br>**iGPU:** `psu.psuWattage`, `cpu.tdpWatts`, `cpu.hasIntegratedGpu` | **Thường:** `psuWattage >= cpu.tdp + gpu.tdp + baseWatts`<br>**iGPU:** `cpu.hasIntegratedGpu === true` **và** `psuWattage >= cpu.tdp + baseWatts` | • Nếu `useIgpuMode` mà `hasIntegratedGpu === false` → push `R4` + **ERROR**.<br>• Nếu thiếu TDP → `hasUnverifiedRule = true` + push `WARN_UNKNOWN_TDP`. |
| **R5** | **Thường:** `psu.{eps8PinCount, pcie8PinCount, has12vhpwr}` & `gpu.{pcie8PinCount, has12vhpwr}`<br>**iGPU:** `psu.eps8PinCount` | • Luôn kiểm `psu.eps8PinCount >= 1`.<br>• Nếu không `useIgpuMode`: nếu `gpu.has12vhpwr` → cần `psu.has12vhpwr || psu.pcie8PinCount >= 2`; ngược lại cần `psu.pcie8PinCount >= gpu.pcie8PinCount`. | `useIgpuMode` miễn trừ kiểm tra đầu cắm PCIe GPU. |
| **R6** | `gpu.gpuLengthMm` & `casePart.maxGpuLengthMm` | `gpu.gpuLengthMm <= casePart.maxGpuLengthMm` | Nếu `useIgpuMode` và có `casePart`: tự động pass (push `R6` vào `checkedRules`). |
| **R7** | `cpu.socket`, `cooler.{coolerType, supportedSockets}` & (AIO: `radiatorSizeMm` + `case.supportedRadiatorSizesMm`; Air: `coolerHeightMm` + `case.maxCoolerHeightMm`) | • `cooler.supportedSockets.includes(cpu.socket)`<br>• Nếu `coolerType === 'AIO'`: `case.supportedRadiatorSizesMm.includes(cooler.radiatorSizeMm)`<br>• Nếu tản khí: `cooler.coolerHeightMm <= case.maxCoolerHeightMm` | Kiểm tra theo thứ tự: Socket → AIO Radiator hoặc Chiều cao tản khí. |
| **R8** | Chỉ kích hoạt khi tổng số lượng `HDD > 0`; cần `casePart.driveBays35 != null` | `hddQty <= casePart.driveBays35` | Không có HDD → bỏ qua (không ảnh hưởng `VERIFIED`). Có HDD mà thiếu `driveBays35` → `PARTIAL`. |
| **R9** | Chỉ kích hoạt khi tổng số lượng `CASE_FAN > 0`; cần `casePart.maxFans120mm != null` | `fanQty <= casePart.maxFans120mm` | Tương tự R8. |
| **R10** | Chỉ kích hoạt khi tổng số lượng `EXPANSION_CARD > 0`; cần `mainboard.availablePcieSlots != null` | `expansionQty <= mainboard.availablePcieSlots` | Nếu có card Wi-Fi (`expansionType` hoặc `name` chứa `"WIFI"`) và `mainboard.hasIntegratedWifi === true` → thêm cảnh báo mềm `WARN_REDUNDANT_WIFI`. |

### 3. Danh sách 5 Cảnh báo Mềm (Không làm `isCompatible = false`)
1. `WARN_INCOMPLETE_SLOTS`: Khi chưa chọn đủ 8 khe lõi (hoặc 7 khe + `useIgpuMode`).
2. `WARN_UNKNOWN_TDP`: Khi thiếu `tdpWatts` của CPU hoặc GPU nên không kiểm chứng được `R4`.
3. `WARN_REDUNDANT_WIFI`: Khi gắn thêm Card Wi-Fi trên Mainboard đã tích hợp Wi-Fi.
4. `WARN_MONITOR_RES_GPU_MISMATCH`: Khi có `MONITOR` độ phân giải `2K/1440/4K/2160` hoặc `refreshRateHz >= 144` nhưng đang dùng `useIgpuMode` hoặc `effectiveGpuScore > 0 && effectiveGpuScore < 7500`.
5. `WARN_ESTIMATED_BENCHMARK`: Khi bất kỳ linh kiện nào trong 3 tầng có `isEstimated === true`.

### 4. Giới hạn Mô hình hóa Phần cứng (Explicit MVP Limitations)
Dev không cần mô hình hóa trong pha này: phiên bản BIOS chi tiết theo từng rev Mainboard, độ dày vật lý card 3.5-slot che khe PCIe phụ, độ ổn định ép xung RAM XMP/EXPO, và chia nhánh header ARGB 5V/12V.

---

## 2.5. Đặc tả Chi tiết API Endpoints của Module 2

### A. Catalog API (`/api/catalog`)
| Method & Route | Auth / RBAC | Input (Query / Body Zod) | Output (`200` / `201`) | Lỗi chính |
| :--- | :---: | :--- | :--- | :--- |
| `GET /api/catalog/components` | Public | Query: `category?`, `brand?`, `minPrice?`, `maxPrice?`, `inStockOnly?`, `isEstimated?`, `q?` *(nên thêm `slotGroup?`)* | `{ items: ComponentRecord[], total }` | `400 VALIDATION_ERROR` |
| `GET /api/catalog/components/:id` | Public | Param: `id` | `ComponentRecord` | `404 COMPONENT_NOT_FOUND` |
| `GET /api/catalog/workloads` | Public | — | `{ items: WorkloadRecord[] }` | — |
| `POST /api/catalog/components` | JWT + `ADMIN` | Body: `ImportComponentItemSchema.strict()` | `201`: `{ sourceName, totalProcessed: 1, created, updated }` | `400`, `401`, `403` |
| `PATCH /api/catalog/components/:id` | JWT + `ADMIN` | Body: `ImportComponentItemSchema.partial().strict()` | `200`: Updated `Component` | `400`, `401`, `403`, `404` |
| `POST /api/catalog/import` | JWT + `ADMIN` | Body: `{ sourceName?, items: ImportComponentItemSchema[1..200] }` | `200`: `{ sourceName, totalProcessed, created, updated }` | `400 INVALID_IMPORT_PAYLOAD`, `401`, `403` |
| `POST /api/catalog/extract-spec` | JWT + `ADMIN` | Body: `{ rawSpecText (5..4000), category }` | `200`: `{ extracted: ExtractedSpec, usedLlm: boolean }` | `400`, `401`, `403` |

### B. Compatibility API (`/api/compatibility`)
* **`POST /api/compatibility/check`** *(Public / User)*
  * **Request Body (`.strict()`):**
    ```json
    {
      "componentIds": { "cpuId?": "uuid", "mainId?": "uuid", "ramId?": "uuid", "gpuId?": "uuid|null", "psuId?": "uuid", "caseId?": "uuid", "coolerId?": "uuid", "ssdId?": "uuid" },
      "quantities": { "RAM?": 1 | 2, "SSD?": 1 | 2 },
      "useIgpu": true,
      "addons": [{ "componentId": "uuid", "quantity": 1 }],
      "peripheralIds": ["uuid"],
      "workloadId": "gaming_1080p"
    }
    ```
  * **Xử lý:** Batch query toàn bộ IDs 1 lần (`findComponentsByIds`) → nếu rỗng hoặc có `missingIds` trả `400 INVALID_COMPONENT_IDS` → áp `aggregate()` cho `RAM`/`SSD` theo `quantities` → chạy `CompatibilityEngine.evaluate()` → tách tổng giá `pcTotalPriceVnd` (`core + addons`), `peripheralsTotalPriceVnd`, `totalPriceVnd` → gọi `ScoringEngine.evaluatePartial()` để trả Live Partial Benchmark cho Workbench → tính `filledSlotsCount` (`0..8`, tính `gpu || useIgpu` là 1 slot).

---

## 2.6. Chiến lược Kiểm thử Bắt buộc (`Suite 1` & Inventory ACID)
Tiêu chí nghiệm thu của Module 2 yêu cầu **Coverage $\ge 90\%$** cho `CompatibilityEngine` và vượt qua kiểm thử tích hợp tồn kho:
1. **Unit Tests `CompatibilityEngine` ([suite1-compatibility.test.ts](file:///c:/Users/tiger/Documents/smart-builder/backend/tests/suite1-compatibility.test.ts)):**
   * Happy path: 8 linh kiện lõi hợp lệ → `isCompatible: true`, `verificationStatus: 'VERIFIED'`, `checkedRules: ['R1'..'R7']`.
   * Negative cases cho từng luật `R1` (socket), `R2` (DDR4/DDR5 & vượt `ramSlots`, gồm cả case `quantities.RAM = 2`), `R3` (formFactor), `R4` (thiếu công suất & cộng `sumAddonsWatts`), `R5` (thiếu EPS 8-pin, thiếu 12VHPWR/PCIe 8-pin), `R6` (GPU dài hơn Case), `R7` (Cooler sai socket, tản khí quá cao, AIO radiator không hỗ trợ).
   * Nhánh **`useIgpu`**: CPU có `hasIntegratedGpu = true` (miễn trừ R5 PCIe & R6, R4 không tính GPU TDP); CPU `hasIntegratedGpu = false` (fail R4).
   * Tầng 2 (`R8`, `R9`, `R10`) & Cảnh báo mềm: vượt `driveBays35`, vượt `maxFans120mm`, vượt `availablePcieSlots`, `WARN_REDUNDANT_WIFI`, `WARN_MONITOR_RES_GPU_MISMATCH`, `WARN_ESTIMATED_BENCHMARK`.
   * Đủ 4 trạng thái của bảng chân trị `isCompatible × verificationStatus` (đặc biệt case `isCompatible: false` + `verificationStatus: 'PARTIAL'`).
2. **Integration Tests cho `Catalog` & `InventoryPort`:**
   * Concurrency test: 2 request đặt cùng lúc linh kiện có `stockQuantity = 1` → đúng 1 thành công, 1 ném `OUT_OF_STOCK` và rollback sạch.
   * Idempotency của `releaseStock`: gọi hủy 2 lần không làm tăng tồn kho quá mức ban đầu.
   * Upsert bảo vệ `specVerified = true` không bị ghi đè bởi payload `specVerified = false`.
   * AuthZ test: User thường (`USER`) gọi `POST/PATCH /api/catalog/*` phải bị chặn `403 Forbidden`.

---

## 2.7. Các Điểm Kỹ Thuật Đã Hoàn Thiện (Sub-module `catalog`) & Còn Lại (`compatibility`)
Trạng thái đối chiếu giữa đặc tả `docs/BUSINESS_MODULES.md` và mã nguồn hiện tại:
1. ✅ **Map đủ các trường Tầng 2, Tầng 3 & `iGPU` trong `CatalogSourceAdapter.importBatch()`** ([catalog-source.adapter.ts](file:///c:/Users/tiger/Documents/smart-builder/backend/src/modules/catalog/application/catalog-source.adapter.ts)): Đã map đủ toàn bộ 15 cột Tầng 2/3 & `iGPU`, chuẩn hóa `slotGroup: getCategorySlotGroup(item.category)`, bọc transaction, và hỗ trợ nhập **cả JSON lẫn CSV (`parseCatalogCsv`)**.
2. ✅ **Bổ sung bộ lọc `slotGroup` / `tier`, `specVerified`, `includeInactive` (Admin only) & tìm theo `externalSku` trên `GET /api/catalog/components`** ([catalog.routes.ts](file:///c:/Users/tiger/Documents/smart-builder/backend/src/modules/catalog/presentation/catalog.routes.ts)) và `PrismaCatalogRepository.findComponents()`.
3. ✅ **Bổ sung `isActive` cho `PATCH /api/catalog/components/:id` và endpoint Soft-Delete `DELETE /api/catalog/components/:id`:** Gọi qua `PrismaCatalogRepository` (không còn gọi `prisma.component` trực tiếp trong router, trả `ComponentRecord` DTO, ghi structured Audit Log).
4. ✅ **Đồng bộ tên field response của `POST /api/catalog/import` giữa BE và FE:** Cả BE và [AdminPage.tsx](file:///c:/Users/tiger/Documents/smart-builder/frontend/src/features/admin/AdminPage.tsx) đều dùng `{ sourceName, totalProcessed, created, updated }`, kèm hộp thoại **JSON / CSV**, lọc theo tầng/đã ẩn, và `AlertDialog` xác nhận ẩn linh kiện (`BR-010`).
5. ✅ **Hoàn thiện dữ liệu Seed chính thức & ACID Stock:** Gỡ bỏ khối tạm `-TMP` (gộp về `SEED_COMPONENTS` và bổ sung `hasIntegratedGpu` cho đủ 8 CPU, cập nhật đồng bộ `suite2-scoring-solver.test.ts`); thêm index `@@index([slotGroup, isActive])`; sort `componentId` chống deadlock trong `reserveStockAtomic` (giữ `409 ConflictAppError`); `releaseStock` dùng atomic claim-then-increment chống cộng trùng kho; nâng cấp `SpecExtractorService` category-aware + timeout `8000ms` + fallback; bổ sung test suite `backend/tests/suite-catalog.test.ts`.
6. ✅ **Hoàn thiện sub-module `compatibility` & mở rộng `suite1-compatibility.test.ts`:** Đã tách kiểm tra đồng thời `R2`/`R5`/`R7`, báo lỗi sớm `R4 useIgpu` & `R7`, chuẩn hóa `WARN_UNKNOWN_TDP`, `WARN_REDUNDANT_WIFI` (`/WI-?FI/i`), `WARN_MONITOR_RES_GPU_MISMATCH` (`QHD/UHD`); validate danh mục/dedup/merge addon tại `POST /api/compatibility/check`; export `createCompatibilityRouter` qua barrel; mở rộng `Suite 1` lên **23 tests** (Coverage `compatibility-engine.ts`: **99.48% Stmts / 96.95% Branch / 100% Funcs / 99.48% Lines**); hiển thị cảnh báo mềm, error/retry state, badge trạng thái chuẩn và `quickCandidateCompat` `R1–R10` + `iGPU` trên `WorkbenchPage.tsx`.

---

## 2.8. Đặc tả Dữ liệu Seed Mẫu (`backend/prisma/`)

Module 2 chịu trách nhiệm đảm bảo dữ liệu nền để toàn bộ team và các bộ test chạy ổn định ngay sau khi khởi tạo DB (`npm run db:seed` hoặc container `db-init` trong Docker):

* **Tệp nguồn:** [catalog-data.ts](file:///c:/Users/tiger/Documents/smart-builder/backend/prisma/catalog-data.ts) & [seed.ts](file:///c:/Users/tiger/Documents/smart-builder/backend/prisma/seed.ts).
* **Quy tắc Idempotent Upsert:** Toàn bộ script seed dùng `prisma.<model>.upsert()` để chạy lại nhiều lần không tạo bản ghi trùng:
  1. **`SEED_WORKLOADS`:** Upsert theo `id` (gồm các workload chuẩn `gaming_1080p`, `gaming_2k_aaa`, `video_editing_4k`, `web_dev_docker`, `office_igpu` với đủ trọng số `alphaCpu`, `betaPerf`, `betaFit`, `betaValue` và ngưỡng tối thiểu `minRamGb`, `minVramGb`, `minSsdGb`).
  2. **`ALL_SEED_COMPONENTS` (`SEED_COMPONENTS` + `TEMP_SEED_COMPONENTS_M3`):** Upsert theo `externalSku` (duy nhất), phải map đủ 100% các trường 3 tầng:
     * Nhóm lõi `CORE` (8 loại): đầy đủ thông số `R1–R7` + `hasIntegratedGpu` / `igpuBenchmarkScore` (cho CPU) + `driveBays35` / `maxFans120mm` (cho Case) + `availablePcieSlots` / `hasIntegratedWifi` (cho Mainboard).
     * Nhóm mở rộng `EXPANSION` (`HDD`, `CASE_FAN`, `EXPANSION_CARD`): `hddCapacityGb`, `fanSizeMm`, `expansionType`, `slotGroup: 'EXPANSION'`.
     * Nhóm ngoại vi `PERIPHERAL` (`MONITOR`, `KEYBOARD`, `MOUSE`, `AUDIO`): `screenSizeInch`, `resolution`, `refreshRateHz`, `panelType`, `srgbCoverage`, `slotGroup: 'PERIPHERAL'`.
     * Metadata benchmark (`benchmarkScore`, `benchmarkSource`, `benchmarkVersion`, `isEstimated`, `estimationMethod`, `referenceComponentId`).
  3. **Tài khoản demo mặc định:** Seed sẵn `user@smartpc.example` (`USER`) và `admin@smartpc.example` (`ADMIN`) bằng `hashPassword()` để phục vụ test RBAC và demo.
* **Lưu ý cho Member 2:** Các linh kiện tạm do Member 3 bổ sung trong `TEMP_SEED_COMPONENTS_M3` (13 bản ghi hậu tố SKU `-TMP`, xem chi tiết ở [TEMP_M3_SEED_NOTES.md](file:///c:/Users/tiger/Documents/smart-builder/backend/prisma/TEMP_M3_SEED_NOTES.md)) cần được Member 2 rà soát, chuẩn hóa thông số thật và gom về `SEED_COMPONENTS` khi chốt catalog chính thức. **Cảnh báo phối hợp:** khi xóa hoặc đổi tên các SKU `-TMP`, bắt buộc cập nhật đồng bộ với Member 3 vì [suite2-scoring-solver.test.ts](file:///c:/Users/tiger/Documents/smart-builder/backend/tests/suite2-scoring-solver.test.ts) đang tham chiếu trực tiếp các SKU tạm này.

---

## 2.9. Đặc tả Tích hợp Frontend Thuộc Phạm vi Member 2

Tuân thủ [frontend-architecture.md](../rules/domains/frontend-architecture.md) (dùng `apiRequest` + TanStack Query kèm `AbortSignal`, không hiển thị mã nội bộ `R1–R10` hay `PARTIAL` thô lên UI người mua):

### 1. Trang Gian hàng 3 Tầng (`/catalog`) — [StorefrontPage.tsx](file:///c:/Users/tiger/Documents/smart-builder/frontend/src/features/storefront/StorefrontPage.tsx)
* **Gọi API:** `GET /api/catalog/components?q=...&inStockOnly=true` qua TanStack Query (`staleTime: 20_000`, truyền `signal` chống race condition khi gõ tìm kiếm).
* **Nhóm lọc hiển thị:** 9 tab nhóm (`Tất cả`, `CPU`, `Mainboard`, `RAM`, `GPU`, `SSD / HDD`, `PSU / Case / Tản`, `Quạt & Wi-Fi`, `Màn & Ngoại vi`), kết hợp lọc theo Hãng (`brand`), Khoảng giá (`< 3tr`, `3–7tr`, `> 7tr`), Tồn kho (`inStockOnly`), Sắp xếp giá (`price-asc` / `price-desc`).
* **Hành động trên từng thẻ sản phẩm:**
  * Xem thông số chi tiết (`ProductDetailDialog`).
  * Mua lẻ: gọi `POST /api/cart/items` (`commerce` của Member 1) và invalidate `['cart']`.
  * **"Lắp thử" (`handleTryInWorkbench`):** Đưa linh kiện vào đúng khe trên `app-store` (`putWorkbenchPart`) và điều hướng sang `/workbench`.

### 2. Khu Quản trị Catalog (`/admin`) — [AdminPage.tsx](file:///c:/Users/tiger/Documents/smart-builder/frontend/src/features/admin/AdminPage.tsx)
* **Phạm vi của Member 2 trong Admin:** Quản lý toàn bộ 15 loại linh kiện thuộc 3 tầng (`CORE` / `EXPANSION` / `PERIPHERAL`), tách biệt với tab duyệt 6 trạng thái đơn hàng của Member 1:
  * Danh sách linh kiện + tìm kiếm, lọc, hiển thị trạng thái `specVerified` và `isEstimated`.
  * Form Thêm mới (`POST /api/catalog/components`) & Chỉnh sửa giá/tồn kho/thông số (`PATCH /api/catalog/components/:id`).
  * Hộp thoại Nhập hàng loạt JSON (`POST /api/catalog/import`).
  * Công cụ **AI Bóc tách thông số** (`POST /api/catalog/extract-spec`): dán mô tả thô → nhận JSON gợi ý (`specVerified: false`) → Admin kiểm tra lại rồi mới lưu.
  * *(Khi bổ sung soft-delete)*: Nút Xóa/Ẩn linh kiện bắt buộc đi qua `AlertDialog` xác nhận (`BR-010`).

### 3. Phối hợp Tích hợp Kiểm tra Tương thích trên Tự lắp (`/workbench`) — [WorkbenchPage.tsx](file:///c:/Users/tiger/Documents/smart-builder/frontend/src/features/workbench/WorkbenchPage.tsx)
* **Tổ chức khe 3 tầng:** `CORE_SLOTS` (8 khe), `EXPANSION_SLOTS` (`HDD`, `CASE_FAN`, `EXPANSION_CARD`), `PERIPHERAL_SLOTS` (`MONITOR`, `KEYBOARD`, `MOUSE`, `AUDIO`).
* **Gọi API:** Mỗi khi người dùng thay đổi linh kiện, số lượng RAM/SSD (`quantities`), bật/tắt `useIgpu`, hoặc thêm mở rộng/ngoại vi → gọi `POST /api/compatibility/check`.
* **Hiển thị kết quả cho người dùng:**
  * Dùng `RULE_SLOT_MAP` (`R1`–`R10` → các khe liên quan) để gắn cảnh báo trực quan (`⚠ + 👁`) ngay tại các khe xung đột, diễn đạt bằng tiếng Việt tự nhiên.
  * Lọc gợi ý nhanh ứng viên (`quickCandidateCompat`) trên danh sách chọn bên phải.
  * Tách riêng hiển thị giá **Thùng PC** (`pcTotalPriceVnd`) và **Ngoại vi** (`peripheralsTotalPriceVnd`).
  * **Chặn nút Lưu cấu hình & Thêm vào giỏ** nếu `isCompatible === false` hoặc chưa đủ lõi (`filledSlotsCount < 8`).

---

## 2.10. Checklist Nghiệm thu (Definition of Done — 100% Member 2)

- [x] **Đầu việc 1 — Backend `catalog` + `compatibility`:** Hoàn chỉnh đủ API Gian hàng 3 tầng (gồm lọc `slotGroup`/`tier` và soft-delete Admin), `CatalogSourceAdapter` (map đủ cột Tầng 2/3 & `iGPU`), `SpecExtractorService`, `InventoryPort` (ACID Atomic `reserveStockAtomic` / `releaseStock`), và `CompatibilityEngine` (`R1–R10`, `useIgpu`, 5 cảnh báo mềm, báo lỗi sớm & đồng thời).
- [x] **Đầu việc 2 — Seed dữ liệu mẫu:** `npx prisma db push` & `npm run db:seed` chạy idempotent, nạp đủ 42+ linh kiện 3 tầng và danh sách `workloads`.
- [x] **Đầu việc 3 — Kiểm thử đạt chuẩn:** `npm run typecheck` và `npm test` pass 100% (**7/7 files, 74/74 tests**); `Suite 1` phủ đủ `R1–R10`, `useIgpu`, cảnh báo mềm, 4 trạng thái `verificationStatus` (Coverage **99.48% Stmts / 96.95% Branch / 100% Funcs / 99.48% Lines ≥ 90%**); có test Concurrency cho `reserveStockAtomic` và Idempotency cho `releaseStock`.
- [x] **Đầu việc 4 — Frontend Catalog/Admin & Workbench:** `StorefrontPage.tsx`, phần Catalog của `AdminPage.tsx`, và tích hợp `/api/compatibility/check` trên `WorkbenchPage.tsx` hoạt động ổn định, không lộ mã kỹ thuật nội bộ lên giao diện người mua (`npm run build` & `npm test` ở `frontend/` pass **11/11 tests**).
