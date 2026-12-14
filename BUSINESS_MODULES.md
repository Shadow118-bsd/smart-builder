# SPC Hardware Studio (Smart PC Builder V2) — Business & Module Specification

## 1. Project Overview & Objectives

**Tên dự án:** **SPC Hardware Studio** *(Smart PC Builder V2)*  
**Mục tiêu:**  
Xây dựng hệ thống Web bán hàng & tư vấn tối ưu cấu hình máy tính cá nhân theo kiến trúc **4-Layer Clean Headless Architecture with Goal-Oriented Agent Orchestration**:
* **Nghiệp vụ độc lập trước, AI điều phối sau:** Toàn bộ logic tương thích (`R1–R10`), chấm điểm (Full & Partial), tối ưu hóa (Two-Phase Budget Split) và snapshot 3 tầng nằm ở tầng Business Capability Layer độc lập, có thể chạy headless và kiểm thử 100% không cần AI.
* **Agentic Orchestrator & Chat AI lai (`Adaptive Grill-Me + Multi-Slot NLP`):** Khởi tạo `RequirementState` cho phép vừa hỏi từng bước thích ứng (tối đa 3 câu + Bỏ qua) vừa bóc tách đa ràng buộc ngôn ngữ tự nhiên, kết nối Planning Loop ≤ 4 bước.
* **Phân quyền 3 Cấp độ:** READ (Tự động) $\to$ PROPOSE (Đề xuất) $\to$ WRITE (Bắt buộc người dùng xác nhận qua `confirmationToken` và/hoặc `AlertDialog`).
* **Ngân sách thực tế:** VND, Hard constraint; hỗ trợ **Two-Phase Budget Split** (tự động cân đối riêng ngân sách Lõi PC và Màn hình/Ngoại vi khi khách yêu cầu trọn bộ).
* **Workloads & Nhánh iGPU:** Gaming 1080p, Gaming 2K AAA, Video Editing 4K, Web Dev Docker và nhánh **Văn phòng / Đồ họa tích hợp (`iGPU`)** miễn trừ GPU rời khi CPU có `hasIntegratedGpu`.
* **10 Luật Tương thích `R1–R10` & 3 Tầng Linh kiện:** Lõi PC (`R1–R7`), Mở rộng nội bộ (`R8`: khay 3.5" HDD, `R9`: slot Quạt 120mm, `R10`: khe PCIe mở rộng), Ngoại vi (`MONITOR`, `KEYBOARD`, `MOUSE`, `AUDIO` — cảnh báo mềm, tách khỏi giá PC).
* **Quy tắc Copywriting Khách hàng:** Mã nội bộ (`R1–R10`, `Grill-Me`, `NLP`, `2-Phase`, `Solver`, `ACID`) chỉ tồn tại trong tài liệu kỹ thuật/Backend/Admin; giao diện người mua diễn đạt bằng tiếng Việt tự nhiên.
* **Bảo toàn Snapshot Bất biến & Đơn hàng 6 Trạng thái:** Lưu snapshot 3 tầng + `useIgpu`, Optimistic Locking, liên kết `parentBuildId`, xóa có ABAC + `AlertDialog`, và quy trình đơn hàng 6 trạng thái kèm hoàn tồn kho Atomic.

---

## 2. Core Business Pipeline

```text
User Request + Conversation Context
        ↓
[LỚP 2: AGENT ORCHESTRATOR]
   ├── Lập kế hoạch (Plan) & Chọn công cụ phù hợp từ Tool Registry
   ├── Vòng lặp State Machine có kiểm soát (Tối đa 4 bước, loop detection)
   └── Đóng gói Actionable JSON Response
        ↓
[LỚP 3: BUSINESS CAPABILITIES] (Headless Core độc lập)
   ├── Candidate Pre-Filtering (Hard Constraints & Workload Min Specs)
   ├── CompatibilityEngine (Đánh giá tất định R1–R10 In-Process)
   ├── ScoringEngine (Chuẩn hóa sub-score về [0, 100])
   ├── OptimizationSolver (Mô hình Constraints & Objectives tổng quát)
   └── BuildHistoryService (Lưu Snapshot bất biến vào PostgreSQL)
        ↓
[LỚP 1: PRESENTATION & USER CONFIRMATION] (Render UI & xác nhận thao tác ghi)
```

---

## 3. Team Division — 3 Vertical Domains

```text
                                  SPC HARDWARE STUDIO
                                         │
          ┌──────────────────────────────┼──────────────────────────────┐
          │                              │                              │
          ▼                              ▼                              ▼
   ┌──────────────┐               ┌──────────────┐               ┌──────────────┐
   │   MEMBER 1   │               │   MEMBER 2   │               │   MEMBER 3   │
   │ User, Auth & │               │ PC Knowledge │               │ Optimization │
   │ Agent Module │               │ & Compat.    │               │ & Build Core │
   └──────┬───────┘               └──────┬───────┘               └──────┬───────┘
          │                              │                              │
          ▼                              ▼                              ▼
    Presentation, Auth/Profile,         3-Tier Hardware Spec          Headless Two-Phase Solver,
    Commerce & Hybrid Agent            & 10 Rules (R1–R10)           Partial Scoring & History
```

### 3.1 Member 1 — Requirement Intelligence, User, Commerce & Agent Domain
* **Phạm vi trách nhiệm:**
  * Xác thực JWT, **Profile API (`GET/PATCH /api/auth/me`, đổi mật khẩu, `phone`/`defaultAddress` đồng bộ Checkout)**, bắt buộc đăng nhập trước Checkout / Orders / Profile.
  * Tách tuyến trải nghiệm **Trang chủ (`/`) AI-first prompt** *(0% lưới mua sắm)* và **Gian hàng (`/catalog`) 3 tầng**.
  * Sở hữu Layer 2 (`aiAssistant/`): Hybrid **Adaptive Interview (`Grill-Me`, max 3 câu + Bỏ qua) + Multi-Slot NLP** lưu trong `ConversationContext.requirementStateJson`, Planning Loop ≤ 4 bước, 7 Backend Tools & Actionable JSON.
  * Sở hữu `commerce`: Giỏ hàng 3 tầng, VietQR SePay 10 phút, **Theo dõi Đơn hàng 6 trạng thái** (`PENDING_CONFIRMATION → CONFIRMED → ASSEMBLING → SHIPPING → DELIVERED`, `CANCELLED` + `OrderStatusHistory` + hoàn tồn kho Atomic), và **Confirm `AlertDialog`** cho mọi thao tác xóa/hủy.

### 3.2 Member 2 — PC Knowledge, 3-Tier Catalog & Compatibility Domain
* **Phạm vi trách nhiệm:**
  * Quản lý Catalog **3 Tầng Linh kiện** (Tầng 1 Lõi PC 8 khe có `hasIntegratedGpu`/`igpuBenchmarkScore`/`driveBays35`/`maxFans120mm`, Tầng 2 Mở rộng nội bộ `HDD`/`CASE_FAN`/`EXPANSION_CARD`, Tầng 3 Ngoại vi `MONITOR`/`KEYBOARD`/`MOUSE`/`AUDIO`) và Workload chuẩn hóa.
  * Quản lý dữ liệu Benchmark (`benchmarkSource`, `benchmarkVersion`, `isEstimated`, iGPU benchmark).
  * Xây dựng `CompatibilityEngine` thực thi **10 luật `R1–R10`** (miễn trừ GPU rời khi bật `useIgpu`, cảnh báo mềm Ngoại vi) với `verificationStatus` (`VERIFIED` vs `PARTIAL`) và chi tiết xung đột khe.
  * Cung cấp API `POST /api/compatibility/check` và giao diện **Admin Studio** quản lý Catalog 3 tầng & duyệt đơn hàng 6 trạng thái.

### 3.3 Member 3 — Recommendation, Optimization & 3-Tier History Domain
* **Phạm vi trách nhiệm:**
  * Viết `ScoringEngine` chuẩn hóa sub-score về $[0, 100]$, hỗ trợ **Partial Live Benchmark** (khi đang lắp dở trên Workbench), **tách giá Ngoại vi khỏi $S_{\text{Value}}$** của thùng PC, tính điểm iGPU khi `useIgpu == true`, và trả **Workload Benchmark** (`FPS 1080p`, `FPS 2K`, `Render 4K`, `Noise dB`, `Bottleneck %`).
  * Viết `OptimizationSolver` hỗ trợ 5 mục tiêu (`Balanced`, `Performance`, `Value`, `Min Noise`, `Max Upgradeability`), **`pinnedSlots`**, nhánh **iGPU**, và **Two-Phase Budget Split** (tự động cân đối ngân sách PC + Màn hình/Ngoại vi).
  * Xử lý lỗi Solver 3 bước: `DATA_INCOMPLETE_ERROR`, `NO_CATALOG_SOLUTION` và `BUDGET_EXCEEDED` (kèm **3 phương án Trade-off**).
  * Xây dựng `SnapshotBuilder` lưu cấu hình **3 tầng + `useIgpu`** bất biến vào `builds` / `saved_builds` (Optimistic Locking + `DELETE /api/builds/saved/:savedId` ABAC) và cung cấp `findCompatibleReplacements`, `reoptimizeBuild`, `compareBuilds` (kèm so sánh 2 linh kiện trên Workbench).

---

## 4. Danh mục 7 Backend Tools & Hợp đồng Nghiệp vụ Tổng quát

| # | Tên Tool | Nhóm | Phân quyền | Input Schema (Zod) | Output Schema (Tóm tắt) |
| :-: | :--- | :---: | :---: | :--- | :--- |
| **T1** | `getBuildSnapshot` | Truy vấn | **READ** | `{ buildId: string }` | Full 8 components snapshot, prices, ruleVersion |
| **T2** | `getBuildEvaluation` | Truy vấn | **READ** | `{ buildId: string }` | `scoreBreakdown`, `checkedRules`, `warnings` |
| **T3** | `revalidateBuild` | Kiểm tra | **READ** | `{ buildId: string }` | `{ isStillCompatible, status, priceChanges, issues, warnings }` |
| **T4** | `checkComponentReplacement`| Kiểm tra | **READ** | `{ buildId: string, slot: string, componentId: string }` | `{ valid: boolean, newTotalPrice: number, issues: string[] }` |
| **T5** | `findCompatibleReplacements`| Tối ưu | **PROPOSE** | `{ buildId: string, targetSlot: string, constraints?: object }` | `{ currentPart, candidates: [{ component, priceDelta, compatibility, newScores }] }` |
| **T6** | `reoptimizeBuild` | Tối ưu | **PROPOSE** | `{ buildId: string, pinnedSlots?: object, updatedBudget?: number, objectivePolicy?: string }` | `{ parentBuildId, draftBuild: object, comparisonWithParent: object }` |
| **T7** | `compareBuilds` | So sánh | **READ** | `{ buildIdA: string, buildIdB: string }` | `{ priceDelta, scoreDelta, differentSlots: [] }` |

---

## 5. Danh mục Endpoints & Hợp đồng API Chuẩn hóa

| Method & Route | Phân quyền | Request DTO | Success Response | Error Codes |
| :--- | :---: | :--- | :--- | :--- |
| `GET / PATCH /api/auth/me` | User Auth | `{ name?, phone?, defaultAddress?, currentPassword?, newPassword? }` | `200 OK`: Hồ sơ người dùng (đồng bộ Checkout) | `400`, `401`, `403 INVALID_PASSWORD` |
| `POST /api/recommendations/generate` | Public/User | `{ budget: number, workloadId: string, includePeripherals?: string[], softPreferences?: object, pinnedSlots?: object }` | `200 OK`: `{ sessionId, builds: [...] }` (Two-Phase nếu kèm Màn hình) | `400`: `VALIDATION_ERROR`<br>`422`: `NO_CATALOG_SOLUTION`<br>`422`: `BUDGET_EXCEEDED` (+ 3 Trade-offs)<br>`500`: `DATA_INCOMPLETE_ERROR` |
| `POST /api/assistant/chat` | Public/User | `{ conversationId?: string, activeBuildId?: string, message: string, interviewAnswer?: object, skipInterview?: boolean }` | `200 OK`: Actionable JSON (`requirementState`, `interviewQuestion?`, `build?`, `tradeoffOptions?`) | `400`: `VALIDATION_ERROR`<br>`404`: `BUILD_NOT_FOUND`<br>`504`: `ASSISTANT_TIMEOUT` |
| `GET /api/builds/:id` | Public/User | `id` (Param) | `200 OK`: Build snapshot 3 tầng + `useIgpu` | `404`: `BUILD_NOT_FOUND` |
| `POST /api/builds/:id/save` | User Auth | `{ customName: string, notes?: string, confirmationToken?: string }` | `201 Created`: `SavedBuild` (3 tầng) | `401`: `UNAUTHORIZED`<br>`403`: `INVALID_CONFIRMATION`<br>`404`: `BUILD_NOT_FOUND` |
| `DELETE /api/builds/saved/:savedId` | User Auth | `savedId` (Param, ABAC owner check) | `200 OK`: `{ deleted: true }` | `401`, `403 FORBIDDEN`, `404` |
| `POST /api/builds/:id/revalidate`| Public/User | `id` (Param) | `200 OK`: Kết quả kiểm tra tương thích & chênh lệch giá (`newPriceVnd`) | `404`: `BUILD_NOT_FOUND` |
| `POST /api/builds/:id/reoptimize`| Public/User | `id` (Param) | `200 OK`: Phiên tư vấn mới với builds cập nhật | `404`: `BUILD_NOT_FOUND` |
| `POST /api/compatibility/check` | Public/Dev | `{ componentIds: { cpuId?, ..., addons?, peripherals? }, useIgpu?: boolean }` | `200 OK`: Kết quả `R1–R10`, `partialScore?`, xung đột khe | `400`: `INVALID_COMPONENT_IDS` |
| `GET / POST /api/orders` | User Auth | POST: `{ shippingAddress, phone, paymentMethod, note? }` + `Idempotency-Key` | `200/201`: Đơn hàng + timeline 6 trạng thái (`OrderStatusHistory`) | `400`, `401`, `409`, `422 OUT_OF_STOCK` |
| `PATCH /api/admin/orders/:id/status` | Admin | `{ status, carrier?, trackingCode?, eta?, note? }` | `200 OK`: Cập nhật chuyển tiếp trạng thái hợp lệ | `400`, `403`, `409 INVALID_TRANSITION` |
| `POST /api/orders/:id/confirm-delivery` | User Auth | `id` (Param, khi `SHIPPING`) | `200 OK`: Chuyển sang `DELIVERED` | `403`, `409 INVALID_TRANSITION` |
| `POST /api/orders/:id/cancel` | User/Admin | `{ reason? }` (chỉ khi `PENDING_CONFIRMATION`/`CONFIRMED`/`ASSEMBLING`) | `200 OK`: Chuyển `CANCELLED` + hoàn tồn kho Atomic | `403`, `409 ORDER_CANNOT_CANCEL` |

---

## 6. Chính sách Snapshot Bất biến & Quản lý Đồng thời

1. **Bất biến (Immutable Append-Only):** Dữ liệu trong bảng `builds` không bao giờ bị ghi đè. Mọi thao tác Re-optimize hoặc thay thế linh kiện chính thức đều tạo bản ghi `builds` mới với `parent_build_id`.
2. **Optimistic Locking:** Bảng `saved_builds` có trường `version: Int @default(1)` để ngăn ngừa xung đột ghi đè đồng thời khi người dùng chỉnh sửa cấu hình từ nhiều thiết bị.
3. **Phân định 3 Thao tác Nghiệp vụ:**
   * **View Historical Build (`GET /api/builds/:id`):** Đọc snapshot gốc tại thời điểm tạo.
   * **Revalidate Build (`POST /api/builds/:id/revalidate`):** Kiểm tra cấu hình cũ trên catalog và 7 luật hiện tại (không sửa snapshot cũ).
   * **Re-optimize Build (`POST /api/builds/:id/reoptimize`):** Chạy lại Solver sinh phiên bản Build mới.
