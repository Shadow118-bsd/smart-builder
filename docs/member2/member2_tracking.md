# BẢNG THEO DÕI TIẾN ĐỘ — MEMBER 2 (MODULE 2)

> **Phạm vi:** Sub-module **`catalog`** (Kho linh kiện 3 tầng, AI bóc tách thông số, điểm hiệu năng tự động, ACID tồn kho, Gian hàng & Quản trị kho) và Sub-module **`compatibility`** (10 luật tương thích `R1–R10`, nhánh `iGPU`, cảnh báo mềm).  
> **Nhánh Git:** `Huy` (tracking `origin/Huy`)  
> **Commit gần nhất (trước đợt chốt 2026-12-31):** `177278c` — `"feat: upgrade consultative advisor, skyline pareto solver, level-3 hardening and studio UI"` *(sau chuỗi `b177953`, `5ee3604`, `c7b9b47`)*  
> **Cập nhật lần cuối:** `2026-12-31`

---

## Tổng quan tiến độ

| Sub-module | Trạng thái | Ghi chú |
| :--- | :--- | :--- |
| **`catalog`** (DB/Seed + Backend + Frontend + Test) | ✅ **Hoàn thành** | Đã commit `b177953` + ảnh thật `c7b9b47` + nâng cấp `177278c` (3-Tier `BenchmarkResolver`, Admin Workloads CRUD, `audit_logs`, RAM bus/CL/ECC). Đã đồng bộ `SpecExtractorService`, Frontend types/Admin RAM edit UI & `suite-catalog.test.ts` (`9/9 PASS`). |
| **`compatibility`** (Backend engine + API `/check` + `suite1` + tích hợp Workbench) | ✅ **Hoàn thành** | Đã commit `5ee3604` + nâng cấp `177278c` (thêm `WARN_VRM_CPU_MISMATCH`, `WARN_COOLER_TDP_MISMATCH`, `WARN_PSU_HEADROOM_LOW`). Đã bổ sung unit test cho 3 cảnh báo mới (`26/26 PASS`, Coverage **99.56% Stmts / 97.23% Branch / 100% Funcs / 99.56% Lines**). |
| **Docs-as-Code, Docker & Browser Audit** | ✅ **Hoàn thành** | Đã đồng bộ `index.md`, `module2-engineering-spec.md`, `member2_tracking.md`; Docker `pg` / `api` / `web` healthy; Browser Audit PASS `4/4` nhóm (`0` lỗi console, `0` failed requests, `54/54` ảnh `.webp`). |

---

## 1. Chức năng đã hoàn thành (Sub-module `catalog`)

### 1.1. Database & Seed dữ liệu chính thức 3 tầng (`backend/prisma/`)
- **Thêm index tối ưu truy vấn:** `@@index([slotGroup, isActive])` trên bảng `Component` (`schema.prisma`).
- **Gỡ bỏ hoàn toàn khối seed tạm `-TMP`:**
  - Xóa `TEMP_SEED_COMPONENTS_M3`, gộp toàn bộ linh kiện Tầng 1/2/3 không trùng vào `SEED_COMPONENTS` (`catalog-data.ts`).
  - Loại bỏ bản ghi trùng `MB-MSI-B760M-WIFI-TMP` (đã có `MB-MSI-B760M-D4`).
  - Bổ sung đầy đủ `hasIntegratedGpu` / `igpuBenchmarkScore` cho cả 8 CPU.
  - Giữ alias `ALL_SEED_COMPONENTS` trỏ về `SEED_COMPONENTS` để tương thích ngược.
- **Chuẩn hóa `seed.ts`:**
  - Dùng `getCategorySlotGroup(c.category)` thay vì fallback cứng `'CORE'`.
  - Tự động soft-deactivate (`isActive: false`) các bản ghi cũ có `externalSku` kết thúc bằng `'-TMP'` khi chạy lại seed trên DB hiện có, tránh trùng thẻ sản phẩm.
- **Cập nhật bàn giao:** Đánh dấu hoàn tất trong `TEMP_M3_SEED_NOTES.md` kèm bảng ánh xạ SKU cũ → chính thức.

### 1.2. Backend Sub-module `catalog` (`backend/src/modules/catalog/`)
- **Contracts (`contracts/index.ts`):** Bổ sung các field tùy chọn (không phá vỡ tương thích) `slotGroup?`, `tier?`, `includeInactive?` vào `CatalogFilter`.
- **Repository & ACID Inventory (`infrastructure/prisma-catalog.repository.ts`):**
  - Export `mapComponent` dùng chung (tránh rò rỉ Prisma entity).
  - Hỗ trợ lọc theo `slotGroup`/`tier`, `includeInactive` và tìm theo `externalSku` trong tham số `q`.
  - Bổ sung `updateComponent()` và `softDeleteComponent()`.
  - Siết chặt `reserveStockAtomic` (`BR-008`): validate số lượng nguyên dương, gộp trùng dòng, **sắp xếp `componentId` tăng dần chống deadlock**, giữ nguyên `ConflictAppError` (HTTP **409**) cho `OUT_OF_STOCK` để bảo toàn hợp đồng với module `commerce` (Member 1).
  - Siết chặt `releaseStock` (`BR-009`): atomic claim-then-increment (`RESERVED -> RELEASED` trước khi cộng lại tồn kho) chống cộng trùng khi gọi lặp.
- **Adapter nhập hàng loạt JSON & CSV (`application/catalog-source.adapter.ts`):**
  - Map đủ toàn bộ 15 cột Tầng 2/3 & `iGPU`, ép chuẩn `slotGroup: getCategorySlotGroup(item.category)`.
  - Bọc batch upsert trong `$transaction`.
  - Bảo vệ các linh kiện đã kiểm duyệt (`specVerified = true`) khỏi bị ghi đè thông số chưa kiểm duyệt.
  - Bổ sung **nhập CSV đầy đủ (`parseCatalogCsv`)**: hỗ trợ RFC-4180 quotes, UTF-8 BOM, tự động ép kiểu số/boolean/mảng phân cách bởi `|` hoặc `;`.
  - Tích hợp `BenchmarkResolverService` tự động tính điểm cho `CPU`/`GPU` khi chưa có `benchmarkScore` tường minh.
- **AI Bóc tách thông số (`application/spec-extractor.service.ts`):**
  - Mở rộng `ExtractedSpecSchema` bao phủ đủ 3 tầng + `iGPU`.
  - Nâng cấp `deterministicExtractSpec` theo ngữ cảnh danh mục (sửa lỗi nhầm RAM sang VRAM và lỗi regex word-boundary cho `27"`).
  - Bổ sung seam inject LLM runner, timeout `8000ms` và fallback có ghi log cảnh báo (`logger.warn`).
  - Luôn ép `specVerified: false` để bắt buộc Admin kiểm duyệt lại.
- **Domain tính điểm hiệu năng tự động (`domain/benchmark-resolver.service.ts` — mới):**
  - Pure TypeScript domain service (`0%` Prisma/Express import).
  - Chỉ tính điểm cho `CPU` và `GPU` (các loại khác trả `null`, `isEstimated: false`).
  - **Lớp 1 (Chuẩn):** Tra bảng model chuẩn theo baseline hệ thống (`i5-12400F = 12000`, `RTX 3060 = 8800`) → `isEstimated: false`.
  - **Lớp 2a (Ước lượng theo biến thể GPU):** Nhân hệ số hậu tố (`Ti` +18%, `SUPER` +14%, `XT` +14%, `XTX` +22%, ...) → `isEstimated: true`.
  - **Lớp 2b (Ước lượng theo phân khúc giá):** Nội suy tuyến tính từ các linh kiện cùng loại đã có điểm chuẩn (clamp `[0.5x, 1.4x]`) → `isEstimated: true`.
  - **Lớp 3:** Fallback an toàn `null`.
- **Presentation / Routes (`presentation/catalog.routes.ts`):**
  - Gỡ bỏ gọi trực tiếp `prisma.component.update` trong router, chuyển hết qua repository.
  - Thêm `optionalAuth`: chỉ `ADMIN` mới được truyền `includeInactive=true` hoặc xem linh kiện đã ẩn theo ID.
  - Validate `tier`, `slotGroup`, `specVerified`, và ràng buộc `minPrice <= maxPrice`.
  - Thêm `isActive` vào `PATCH /api/catalog/components/:id` và thêm endpoint soft-delete `DELETE /api/catalog/components/:id`.
  - Ghi structured Audit Log (6 field) cho thao tác ghi của Admin.
  - Tự động resolve lại điểm hiệu năng trong `PATCH` khi bỏ trống `benchmarkScore` và (`existing.benchmarkScore === null`, hoặc đổi `name`/`category`, hoặc đang là `isEstimated` và đổi giá).
- **Exports (`index.ts`):** Export `mapComponent`, `CatalogSourceAdapter`, `parseCatalogCsv`, `SpecExtractorService`, `deterministicExtractSpec`, `BenchmarkResolverService`, `BenchmarkResolution`, `BenchmarkPeer`.

### 1.3. Frontend Gian hàng & Quản trị Kho (`frontend/src/`)
- **Trang Gian hàng (`features/storefront/StorefrontPage.tsx`):**
  - Đảo chiều nút lọc tồn kho từ `Chỉ còn hàng` (mặc định bật) sang **`Hiện sản phẩm hết hàng`** (mặc định tắt — không hiện sản phẩm hết hàng; khi tick vào sẽ hiện cả sản phẩm hết hàng; giữ nguyên contract backend `inStockOnly=true`).
- **Trang Kho linh kiện Admin (`features/admin/AdminPage.tsx`):**
  - Bổ sung bộ lọc tầng (`#adm-tier-filter`) và lọc loại linh kiện (`#adm-cat-filter`) dùng Radix `Select` có chia nhóm `SelectGroup` / `SelectLabel` / `SelectSeparator` (bỏ hậu tố tầng lặp lại ở từng dòng).
  - Khi chọn tầng → `#adm-cat-filter` chỉ hiển thị linh kiện thuộc tầng đó. Khi chọn 1 loại cụ thể → khóa `#adm-tier-filter` nhưng **không ghi đè** giá trị đang hiển thị.
  - Bổ sung toggle `Hiện món đã ẩn` (`?includeInactive=true`).
  - Xóa dòng subtitle thừa `"Quản lý toàn bộ 57 SKU: Lõi PC, Mở rộng nội bộ và Màn hình / Ngoại vi"` dưới tiêu đề `Kho linh kiện 3 tầng`.
  - **Input số thân thiện tiếng Việt:** Chuyển giá/tồn kho (`newPrice`, `newStock`, `editPrice`, `editStock`) sang `string` + `type="text" inputMode="numeric"` với định dạng dấu chấm hàng nghìn tự động (`10.000`, `8.500.000`), xử lý triệt để lỗi dính số `0` và lỗi `step` HTML5.
  - **Hộp thoại Sửa:** Sửa tên, giá, tồn kho, đường dẫn ảnh, `specVerified`; hiển thị thẻ **Điểm hiệu năng** chỉ đọc (read-only) tối giản: chỉ hiện nhãn **`Điểm hiệu năng`**, con số đã format và badge **`Chuẩn` / `Ước lượng`** (đã bỏ input nhập tay, `"(Hệ thống tự tính)"`, `"PassMark"`, và dòng `"Scaled..."`).
  - **Hộp thoại Thêm:** Ảnh mặc định theo `defaultImageUrlForCategory`, hiển thị chip đầy đủ từ `extract-spec`, công tắc `Đã kiểm duyệt thông số` (đã bỏ banner giải thích tự tính điểm theo yêu cầu).
  - **Hộp thoại Nhập hàng loạt JSON/CSV:** Chuyển đổi JSON ↔ CSV, nút chọn file `.json/.csv/.txt`, sửa contract phản hồi khớp backend (`{ sourceName, totalProcessed, created, updated }`), sửa tràn ngang bằng `[field-sizing:fixed] h-48 w-full min-w-0 resize-y overflow-auto break-words` và `sm:max-w-[600px] overflow-x-hidden`.
  - **Soft-delete & Khôi phục:** Đổi icon nút `Ẩn` từ `Trash2` sang **`EyeOff`**, bắt buộc xác nhận qua `AlertDialog` (`role="alertdialog"`), kèm nút `Khôi phục` (`PATCH { isActive: true }`).
- **UI Primitives & CSS:**
  - Tạo mới `components/ui/select.tsx` (shadcn/ui style trên `radix-ui`): xử lý chống tràn & tự cuộn dọc trang bằng `max-h-[min(320px,var(--radix-select-content-available-height))]` và `collisionPadding={12}`.
  - Cập nhật `styles/tokens.css`: thêm rule `html body[data-scroll-locked]` ép `--removed-body-scroll-bar-size: 0px !important; margin-right: 0px !important; padding-right: 0px !important;` để chặn giật co màn hình ngang do `react-remove-scroll`.
- **Format & Types (`lib/format.ts`, `lib/types.ts`):**
  - Thêm `isActive?`, `benchmarkSource?`, `estimationMethod?` vào `ComponentItem`.
  - Sửa `case 'CASE'` đọc `maxGpuLengthMm`.
  - Thêm `defaultImageUrlForCategory()` (tránh ảnh 404 SVG cho Tầng 2/3).
  - Tách `EXPANSION_TYPE_LABELS` Việt hóa (`WIFI_PCIE` → `Card thu sóng Wi-Fi`, ...) dùng chung cho `partSpecLine` và `partFullSpecs`, bổ sung nhãn `iGPU`, Tầng 2, Tầng 3.

### 1.4. Kiểm thử tự động
- **Tạo mới `backend/tests/suite-catalog.test.ts` (7 nhóm test):** Seed 3 tầng, query/filter + RBAC `includeInactive`, Admin CRUD/soft-delete/`.strict()`/`SafeImageUrlSchema`, JSON+CSV import & bảo vệ `specVerified`, SpecExtractor category-aware + LLM timeout fallback, ACID concurrency/idempotency/sort chống deadlock, và `BenchmarkResolverService` + end-to-end `POST /api/catalog/components`.
- **Cập nhật `backend/tests/suite2-scoring-solver.test.ts`:** Đổi các chuỗi SKU `-TMP` sang SKU chính thức.
- **Cập nhật `frontend/src/testing/app-ui.test.tsx`:** Reset `authModalOpen: false` trong `beforeEach`; bổ sung 2 test mới (Storefront hiển thị `maxGpuLengthMm` của Case & thông số Monitor với `QueryClient` mới; Admin Inventory soft-delete `AlertDialog` & toast nhập CSV `created`/`updated`).

---

## 2. Chi tiết 22 file đã tạo mới & chỉnh sửa (Commit `b177953`)

| Nhóm | File | Thao tác | Biến động dòng |
| :--- | :--- | :--- | :--- |
| **Database / Prisma** | [schema.prisma](file:///c:/Users/tiger/Documents/smart-builder/backend/prisma/schema.prisma) | Sửa | `1` (thêm `@@index([slotGroup, isActive])`) |
| **Database / Prisma** | [catalog-data.ts](file:///c:/Users/tiger/Documents/smart-builder/backend/prisma/catalog-data.ts) | Sửa | `223` (gỡ `-TMP`, gộp seed 3 tầng + `iGPU`) |
| **Database / Prisma** | [seed.ts](file:///c:/Users/tiger/Documents/smart-builder/backend/prisma/seed.ts) | Sửa | `17` (`getCategorySlotGroup`, ẩn `-TMP` cũ) |
| **Database / Prisma** | [TEMP_M3_SEED_NOTES.md](file:///c:/Users/tiger/Documents/smart-builder/backend/prisma/TEMP_M3_SEED_NOTES.md) | Sửa | `26` (đánh dấu hoàn tất, bảng SKU mapping) |
| **Backend `catalog`** | [contracts/index.ts](file:///c:/Users/tiger/Documents/smart-builder/backend/src/modules/catalog/contracts/index.ts) | Sửa | `3` (thêm `slotGroup?`, `tier?`, `includeInactive?`) |
| **Backend `catalog`** | [domain/benchmark-resolver.service.ts](file:///c:/Users/tiger/Documents/smart-builder/backend/src/modules/catalog/domain/benchmark-resolver.service.ts) | **Tạo mới** | `249` (resolve điểm CPU/GPU 3 lớp thuần TS) |
| **Backend `catalog`** | [application/catalog-source.adapter.ts](file:///c:/Users/tiger/Documents/smart-builder/backend/src/modules/catalog/application/catalog-source.adapter.ts) | Sửa | `415` (15 cột 3 tầng, `$transaction`, `parseCatalogCsv`, bảo vệ `specVerified`) |
| **Backend `catalog`** | [application/spec-extractor.service.ts](file:///c:/Users/tiger/Documents/smart-builder/backend/src/modules/catalog/application/spec-extractor.service.ts) | Sửa | `309` (category-aware, regex `27"`, LLM timeout `8000ms` + fallback) |
| **Backend `catalog`** | [infrastructure/prisma-catalog.repository.ts](file:///c:/Users/tiger/Documents/smart-builder/backend/src/modules/catalog/infrastructure/prisma-catalog.repository.ts) | Sửa | `82` (`mapComponent`, filter 3 tầng/SKU, soft-delete, ACID deadlock-free) |
| **Backend `catalog`** | [presentation/catalog.routes.ts](file:///c:/Users/tiger/Documents/smart-builder/backend/src/modules/catalog/presentation/catalog.routes.ts) | Sửa | `176` (`optionalAuth`, `DELETE` soft-delete, validation, 6-field Audit Log) |
| **Backend `catalog`** | [index.ts](file:///c:/Users/tiger/Documents/smart-builder/backend/src/modules/catalog/index.ts) | Sửa | `6` (export các service/helper mới) |
| **Backend Tests** | [suite-catalog.test.ts](file:///c:/Users/tiger/Documents/smart-builder/backend/tests/suite-catalog.test.ts) | **Tạo mới** | `765` (7 nhóm test đầy đủ cho `catalog`) |
| **Backend Tests** | [suite2-scoring-solver.test.ts](file:///c:/Users/tiger/Documents/smart-builder/backend/tests/suite2-scoring-solver.test.ts) | Sửa | `16` (đổi SKU `-TMP` sang SKU chính thức) |
| **Frontend** | [components/ui/select.tsx](file:///c:/Users/tiger/Documents/smart-builder/frontend/src/components/ui/select.tsx) | **Tạo mới** | `178` (`Select` Radix + chống tràn/tự cuộn dọc) |
| **Frontend** | [features/admin/AdminPage.tsx](file:///c:/Users/tiger/Documents/smart-builder/frontend/src/features/admin/AdminPage.tsx) | Sửa | `725` (tab Kho linh kiện & dialogs Thêm/Sửa/Import/Ẩn) |
| **Frontend** | [features/storefront/StorefrontPage.tsx](file:///c:/Users/tiger/Documents/smart-builder/frontend/src/features/storefront/StorefrontPage.tsx) | Sửa | `14` (nút `Hiện sản phẩm hết hàng`, mặc định tắt) |
| **Frontend** | [lib/format.ts](file:///c:/Users/tiger/Documents/smart-builder/frontend/src/lib/format.ts) | Sửa | `61` (`maxGpuLengthMm`, default image, nhãn Việt hóa) |
| **Frontend** | [lib/types.ts](file:///c:/Users/tiger/Documents/smart-builder/frontend/src/lib/types.ts) | Sửa | `3` (field `isActive?`, `benchmarkSource?`, `estimationMethod?`) |
| **Frontend** | [styles/tokens.css](file:///c:/Users/tiger/Documents/smart-builder/frontend/src/styles/tokens.css) | Sửa | `7` (chặn giật layout ngang `react-remove-scroll`) |
| **Frontend Tests** | [testing/app-ui.test.tsx](file:///c:/Users/tiger/Documents/smart-builder/frontend/src/testing/app-ui.test.tsx) | Sửa | `207` (reset `authModalOpen`, thêm 2 test Storefront & Admin) |
| **Tài liệu** | [docs/member2/index.md](file:///c:/Users/tiger/Documents/smart-builder/docs/member2/index.md) | **Tạo mới** | `69` (hướng dẫn đọc tài liệu dự án) |
| **Tài liệu** | [docs/member2/module2-engineering-spec.md](file:///c:/Users/tiger/Documents/smart-builder/docs/member2/module2-engineering-spec.md) | **Tạo mới** | `352` (đặc tả kỹ thuật chuyên sâu Module 2) |

---

## 3. Sub-module `compatibility` & Hoàn tất DoD Module 2 (Đợt 2)

### 3.1. Những thay đổi đã hoàn thành (`compatibility`)
- **Backend Domain (`backend/src/modules/compatibility/domain/compatibility-engine.ts`):**
  - Gắn marker truy xuất `// Implements: BR-001, BR-002, BR-004`.
  - **Báo đủ lỗi đồng thời:** Tách `else if` thành các `if` độc lập ở **R2** (`ramType` + `ramSticks > ramSlots`), **R5** (`eps8PinCount < 1` + `12VHPWR`/`pcie8PinCount`), và **R7** (`supportedSockets` + `radiatorSizeMm`/`coolerHeightMm`).
  - **Báo lỗi sớm trên Workbench (`PARTIAL`):**
    - **R4 (`useIgpu`):** Phát lỗi ngay khi chọn CPU `hasIntegratedGpu === false` dù chưa chọn PSU (chỉ push `'R4'` vào `checkedRules` khi đủ điều kiện PSU + TDP).
    - **R7:** Kiểm tra sớm xung đột socket (`CPU + Cooler`) hoặc chiều cao/radiator (`Case + Cooler`) khi mới lắp 2 món, chỉ push `'R7'` vào `checkedRules` khi đủ cả 3 món + thông số.
  - **Rút gọn thông báo & đồng bộ nhãn khe UI:** Dùng đúng nhãn khe trên giao diện (`MAINBOARD`, `CPU`, `RAM`, `GPU`, `VỎ MÁY`, `TẢN NHIỆT`, `NGUỒN`, `SSD`, `Ổ cứng HDD`, `Quạt thùng máy`, `Card mở rộng`, `Màn hình`) kèm thông số chuẩn ngắn gọn trong ngoặc; bỏ tên thương mại dài ở R4 iGPU, `WARN_MONITOR_RES_GPU_MISMATCH` và `WARN_ESTIMATED_BENCHMARK`.
  - **Tinh chỉnh UX Workbench (`WorkbenchPage.tsx`):** Bỏ pill dư `{N} xung đột` / `Không thể kiểm tra` ở thanh tab trên; bỏ dòng tên vỏ máy ở tiêu đề mục 2; bỏ dòng `constraintHint` ở cột trái; thêm `Ước lượng` (`whitespace-nowrap shrink-0`) trực tiếp trên ô khe và hiển thị nguyên câu cảnh báo ngắn trong modal `Xem lưu ý`; **chặn nút `+` (và không cho bấm thêm từ cột trái)** ngay khi đạt giới hạn phần cứng ở tab `Mở rộng` (`HDD`, `Quạt thùng máy`, `Card mở rộng`) kèm ghi chú nhẹ nhàng.
  - **Chuẩn hóa cảnh báo mềm:**
    - `WARN_UNKNOWN_TDP` chỉ phát khi thực sự thiếu `cpu.tdpWatts` (hoặc `gpu.tdpWatts` khi dùng card rời), không phát nhầm khi chỉ thiếu `psu.psuWattage`.
    - `WARN_REDUNDANT_WIFI` nhận diện regex `/WI-?FI/i` trên `${expansionType ?? ''} ${name}` (bắt đúng cả `"Wi-Fi 6"` khi `expansionType` trống).
    - `WARN_MONITOR_RES_GPU_MISMATCH` mở rộng nhận diện `QHD` và `UHD` bên cạnh `2K`, `1440`, `4K`, `2160`, `>= 144Hz`.
- **Backend API & Wiring (`compatibility.routes.ts`, `compatibility/index.ts`, `app.ts`):**
  - Gắn `// Implements: FR-007, BR-001, BR-002`; hỗ trợ inject tùy chọn `deps?: { catalog?, engine?, scoring? }` (DIP & testability) và giữ nguyên tương thích ngược `createCompatibilityRouter(prisma)`.
  - Validate nghiêm ngặt đúng `category` cho 8 khe lõi (`cpuId -> CPU`, ...), đúng `slotGroup === 'EXPANSION'` cho `addons`, đúng `slotGroup === 'PERIPHERAL'` cho `peripheralIds` → trả `400 INVALID_COMPONENT_IDS`.
  - Deduplicate `peripheralIds` và gộp dòng `addons` trùng `componentId` (kiểm soát tổng `quantity <= 12`).
  - Export `createCompatibilityRouter` qua barrel `modules/compatibility/index.ts` và bỏ deep-import trong `app.ts`.
- **Kiểm thử & Coverage (`backend/package.json`, `backend/tests/suite1-compatibility.test.ts`):**
  - Cài `@vitest/coverage-v8@3.0.9` và thêm script `"test:coverage": "vitest run --coverage"`.
  - Cập nhật `makePart()` map đủ 15 trường Tầng 2/3 & `iGPU`.
  - Mở rộng `suite1-compatibility.test.ts` lên **23 tests** (6 nhóm: `R1–R7` Pass/Fail/Boundary/Missing/Multi-Issue, `useIgpu`, `R8–R10` & `WARN_REDUNDANT_WIFI`, Tier 3 & 5 cảnh báo mềm, đủ 4 trạng thái bảng chân trị `isCompatible × verificationStatus`, và Supertest HTTP integration cho `POST /api/compatibility/check`).
- **Frontend Workbench & UI Tests (`WorkbenchPage.tsx`, `app-ui.test.tsx`):**
  - Hiển thị dải **cảnh báo mềm** màu hổ phách tiếng Việt tự nhiên (`WARN_REDUNDANT_WIFI`, `WARN_MONITOR_RES_GPU_MISMATCH`, `WARN_UNKNOWN_TDP`, `WARN_ESTIMATED_BENCHMARK` — ẩn `WARN_INCOMPLETE_SLOTS` và không lộ mã `WARN_*`), không chặn nút Lưu/Thêm giỏ, hỗ trợ mở modal `"Xem lưu ý"`.
  - Siết chặt `canCommitBuild` bắt buộc `Boolean(checkQuery.data?.isCompatible) && !checkQuery.isError && !checkQuery.isFetching`; bổ sung banner lỗi API kèm nút `Thử lại`.
  - Phân định rõ badge trạng thái trên Header (`Đang kiểm tra...` / `Không thể kiểm tra` / `Chưa đủ thông số xác minh` / `Tương thích 100%`) — không lộ `VERIFIED`/`PARTIAL`.
  - Nâng cấp `quickCandidateCompat()` phủ đầy đủ `R1–R10` + `useIgpu` cho cả `CORE` và `EXPANSION`, bật công tắc `"Chỉ món hợp"` cho `EXPANSION` và thêm icon cảnh báo trên tab `Mở rộng` khi có lỗi `R8–R10`.
  - Thêm 3 test UI mới cho `WorkbenchPage` (xung đột + modal + khóa nút + sạch mã nội bộ; cảnh báo mềm không chặn Lưu/Giỏ; lỗi API `/check` khóa nút + nút Thử lại) và reset state workbench trong `beforeEach`.

### 3.2. Checklist Definition of Done (theo [module2-engineering-spec.md](./module2-engineering-spec.md) §2.10)
- [x] **Sub-module `catalog` Backend:** API 3 tầng, lọc `slotGroup`/`tier`/`specVerified`/`includeInactive`, soft-delete Admin, `CatalogSourceAdapter` (JSON + CSV, 15 cột 3 tầng), `SpecExtractorService`, `BenchmarkResolverService`, `InventoryPort` ACID Atomic.
- [x] **Sub-module `compatibility` Backend:** `CompatibilityEngine` (`R1–R10`, `useIgpu`, 5 cảnh báo mềm, báo lỗi sớm & đủ lỗi đồng thời) và `POST /api/compatibility/check` (category check, dedup, addon merge, DI seam).
- [x] **Seed dữ liệu mẫu:** `catalog-data.ts` & `seed.ts` sạch `-TMP`, idempotent, đủ 3 tầng và `workloads`.
- [x] **Kiểm thử `catalog`:** `suite-catalog.test.ts` (concurrency/idempotency/deadlock/CSV/RBAC/benchmark) và 2 test UI Storefront/Admin pass.
- [x] **Kiểm thử `compatibility` (`suite1`):** 23 tests (unit + Supertest integration), đạt Coverage **99.48% Stmts / 96.95% Branch / 100% Funcs / 99.48% Lines** (vượt ngưỡng ≥ 90%).
- [x] **Frontend Catalog & Admin:** `StorefrontPage.tsx`, tab Kho linh kiện `AdminPage.tsx`, `select.tsx`, `format.ts` đã build & pass test.
- [x] **Frontend Workbench (`compatibility`):** Cảnh báo mềm, error/retry state, badge `VERIFIED`/`PARTIAL`, `quickCandidateCompat` `R1–R10` + `iGPU`, và 3 test UI mới pass.

---

## 4. Kết quả kiểm thử (Verification), Ranh giới Team & Ghi chú triển khai

### 4.1. Kết quả chạy kiểm thử tự động (sau khi hoàn tất `compatibility`)
- **Backend:**
  - `npm run typecheck`: **PASS** (0 lỗi)
  - `npm test`: **PASS** — **7/7 test files, 74/74 tests** (trong đó `suite1-compatibility.test.ts`: **23/23 tests**)
  - `npx vitest run tests/suite1-compatibility.test.ts --coverage --coverage.include=src/modules/compatibility/domain/compatibility-engine.ts`: **PASS** — **99.48% Stmts · 96.95% Branch · 100% Funcs · 99.48% Lines**
- **Frontend:**
  - `npm run typecheck`: **PASS** (0 lỗi)
  - `npm test`: **PASS** — **1/1 file, 11/11 tests**
  - `npm run build`: **PASS** (`dist/` build thành công trong `3.44s`, exit code `0`)

### 4.2. Ranh giới trách nhiệm đã tuân thủ
- **Không chạm** code của Member 1 (`commerce`, `auth`, `aiAssistant`, tab Tổng quan & tab Đơn hàng trong `AdminPage.tsx`).
- **Không chạm** logic `compatibility` engine hay logic `scoring`/`optimization`/`buildHistory`/`upgrade` của Member 3 (chỉ cập nhật chuỗi SKU `-TMP` trong `suite2-scoring-solver.test.ts`).
- **Bảo toàn hợp đồng API:** Giữ `OUT_OF_STOCK` trả `ConflictAppError` (HTTP **409**) cho `commerce`.
- **UX Copy sạch:** Không lộ mã nội bộ (`R1–R10`, `VERIFIED`, `PARTIAL`, `CORE`, `EXPANSION`, `PERIPHERAL`, `WIFI_PCIE`) trên giao diện người mua.

### 4.3. Lưu ý triển khai Docker & Git
- **Rebuild giao diện trên Docker sau khi kéo code:**
  - Nếu chỉ đổi Frontend: `docker compose up --build -d frontend` rồi hard-refresh (`Ctrl + Shift + R`).
  - Nếu đổi cả Backend/Seed: `docker compose up --build -d backend frontend`.
- **Kiểm tra UI thực tế trên trình duyệt:** Chưa tự động kiểm thử trực quan bằng trình duyệt đối với hành vi cuộn `Select` mới và đảo chiều `Hiện sản phẩm hết hàng` — nên xác nhận nhanh sau khi rebuild container `frontend`.
- **Trạng thái Git của tài liệu này:** Đã cập nhật đồng bộ toàn bộ `docs/member2/*` ngày `2026-12-31` để commit cùng đợt chốt hoàn thiện Module 2 trên nhánh `Huy` (chờ xác nhận trước khi `git push origin Huy`).

---

## 5. Đợt 3 — Bộ 54 Ảnh Sản Phẩm Thật Dark Studio `.webp` (Hướng 1A) & Preview Admin

### 5.1. Thay đổi đã hoàn thành
- **Bộ 54 ảnh thật Dark Studio `.webp` (`frontend/public/assets/parts/products/`):**
  - Thu thập ảnh chính hãng cho toàn bộ **54/54 SKU** 3 tầng (đúng model & biến thể màu Trắng/Đen cho cả 7 bản màu Trắng), tách nền sạch và ghép lên nền Dark Studio thống nhất (`800×600`, tỷ lệ `4:3`, spotlight mềm + bóng đổ tiếp xúc mặt sàn, `.webp` quality `85`, tổng dung lượng **`1.29 MB`**).
  - Đã duyệt mắt qua 3 Contact Sheet (`54/54` sạch watermark, không lẹm nền, đúng màu). Giữ nguyên 8 file `*-studio.jpg` và `*.svg` cũ làm fallback.
  - Ghi chú nhỏ minh bạch: `psu-msi-750gl-w` dùng ảnh MSI MAG A850GL White (MSI không sản xuất bản A750GL màu Trắng chính thức); `hdd-wd-blue-2tb` dùng ảnh chính hãng WD Blue 3.5" (nhãn trên vỏ ghi `1TB`).
- **Seed dữ liệu (`backend/prisma/catalog-data.ts`):**
  - Cập nhật toàn bộ **54/54** `imageUrl` sang `/assets/parts/products/<externalSku-lowercase>.webp`.
  - Cập nhật comment `CASE (5)` → `CASE (6)` và đã xóa 3 bản ghi test Admin UI cũ (`CASE-CSV-WEB-01`, `FAN-CSV-WEB-01`, `MON-TEST-WEB-01`) khỏi DB Docker.
- **Hiển thị ảnh & Admin Preview (`frontend/src/`):**
  - `components/ProductThumb.tsx`: thêm `onError` fallback (tự reset khi đổi `imageUrl`) cho `ProductThumb` & `PartThumbSm`; `ProductThumb` nền `#0d0e11` khớp `800×600`; `PartThumbSm` nền `#0e1013` + `object-contain` tránh cắt góc trong thumbnail `44×44`.
  - `styles/tokens.css`: bỏ `object-fit: cover;` cứng ở `.part-thumb-sm img` để class Tailwind (`object-contain` / `object-cover`) hoạt động đúng.
  - `components/ProductDetailDialog.tsx`: bỏ 2 ảnh gallery phụ hardcode sai loại (`case-studio.jpg`, `mainboard-studio.jpg`) khi sản phẩm đã có ảnh thật riêng, chỉ hiện hàng thumbnail khi `gallery.length > 1`, và thêm `onError` fallback.
  - `features/admin/AdminPage.tsx`: thêm ô xem trước ảnh trực tiếp (`PartThumbSm`) ngay cạnh ô nhập `Đường dẫn ảnh` trong cả hộp thoại Thêm mới (`#adm-img-url`) và Chỉnh sửa (`#edit-image`).
- **Kiểm thử tự động:**
  - `backend/tests/suite-catalog.test.ts`: thêm test kiểm tra cả 54 SKU trong `SEED_COMPONENTS` trỏ đúng `/assets/parts/products/<sku>.webp` và file tồn tại vật lý (`> 0 bytes`).
  - `frontend/src/testing/app-ui.test.tsx`: thêm test kiểm tra `ProductThumb` hiển thị ảnh `.webp` riêng và tự fallback về `STUDIO_PART_IMAGES.CPU` khi lỗi `error`.

### 5.2. Kết quả kiểm thử (Đợt 3)
- **Backend:** `npm run typecheck` **PASS** (0 lỗi) · `npm test` **PASS** — **7/7 files, 75/75 tests**.
- **Frontend:** `npm run typecheck` **PASS** (0 lỗi) · `npm test` **PASS** — **1/1 file, 13/13 tests** · `npm run build` **PASS** (`4.92s`).

---

## 6. Đợt 4 — Nâng cấp `177278c` & Chốt Nghiệm thu Cuối Module 2 (`2026-12-31`)

### 6.1. Các nâng cấp liên quan Module 2 từ `177278c`
- **Database & Audit:** Thêm cột `ramSpeedMhz`, `casLatency`, `isEcc`, `benchmarkProfileJson` trên `components` và bảng bất biến `audit_logs` (6 trường qua `AuditService`).
- **3-Tier `BenchmarkResolverService`:** Nâng cấp `MEASURED` / `k-NN ESTIMATED` đa chiều / Admin `overrideProfile`.
- **Admin Workloads CRUD:** Bổ sung `POST / PATCH / DELETE /api/catalog/workloads` và giao diện `AdminWorkloadsSection.tsx`.
- **Compatibility Engine:** Bổ sung 3 cảnh báo mềm (`WARN_VRM_CPU_MISMATCH`, `WARN_COOLER_TDP_MISMATCH`, `WARN_PSU_HEADROOM_LOW`), dùng chung helper `shared/utils/thermal-tier.ts`.

### 6.2. Đồng bộ & Chốt hoàn thiện ngày `2026-12-31`
- **`spec-extractor.service.ts`:** Mở rộng `ExtractedSpecSchema`, `emptyExtractedSpec()`, prompt LLM và regex fallback bóc tách `ramSpeedMhz`, `casLatency`, `isEcc` (chặn `Non-ECC` → `false`, giữ `specVerified: false`).
- **Frontend (`types.ts`, `format.ts`, `AdminPage.tsx`):** Bổ sung `HardwareBenchmarkProfile`, `ramSpeedMhz`, `casLatency`, `isEcc`; hiển thị thông số RAM tiếng Việt trong `partFullSpecs()`; thêm nhóm 3 ô sửa `Bus RAM (MHz)`, `Độ trễ (CL)`, `Hỗ trợ ECC` **chỉ khi sửa `RAM`** (giữ thẻ `Điểm hiệu năng` read-only).
- **Kiểm thử tự động bổ sung:**
  - `backend/tests/suite1-compatibility.test.ts` (`26/26 tests`): thêm test `WARN_VRM_CPU_MISMATCH`, `WARN_COOLER_TDP_MISMATCH`, `WARN_PSU_HEADROOM_LOW` (card rời + `useIgpu`).
  - `backend/tests/suite-catalog.test.ts` (`9/9 tests`): thêm test `SpecExtractor` RAM (`bus/CL/ECC`), Layer 2 `k-NN` & Layer 3 Admin `benchmarkProfile` override, import/PATCH RAM + `audit_logs`.
  - `frontend/src/testing/app-ui.test.tsx` (`14/14 tests`): thêm test hiển thị & submit 3 trường RAM chỉ trên linh kiện `RAM`.
- **Đồng bộ Docs-as-Code (`docs/member2/`):**
  - `index.md`: gỡ link chết `docs/PC_UPGRADE_CONTRACT.md` và bỏ nhắc `FR-010` / `BR-011`.
  - `module2-engineering-spec.md`: cập nhật 4 cột mới, `audit_logs`, 8 cảnh báo mềm, 3-Tier `BenchmarkResolverService`, Admin Workloads CRUD, `AdminWorkloadsSection.tsx`, `workbench-compat.ts` và số liệu nghiệm thu mới.

### 6.3. Bằng chứng Nghiệm thu Cuối (`2026-12-31`)
- **Backend:**
  - `npm run typecheck`: **PASS** (0 lỗi)
  - `npm run check:arch`: **PASS** (`47 files scanned, 0 violations`)
  - `npm test`: **PASS** — **9/9 files, 99/99 tests** *(chạy riêng `suite2-scoring-solver.test.ts`: `19/19 PASS` sau khi lần chạy song song chạm timeout 5000ms ở 1 test)*
  - Coverage `compatibility-engine.ts`: **99.56% Stmts · 97.23% Branch · 100% Funcs · 99.56% Lines** *(vượt ngưỡng ≥ 90%)*
- **Frontend:**
  - `npm run typecheck`: **PASS** (0 lỗi)
  - `npm test`: **PASS** — **4/4 files, 29/29 tests**
  - `npm run build`: **PASS** (`3.80s`)
- **Docker Compose & Trivy CVE Scan (`aquasec/trivy:0.58.1 --severity HIGH,CRITICAL`):**
  - `docker compose config --quiet` **PASS**; `docker compose up --build -d` **PASS** (`smart-pc-builder-db-init` exited 0; `smart-pc-builder-pg`, `smart-pc-builder-api` `:3001`, `smart-pc-builder-web` `:5173` đều **healthy**).
  - Gia cố `backend/Dockerfile` (`apk upgrade --no-cache` + gỡ `npm`/`npx`/`corepack`/`yarn` khỏi runtime stage) và `frontend/Dockerfile` (`apk upgrade --no-cache` rồi trả lại `USER 101` non-root).
  - **`smart-builder-backend:latest`:** Alpine OS `27` (`2` CRITICAL, `25` HIGH) → **`0`** (`0` HIGH, `0` CRITICAL); Node.js `93` (`4` CRITICAL, `89` HIGH) → **`6`** (`0` CRITICAL, `6` HIGH — chỉ còn advisories upstream bắc cầu `deepmerge-ts`/`effect` từ `@prisma/config` và `ws`).
  - **`smart-builder-frontend:latest`:** Alpine OS `78` (`3` CRITICAL, `75` HIGH) → **`0`** (`0` HIGH, `0` CRITICAL).
- **Browser Audit (`http://localhost:5173`, `0` lỗi console, `0` failed requests):**
  - **Gian hàng (`Catalog`):** `Hiện hết hàng` mặc định TẮT, lọc 3 tầng chuẩn (`54 = 45 + 3 + 6`), **`54/54` ảnh `.webp` tải sạch (`0` lỗi)**, nút `Lắp thử` chuyển sang Tự lắp đúng khe.
  - **Tự lắp (`Workbench`):** Hiện cảnh báo mềm VRM & Tản nhiệt tiếng Việt tự nhiên (`0` mã nội bộ `R1–R10`/`WARN_*`/`VERIFIED`/`PARTIAL`); lỗi xung đột socket khóa cả `Lưu cấu hình` và `Thêm vào giỏ`.
  - **Quản trị (`Admin`):** Radix `Select` cuộn mượt (`0px` layout shift/page overflow); `Tự điền thông số` cho RAM trả đủ `ramType: DDR5`, `ramSticks: 2`, `ramCapacityGb: 32`, `ramSpeedMhz: 6000`, `casLatency: 30`, `isEcc: false` (không dính `vramGb`); hộp thoại Sửa RAM hiện đủ 3 trường RAM + preview ảnh, CPU/GPU ẩn 3 trường RAM và hiện `Điểm hiệu năng` read-only; nút `Ẩn` mở `AlertDialog`; tab `Nhu cầu (Workloads)` tải đủ `7` workloads từ API.
  - **Bảng `Kho linh kiện 3 tầng` (`1440×900`):** Đã thu gọn nhãn tầng (`Lõi PC` / `Mở rộng` / `Ngoại vi`), padding `px-2`, `max-w-[235px]` và nút `px-2.5` → `table.width === container.width` (`1320.11px`), **`0px` cuộn ngang**; cả 2 nút `Sửa` và `Ẩn` hiển thị trọn vẹn trong viewport.

---

## 7. Đợt 5 — Mở rộng Catalog lên `225` SKU (`15 × 15`), `171` Ảnh Thật Dark Studio `.webp` & Hotfix Solver (`2026-12-31`)

### 7.1. Dữ liệu & Ảnh Sản Phẩm Chính Hãng (`54 → 225 SKU`)
- **Mở rộng cân bằng đều 15 danh mục (`backend/prisma/catalog-data.ts`):** Thêm `+171` SKU thật (**`15` sản phẩm × `15` danh mục** = `120` Lõi PC + `45` Mở rộng nội bộ + `60` Ngoại vi):
  - `CPU` (`8 + 7`), `MAINBOARD` (`6 + 9`), `RAM` (`5 + 10`, gồm `ramSpeedMhz`/`casLatency`/`isEcc` tường minh cho cả 5 RAM cũ + 1 bộ ECC), `GPU` (`6 + 9`), `PSU` (`5 + 10`), `CASE` (`6 + 9`), `COOLER` (`4 + 11`), `SSD` (`5 + 10`).
  - `HDD` (`1 + 14`), `CASE_FAN` (`1 + 14`), `EXPANSION_CARD` (`1 + 14`).
  - `MONITOR` (`3 + 12`), `KEYBOARD` (`1 + 14`), `MOUSE` (`1 + 14`), `AUDIO` (`1 + 14`).
- **Tất cả 15 CPU & 15 GPU** khớp chính xác bảng **`MEASURED`** trong `BenchmarkResolverService`.
- **Cập nhật `seed.ts` & `format.ts`:** `seed.ts` ưu tiên `ramSpeedMhz`/`casLatency`/`isEcc` tường minh từ `catalog-data.ts`; `format.ts` bổ sung nhãn Việt hóa cho `SOUND_CARD`, `USB_PCIE`, `NVME_ADAPTER`.
- **Bộ `225/225` ảnh thật Dark Studio `.webp` (`frontend/public/assets/parts/products/`):**
  - Dựng lại toàn bộ `171` ảnh mới (`800×600`, `quality=85`, tổng toàn bộ `225` ảnh chỉ **`4.63 MB`**, trung bình **`21.1 KB/ảnh`**), duyệt mắt 100% qua Contact Sheet (`batch_a_1..3`, `batch_b_1..2`, `batch_c_1..2`, `fixed_1..2`, `final_fix_1`).
  - **Ghi chú nguồn ảnh minh bạch:** `CPU-INT-13600K` & `CPU-AMD-7800X3D` dùng ảnh hộp bán lẻ chính hãng; `PSU-CRS-RM1000X` dùng ảnh mặt giắc modular; `CASE-DC-CH370-W` góc mặt sau; `HDD-TOS-P300-2TB` ảnh khung Toshiba P300 (nhãn ghi `3TB`); các mã `PSU-ASUS-TUF1000G`, `KB-RZR-HUNTSMAN`, `RAM-GIGA-16G-D4` (`WHITE`) và `MS-HX-HASTE2`, `MS-LAMZU-ATL` (`BLACK`) đã đồng bộ `colorTheme` trong `catalog-data.ts` khớp 100% ảnh thật.

### 7.2. Hotfix `OptimizationSolver` (Bàn giao chi tiết cho Member 3)
- Xem tài liệu giải thích & hướng dẫn xử lý merge conflict đầy đủ tại **[member3_solver_hotfix_note.md](./member3_solver_hotfix_note.md)**.
- Sửa tối giản duy nhất 1 tệp `backend/src/modules/optimization/domain/optimization-solver.ts` (khử `Math.min(...arr)` gây `RangeError` bằng `minBuildPrice()`, thêm Branch-and-Bound `effectiveCap` cho nhánh vượt ngân sách, nén ứng viên sau khi lọc tương thích) — **0 breaking changes**, không chạm `scoring-engine.ts` hay file test của Member 3.

### 7.3. Kết quả Kiểm thử Sau Mở Rộng (`225` SKU)
- **Backend:**
  - `npm run typecheck`: **PASS** (0 lỗi)
  - `npm run check:arch`: **PASS** (`47 files scanned, 0 violations`)
  - `npm test`: **PASS** — **9/9 files, 99/99 tests** trong **`5.13s`** (`suite2-scoring-solver.test.ts`: **19/19 PASS** trong `3.10s`, test 30 tổ hợp giảm từ `26.1s` timeout xuống **`1.51s`**; `suite-catalog.test.ts`: **9/9 PASS**, xác nhận `225` SKU = `15×15` & `225/225` file `.webp`; `suite8-consultative-pareto.test.ts`: **7/7 PASS**).
  - Coverage `compatibility-engine.ts`: **99.56% Stmts · 97.23% Branch · 100% Funcs · 99.56% Lines**.
- **Frontend:**
  - `npm run typecheck`: **PASS** (0 lỗi) · `npm test`: **4/4 files, 29/29 tests PASS** · `npm run build`: **PASS** (`4.13s`).
- **Docker Compose, Live API & Trivy (`225` SKU):**
  - `docker compose up --build -d`: **PASS** (`smart-pc-builder-db-init` exited `0`, nạp đủ `225` SKU; `smart-pc-builder-pg`, `smart-pc-builder-api` `:3001`, `smart-pc-builder-web` `:5173` đều **healthy**).
  - Live API: `GET /api/catalog/components` trả `total = 225` (đúng `15` sản phẩm cho cả `15` danh mục), `Workloads = 7`; `POST /api/recommendations/generate` (25M Gaming 2K) trả **HTTP 200 trong `186ms`** (`23.580.000 ₫`); (15M Gaming 2K + Màn hình) trả **HTTP 422 (`BUDGET_EXCEEDED`)** sạch lỗi 500.
  - Trivy (`aquasec/trivy:0.58.1 --severity CRITICAL`): **`0` CRITICAL** trên cả `smart-builder-backend:latest` lẫn `smart-builder-frontend:latest`.
- **Browser Audit (`http://localhost:5173`, `1440×900`, `0` console errors, `0` failed requests):**
  - **Gian hàng (`Catalog`):** Hiển thị **`Tất cả (225)`** (`Lõi PC: 120`, `Mở rộng nội bộ: 45`, `Màn hình & Ngoại vi: 60`), kiểm tra đủ 15 danh mục (`15` SKU/mục), ảnh `.webp` tải sạch (`0` ảnh vỡ, `0` lỗi 404).
  - **Tư vấn AI (`Configurator`):** Prompt 25 triệu Gaming 2K trả cấu hình `Ryzen 5 7600 + RX 7700 XT` (`23.580.000 ₫`, `Tương thích 100%`); prompt 15 triệu kèm Màn hình trả đủ **3 phương án Trade-off tiếng Việt** (`11.580.000 ₫`, `13.540.000 ₫`, `15.930.000 ₫`), `0` lỗi 500.
  - **Tự lắp (`Workbench`) & Quản trị (`Admin`):** Tải mượt 3 tab (`15/15` món/mục) và đủ `225` dòng trong `Kho linh kiện 3 tầng` với nút `Sửa`/`Ẩn` hiển thị trọn vẹn ở `1440×900` không cắt ngang.
