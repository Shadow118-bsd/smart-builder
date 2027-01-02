# Member 3 Tracking — Scoring, Optimization, Build History & SPC Design System

- **Phụ trách:** Thành viên 3 (Phúc)
- **Phạm vi theo `docs/BUSINESS_MODULES.md`:** `scoring`, `optimization`, `build`, `history` (`recommendation_sessions`, `builds`, `saved_builds`), UI Cấu hình đã lưu / So sánh cấu hình, và hệ thống thiết kế giao diện **SPC Hardware Studio**
- **Nhánh làm việc:** `Develop` (gộp Member 1 + Member 2 + Member 3, catalog chuẩn 225 SKU — 15×15)
- **Cập nhật lần cuối:** 2027-01-02

---

## 1. Tổng quan tiến độ theo Sub-module

| Sub-module | Phạm vi chính | Trạng thái | Ghi chú thực tế trên `merge/3-modules` |
| --- | --- | --- | --- |
| **Scoring & 3-Tier Benchmarks** | `scoring-engine.ts`, `benchmark-profiles.ts`, `benchmark-resolver.service.ts` | Hoàn thành | Baseline `i5-12400F + RTX 3060 = 50`; DB lưu `benchmarkProfileJson` + RAM `ramSpeedMhz/casLatency/isEcc`; map 3 tầng (`MEASURED` canonical model family → `ESTIMATED` `k-NN` đồng kiến trúc → Admin override) |
| **Optimization Solver (Skyline Pareto & Kneedle)** | `optimization-solver.ts`, Dynamic Skyline Pareto (bounded `isSoftPreferred`), Realistic Lower Bound, Pareto Kneedle (`BEST_VALUE`), Counterfactual `surplusAdvice`, `pinnedPeripheralIds` guard | Hoàn thành | Mặc định trả `topK = 1`; hết OOM với `colorTheme: 'BLACK'`, hết tụt giá & giữ đơn điệu (0 vi phạm / 639 tổ hợp); `surplusAdvice` counterfactual cộng dồn qua `pinnedSlots` (0 Gemini); bảo vệ màn hình ghim qua `pinnedPeripheralIds` và hỗ trợ `preferOled` + `addonSpecs.keyword` (`capture`/`sound`/`LAN`/`USB`) |
| **Zero-Tech Consultative Advisory & Hybrid NLP** | `advisory-audit.service.ts`, `requirement-state.ts`, `llm.adapter.ts`, `intent-router.service.ts` | Hoàn thành | 7 nhóm công năng đại diện + 100+ từ khóa ngành/phần mềm VN + khớp động Admin workloads; ranh giới từ Unicode & chuẩn hóa tiếng Việt không dấu (chặn `'êm'`/`'loa'`/`'ae'`/`'card đồ họa'`/`'màn 4K/FHD'` & số lượng phần cứng); hỗ trợ `25tr5`/`30 cu`, `preferOled`, `restoreBuildId` sync, `clearPinnedSlots: true` trên `suggestedActions`; nâng cấp `parseIntentFallback` (`currentState` + `experienceFilters`) |
| **Shared Thermal/VRM Single Source** | `backend/src/shared/utils/thermal-tier.ts` | Hoàn thành | Gom chung `ENTRY_CHIPSET_RE`, `isEntryChipsetMainboard`, `isAdequateCoolerForHighTdp` (tôn trọng `AIO` / `DUAL_TOWER` / tên dòng tháp đôi), `estimateCoolerTdpWatts`; đồng bộ `DUAL_TOWER` ở `workbench-compat.ts` |
| **Workbench Hard+Soft Guardrails** | `workbench-compat.ts`, `WorkbenchPage.tsx` | Hoàn thành | Đồng bộ `R1–R10` cục bộ (fallback khi API lỗi), stepper số lượng `RAM/SSD` (`1..2`) nối xuyên suốt `/compatibility/check`, `/assistant/explain-build`, `/builds/custom` & Giỏ hàng; badge Đỏ/Vàng ngay trên cột chọn trước khi lắp; Dialog tư vấn 3 lựa chọn cho `Gợi ý tối ưu` |
| **Chặng 3 — Lean Level 3 Hardening** | `audit.service.ts` (`audit_logs`), `vietqr-expiry.worker.ts`, `check-boundaries.mjs`, `llm.adapter.ts` | Hoàn thành | Audit log 6 trường bất biến, worker tự hủy VietQR quá 10 phút + hoàn kho Atomic, boundary check 0 vi phạm, Grounded `POST /api/assistant/explain-build` (cache 15 phút, PII masking, prompt-injection guard, circuit breaker) |
| **Build History & Snapshots** | `snapshot-builder.ts`, `history.service.ts`, `builds.routes.ts` | Hoàn thành | Snapshot 3 tầng + `useIgpu` + `quantities` bất biến, Optimistic Locking (`409`), ABAC `DELETE`, chống IDOR, HMAC `confirmationToken`, Revalidate giá/kho, Compare 2–3 build, Reoptimize, Apply-proposal |
| **Saved Builds, Compare & UI Studio** | `SavedBuildsPage.tsx`, `ComparePage.tsx`, `RadarScoreChart.tsx`, `ConfiguratorPage.tsx`, `HomePage.tsx`, `MASTER.md`, `/_preview` | Hoàn thành | Hộp thoại **So sánh cấu hình hiện tại & bản tạm trước đó** (6 KPI + bảng diff); **Khôi phục bản này** hoán đổi 2 chiều + sync Backend (`restoreBuildId`); `HomePage` tinh gọn (bỏ hardcode số SKU, tỉ lệ khung ổn định); scope `solveError`/`salesAdvisory`/`surplusAdvice`/`advisoryNotes` vào `canvasTab === 'active'` |
| **Seed chính thức (225 SKU)** | `backend/prisma/catalog-data.ts` | Hoàn thành | 225 SKU (15×15 danh mục, gồm màn QD-OLED, Capture/Sound/LAN/USB card) + 7 nhóm công năng đại diện + ảnh `.webp` |

---

## 2. Đối chiếu chi tiết với `docs/BUSINESS_MODULES.md`

| Mã nghiệp vụ | Yêu cầu trong `BUSINESS_MODULES.md` | Hiện trạng triển khai | File / Endpoint thực thi |
| --- | --- | --- | --- |
| **FR-002** | Tư vấn cấu hình tối ưu (`topK = 1` mặc định trên `38/62`, hỗ trợ `topK` mở rộng, 3 tầng, `useIgpu`, `pinnedSlots`, 5 chính sách, Zero-Tech Advisory) | Đã hoàn thành | `OptimizationSolver.solve()`, `POST /api/recommendations/generate`, `POST /api/assistant/chat` |
| **FR-003** | Lưu cấu hình, sửa tên/ghi chú, xóa cấu hình, kiểm tra lại giá/kho (`Revalidate`), so sánh 2–3 cấu hình | Đã hoàn thành | `HistoryService`, `builds.routes.ts`, `SavedBuildsPage.tsx`, `ComparePage.tsx`, `RadarScoreChart.tsx` |
| **FR-007** (M3) | Partial Live Benchmark cho Workbench + Guardrails 2 tầng + stepper `RAM/SSD` (`1..2`) + lưu/xuất snapshot 3 tầng | Đã hoàn thành | `ScoringEngine.evaluatePartial()`, `workbench-compat.ts`, `POST /api/compatibility/check`, `POST /api/builds/custom` |
| **BR-003** | Chấm điểm `[0, 100]`, baseline `i5-12400F + RTX 3060 = 50`, đọc `benchmarkProfile` DB, hỗ trợ iGPU, loại trừ Tầng 3 khỏi `S_Value`, 5 policies, `WorkloadMetrics` xác định | Đã hoàn thành | `backend/src/modules/scoring/domain/{scoring-engine.ts,benchmark-profiles.ts}` |
| **BR-004** | Candidate Skipping khi 1 SKU thiếu benchmark; chỉ báo `500 DATA_INCOMPLETE_ERROR` khi cả danh mục rỗng; gắn cờ `hasEstimatedBenchmark` | Đã hoàn thành | `OptimizationSolver.findFeasibleBuilds()`, `ScoringEngine` |
| **BR-005** | Dynamic Skyline Pareto, Context-Aware Tier 2, Two-Phase Budget Split, Surplus Policy 2 lớp (`applySurplusUpgradeWaterfall` + `surplusAdvice`), `BUDGET_EXCEEDED` (`422`) kèm 3 `tradeoffOptions` | Đã hoàn thành | `OptimizationSolver` (`optimization-solver.ts`) |
| **BR-006** | Append-only immutable 3-tier snapshots (`useIgpu`, `quantities`, `parentBuildId`), Optimistic Locking `version` (`409`), ABAC `DELETE`, chống IDOR, HMAC `confirmationToken` | Đã hoàn thành | `backend/src/modules/buildHistory/` |
| **BR-007** | Chat lai `Adaptive Grill-Me + NLP`, Zero-Tech Consultative (`AdvisoryAuditService` 3 lớp + `generateSalesAdvisory`), tự xóa `mentionedPartIds` sau lượt giải, Grounded `explain-build`, guardrails Agent (4 bước, loop detect, 10s timeout, PII/injection/circuit breaker) | Đã hoàn thành | `backend/src/modules/aiAssistant/` |
| **BR-010** | Xác nhận `AlertDialog` khi xóa cấu hình đã lưu; không lộ jargon/mã luật nội bộ ra UI khách hàng | Đã hoàn thành | `SavedBuildsPage.tsx`, `llm.adapter.ts`, kiểm chứng qua test UI & BE |
| **WF-001 / WF-004** | Luồng Tư vấn `38/62` và Tự lắp `35/65` 3 Tab nối thông suốt đến Snapshot, Revalidate & Giỏ hàng | Đã hoàn thành | `ConfiguratorPage.tsx`, `WorkbenchPage.tsx`, `builds.routes.ts`, `commerce.service.ts` |

---

## 3. Chi tiết các hạng mục kỹ thuật chính

### 3.1. Module `scoring` & 3-Tier Benchmarks
- **`ScoringEngine.score(input)` / `evaluatePartial(input)`:** Chuẩn hóa `sPerf`, `sValue` (loại trừ giá Tầng 3 `peripheralsTotalPriceVnd`), `sFit`, `sBalance`, `sOverall`, `sQuiet`, `sUpgrade`, `psuLoadPercent`, `hasEstimatedBenchmark` và `WorkloadMetrics` xác định (`fps1080p`, `fps2k`, `render4kScore`, `estimatedWatts`, `noiseDb`, `bottleneckPct`, `bottleneckSide`).
- **`BenchmarkResolverService` & `benchmark-profiles.ts`:** 3 tầng (`MEASURED` theo họ model → `ESTIMATED` `k-NN` đồng kiến trúc giữ đúng `hasCuda`/`hasHardwareAv1` → Admin override), đọc ưu tiên `part.benchmarkProfile` từ DB.

### 3.2. Module `optimization` (Dynamic Skyline Pareto & Surplus Policy)
- **`pruneCategory()`:** Dynamic Feature-Group Skyline Pareto gom động theo thuộc tính thật (`socket|ramType|VRM|WiFi`, `ramType|capacity|sticks|ECC`, `VRAM|CUDA|AV1`...) kết hợp `selectCompactPool` phân tầng để kho 1.000 SKU giải `< 150ms` mà không làm rơi RAM 48GB/64GB, ECC hay Main Wi-Fi.
- **Branch-and-Bound + TOPSIS + Engineering Guards:** Cắt tỉa sớm `R1–R10`, cổng chất lượng kỹ thuật loại cảnh báo VRM/Tản/PSU 1.25× và `sBalance >= 78`, hỗ trợ đủ 5 policies (`BEST_BALANCED`, `BEST_PERFORMANCE`, `BEST_VALUE`, `MIN_NOISE`, `MAX_UPGRADEABILITY`) và `topK = 1` mặc định (mở rộng `topK` theo tham số).
- **Context-Aware Tier 2 (`resolveContextualAddons`):** Giải `HDD`, `CASE_FAN`, `EXPANSION_CARD`, `addonSpecs` sau khi chọn Mainboard & Case; tự bỏ card Wi-Fi rời khi `mainboard.hasIntegratedWifi === true` và ghi `advisoryNotes`.
- **Two-Phase Budget Split & Surplus Policy 2 lớp:** Chọn màn hình theo workload & `experienceFilters` trước khi giải lõi PC; sau giải áp dụng `applySurplusUpgradeWaterfall` (kèm trần giảm hiệu quả biên, VD `office_igpu` chặn `RAM <= 16GB`, `SSD <= 1TB`) + `buildSurplusAdvice` (khuyên tiết kiệm trung thực + nút nâng cấp tùy chọn).
- **Phân loại lỗi 3 bước:** `500 DATA_INCOMPLETE_ERROR` → `422 NO_CATALOG_SOLUTION` → `422 BUDGET_EXCEEDED` kèm tối đa 3 `tradeoffOptions` (`SWITCH_IGPU` bị chặn với workload `minVramGb >= 12`, `DETACH_PERIPHERALS`, `INCREASE_BUDGET`).

- **Cập nhật 2027-01-02 (`optimization-solver.ts`, `scoring-engine.ts`):**
  - Chặn crash V8 Heap OOM khi `softPreferences.colorTheme` khớp nhiều SKU bằng cách giới hạn pool `isSoftPreferred`.
  - Áp dụng **Realistic Lower Bound (`minEstTotal` + `cleanEstTotal`)**, `valueExtra` phân tầng GPU, `utilScore` đơn điệu và **Pareto Frontier + Kneedle Knee Point** cho `BEST_VALUE` (xử lý dứt điểm tụt giá & mất đơn điệu trên 639 tổ hợp).
  - Nâng cấp `buildSurplusAdvice` sang **Counterfactual Marginal-Utility** (0 Gemini) cho cả 8 khe lõi + cặp `GPU+PSU` + ngoại vi đúng nhu cầu + mở rộng, áp dụng kiểu **cộng dồn (`pinnedSlots`)** giữ nguyên dàn PC gốc.
  - Bảo vệ màn hình đã ghim qua **`pinnedPeripheralIds`** trong `applySurplusUpgradeWaterfall` (không tự tráo màn người dùng đã chọn ở Tự lắp thủ công).
  - Hỗ trợ `preferOled` trong `matchesMonitorExperience` / `rankMonitorsForWorkload` (không phạt vượt khung giá màn mặc định; trả `advisoryNotes` trung thực khi ngân sách thấp).

### 3.3. Module `aiAssistant` (Zero-Tech Consultative Advisory & Chặng 3 Hardening)
- **Cập nhật 2027-01-02 (`requirement-state.ts`, `llm.adapter.ts`, `intent-router.service.ts`, `ai-assistant.routes.ts`):**
  - 7 nhóm công năng đại diện + từ điển `DOMAIN_TAXONOMY` 100+ ngành/phần mềm VN + `findMatchedCustomWorkload` khớp động workload do Admin tạo.
  - Chặn toàn bộ bẫy chuỗi con tiếng Việt bằng ranh giới từ Unicode (`'êm'` trong `'thêm'`, `'loa'` trong `'loại'`, `'ae'`, `'card đồ họa'`, `'màn 4K/FHD'`); bắt buộc đơn vị tiền cho ngân sách (`25tr5`/`30 cu`, chặn nhầm `3 quạt`/`2TB HDD`/`32GB RAM`); bổ sung `stripVietnameseAccents` cho cụm đa từ không dấu.
  - Gắn `addonSpecs.keyword` (`capture`, `sound`, `network`, `usb`, `m.2`, `wifi`) cho `EXPANSION_CARD`; thêm `clearPinnedSlots: true` trong `buildSuggestedActions`; thêm `restoreBuildId` đồng bộ `requirementState` khi khôi phục bản tạm; siết **`R5`** (`Math.max(2, gpu.pcie8PinCount)` dây PCIe 8-pin cho GPU 12VHPWR) và đưa `compat.warnings` quan trọng vào `compatibilityNotes` của `explain-build`; mở rộng `parseIntentFallback` với `currentState` và `experienceFilters`.
- **`extractMultiSlotRequirements()` & `resolveMentionedParts()`:** Trích xuất trải nghiệm đời thường (*"màn chuẩn màu"*, *"chuột mượt nhẹ"*, *"phòng ngủ chạy êm"*, *"HDD 2TB"*, *"3 quạt"*); khớp linh kiện khách nhắc cả bằng bảng model phổ biến lẫn **dynamic alphanumeric model tokens** (nhận diện tự động linh kiện mới Admin thêm như `9800X3D`, `B850M`, `RTX 5070 Ti`, không match nhầm thông số chung `32GB DDR5 6000MHz` / `750W`).
- **Vòng đời `mentionedPartIds` đơn lượt:** Giữ qua các bước phỏng vấn (`interviewAnswer`) nếu chưa đủ ràng buộc, sau khi hoàn tất lượt giải hoặc khi nhận `requirementOverride` hoặc tin nhắn text mới không nhắc linh kiện thì **tự xóa `mentionedPartIds: undefined`** để không tái phát `salesAdvisory` cũ.
- **`AdvisoryAuditService` (`AuditFactSheetDto`):** Kiểm toán 3 lớp thuần logic (Hard `R1–R10` + `HARD_RAM_PLATFORM_UNAVAILABLE` / Soft VRM-Cooler-Wi-Fi-Monitor / Workload & Budget), dùng chung `thermal-tier.ts` (không báo oan `DUAL_TOWER`).
- **`GeminiLlmAdapter`:** `generateSalesAdvisory()` (Grounded Gemini + `FACT_RENDERER` fallback), `explainBuild()` (cache 15 phút trên `POST /api/assistant/explain-build`, hỗ trợ `quantities` + `aggregate()`), PII masking, prompt-injection guard, timeout 6s và circuit breaker (3 lỗi / 30s).

### 3.4. Module `buildHistory`, Hardening & Frontend Studio
- **`HistoryService` & `builds.routes.ts`:** 9 endpoints `/api/builds/*` hỗ trợ `quantities` (`RAM/SSD` `1..2`) trong `POST /api/builds/custom` → `buildSlotSnapshots` → `hydrateBuildSlots` → `revalidateBuild` → Giỏ hàng (`commerce.service.ts`), Optimistic Locking `version`, ABAC `DELETE`, HMAC `confirmationToken`.
- **Chặng 3 Hardening:** `AuditService` (`audit_logs` 6 trường bất biến), `vietqr-expiry.worker.ts` (hủy đơn VietQR `UNPAID` quá 10 phút + hoàn kho Atomic), `backend/scripts/check-boundaries.mjs` (`npm run check:arch`).
- **Frontend UI Studio:** `MASTER.md`, preview React `.tsx` tại `/_preview` (không dùng `preview.html` nữa), `tokens.css` (Dark/Light), `SavedBuildsPage.tsx`, `ComparePage.tsx`, `RadarScoreChart.tsx`, `WorkbenchPage.tsx` (`workbench-compat.ts` đồng bộ `R1–R10` & `DUAL_TOWER`), `ConfiguratorPage.tsx` (scope `solveError`, `salesAdvisory`, `surplusAdvice`, `advisoryNotes` vào `canvasTab === 'active'`).

---

## 4. Danh sách file chính của Member 3 & các phần liên quan đã đồng bộ

| Khu vực | Đường dẫn | Vai trò |
| --- | --- | --- |
| Shared Utils | `backend/src/shared/utils/thermal-tier.ts` | Single Source of Truth cho `ENTRY_CHIPSET_RE`, `isEntryChipsetMainboard`, `isAdequateCoolerForHighTdp`, `estimateCoolerTdpWatts` |
| Shared Utils | `backend/src/shared/infrastructure/audit.service.ts` | Immutable 6-field `AuditLog` (`audit_logs`) |
| Arch Gate | `backend/scripts/check-boundaries.mjs` | Kiểm tra ranh giới module (`npm run check:arch`) |
| Scoring | `backend/src/modules/scoring/domain/{scoring-engine.ts,benchmark-profiles.ts}` | `ScoringEngine`, `resolveHardwareProfile` (DB-first) |
| Catalog Bench | `backend/src/modules/catalog/domain/benchmark-resolver.service.ts` | 3-Tier `BenchmarkResolverService` |
| Optimization | `backend/src/modules/optimization/domain/optimization-solver.ts` | Dynamic Skyline Pareto, Context-Aware Tier 2, Two-Phase Split, Surplus Policy 2 lớp |
| Advisory & AI | `backend/src/modules/aiAssistant/{domain/advisory-audit.service.ts,domain/requirement-state.ts,application/intent-router.service.ts,infrastructure/llm.adapter.ts,presentation/ai-assistant.routes.ts}` | Zero-Tech Consultative loop, dynamic mention resolution, Grounded `explain-build` |
| Build History | `backend/src/modules/buildHistory/{domain/snapshot-builder.ts,application/history.service.ts,presentation/builds.routes.ts}` | 3-tier immutable snapshots (`quantities`), Optimistic Locking, ABAC, Compare, Revalidate |
| Commerce Worker | `backend/src/modules/commerce/application/vietqr-expiry.worker.ts` | Tự hủy đơn VietQR quá 10 phút & hoàn kho Atomic |
| Schema | `backend/prisma/schema.prisma` | `audit_logs`, `ramSpeedMhz`, `casLatency`, `isEcc`, `benchmarkProfileJson` |
| Frontend | `frontend/src/features/workbench/{WorkbenchPage.tsx,workbench-compat.ts}` | Guardrails 2 tầng, `RAM/SSD` stepper `1..2`, `DUAL_TOWER` sync, Dialog 3 lựa chọn |
| Frontend | `frontend/src/features/configurator/ConfiguratorPage.tsx` | Thẻ `salesAdvisory`, `surplusAdvice`, `advisoryNotes` scoped vào `canvasTab === 'active'` |
| Frontend | `frontend/src/features/builds/SavedBuildsPage.tsx`, `ComparePage.tsx`, `RadarScoreChart.tsx` | Lưu/xem/xóa/revalidate/so sánh 2–3 build |
| Tests (BE) | `backend/tests/suite1–suite8*.test.ts` (9 files) | Gồm `suite8-level3-hardening.test.ts` và `suite8-consultative-pareto.test.ts` (kèm regression tests Bug 1/2/4) |
| Tests (FE) | `frontend/src/testing/{app-ui,member1-flows,member3-flows,workbench-autosuggest}.test.tsx` (4 files) | Gồm regression test Bug 3 chuyển tab `Bản tạm trước đó` |

---

## 5. Kết quả kiểm thử xác minh (2027-01-02)

- **Backend (`backend/`):**
  - `npm run check:arch`: **PASSED (47 files scanned, 0 violations)**
  - `npm run typecheck`: **0 lỗi**
  - `npx vitest run --maxWorkers=1`: **9/9 test files, 108/108 tests PASS** (gồm regression tests `R5` 12VHPWR, `pinnedPeripheralIds` màn hình, OLED/fallback, P0/P1/P2 NLP, `clearPinnedSlots`)
  - `npm run build`: **PASS** (`dist/main.js`)
- **Frontend (`frontend/`):**
  - `npx tsc --noEmit`: **0 lỗi**
  - `npx vitest run --maxWorkers=1`: **4/4 test files, 34/34 tests PASS**
  - `npm run build`: **PASS**
- **Live Test Matrix Audits trên Docker (`http://localhost:3001`, 225 SKU):**
  - Solver 639-Combo Matrix Audit: **0 OOM · 0 HTTP 500 · 0 incompat · 0 overBudget · 0 monotonicityDrops · 0 priceCliffs · 0 noiseInversions**
  - NLP Build Matrix Audit (`audit-nlp-matrix.mjs`): **102/102 PASS (100%)** (`p50=81.7ms`, `p95=165.6ms`, `max=390.9ms`, 0 HTTP 500)
  - Interleaved Configurator Matrix (`audit-full-configurator-matrix.mjs`): **34/34 PASS (100%)** (`p50=69.8ms`, `p95=209.4ms`, `max=281.2ms`, 0 HTTP 500)
  - Workbench Manual Build Matrix (`audit-workbench-matrix.mjs`): **47/47 PASS (100%)** (`p50=8ms`, `p95=122.5ms`, `max=170.3ms`, 0 HTTP 500)
  - Live API E2E + 175-Combo Stress Test (`live-e2e-225.mjs`): **27 PASS, 0 WARN, 0 FAIL** (`p50=54.2ms`, `p95=148.7ms`, `max=368.6ms`)

---

## 6. Lưu ý vận hành hiện tại

- **Docker Stack sống (`Develop`):** `smart-pc-builder-pg` (`:5433`), `smart-pc-builder-api` (`:3001`), và `smart-pc-builder-web` (`:5173`) đã rebuild & chạy healthy với **225 SKU (15×15)** và **7 nhóm công năng đại diện**.
- **Lưu ý Git & Gemini:** Toàn bộ thay đổi mới đang để local trên `Develop` (chưa commit/push theo yêu cầu); `GEMINI_API_KEY` để trống nên hệ thống chạy ổn định bằng `FACT_RENDERER` / `RULE_ENGINE` fallback, khi gắn key sẽ tự kích hoạt Lớp 2 `parseIntentFallback` và diễn giải Gemini grounded.
