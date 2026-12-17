# ARCHITECTURE & WORKFLOW MAP — SPC Hardware Studio

> **Summary:** Hệ thống Web bán hàng & tư vấn tối ưu PC (**SPC Hardware Studio**): tách biệt **Trang chủ AI-first (`/`)**, **Gian hàng 3 tầng (`/catalog`)**, **Tự lắp thủ công `35/65` 3-Tab (`R1–R10`, `iGPU`, `So sánh 2 món`, Live Partial Benchmark)**, **Tư vấn `38/62` (Chat AI lai `Adaptive Grill-Me + Multi-Slot NLP` + Canvas Chỉ-đọc 3 tầng + Two-Phase Split)**, **Đã lưu (`SavedBuild 3 tầng`, ABAC Delete, Compare 2–3 bộ)**, **Hồ sơ tài khoản (`GET/PATCH /api/auth/me`)** và **Giỏ hàng / Thanh toán (`COD` & `VietQR 10:00`) / Theo dõi Đơn hàng 6 trạng thái**.  
> **Complexity Level:** Level 2 · **Risk Gateways:** AI / LLM Capability (`RequirementState`, Intent Router + Agent Orchestrator 4 bước, 7 Tools Allowlist, `confirmationToken` WRITE Gate), Financial & PII (Login Guard trước Checkout/Orders, Giỏ hàng 3 tầng, ACID Atomic Stock Reserve/Release, Tạo đơn `COD` & SePay VietQR Idempotency, ABAC Ownership, Confirm `AlertDialog`), Auth & Data Integrity (JWT RBAC, `GET/PATCH /api/auth/me`, Optimistic Locking)  
> **Interactive Preview:** Mở [preview.html](../design-system/smart-pc-builder/preview.html) hoặc [MASTER.md](../design-system/smart-pc-builder/MASTER.md) để xem thiết kế Cổng 2 đã duyệt (`spc-logo.svg`).

---

## 0. System Context (Bức Tranh Tổng Quan)
```mermaid
flowchart LR
  subgraph Users["👥 Người Dùng"]
    User["Khách hàng / Người Build PC"]
    Admin["Quản trị viên Kho & Đơn hàng"]
  end
  App(["SPC Hardware Studio (Home + Gian hàng + Tư vấn + Tự lắp)"])
  subgraph Ext["🌐 Hệ Thống & Thiết Bị Kết Nối"]
    LLM["Google Gemini / OpenAI API"]
    SePay["SePay VietQR API & Webhook (Ngân hàng)"]
  end
  User -- "Duyệt linh kiện, build & so sánh PC, chat AI, xuất giỏ & đặt đơn" --> App
  Admin -- "Quản trị 42+ linh kiện, import spec, tồn kho, benchmark & duyệt đơn" --> App
  App -- "Phân tích câu hỏi tự do & bóc tách spec lúc Admin nhập" --> LLM
  App -- "Đối soát chuyển khoản VietQR (Polling / Webhook)" --> SePay
```

## 1. System Architecture & Module Boundaries
```mermaid
flowchart LR
  Client["Client / Entrypoints"] --> Gateway["API / Auth & Validation Boundary"]
  Gateway --> auth_requirement["Tài Khoản, Profile & Yêu Cầu [Member 1] - JWT, Auth/Profile API, RequirementState & Hybrid Chat"]
  auth_requirement --> auth_requirement_db[("DB Người Dùng")]
  Gateway --> ai_assistant["Intent Router & AI Agent [Member 1] - Fast-Path + Adaptive Interview/NLP + Loop 4 bước"]
  ai_assistant --> ai_assistant_db[("Bộ Nhớ Hội Thoại & RequirementState")]
  Gateway --> commerce["Giỏ Hàng, Checkout & Đơn Hàng 6 Trạng Thái [Member 1] - 3 Tầng, SePay VietQR, OrderStatusHistory, ACID"]
  commerce --> commerce_db[("DB Giỏ, Đơn & Lịch Sử Trạng Thái")]
  Gateway --> catalog_compatibility["Gian Hàng 3 Tầng, Kho & R1-R10 [Member 2] - Lõi PC/Mở rộng/Ngoại vi, iGPU, R1-R10, Atomic Stock"]
  catalog_compatibility --> catalog_compatibility_db[("DB Linh Kiện & Kho")]
  Gateway --> optimization_scoring["Benchmark & Two-Phase Solver [Member 3] - Partial/Full Scoring, Two-Phase Split, Trade-offs"]
  Gateway --> build_history["Snapshot 3 Tầng, Đã Lưu & So Sánh [Member 3] - useIgpu, Delete ABAC, Revalidate, Compare"]
  build_history --> build_history_db[("DB Cấu Hình 3 Tầng")]
  ai_assistant -. "via contracts/" .-> auth_requirement
  ai_assistant -. "via contracts/" .-> catalog_compatibility
  ai_assistant -. "via contracts/" .-> optimization_scoring
  ai_assistant -. "via contracts/" .-> build_history
  commerce -. "via contracts/" .-> auth_requirement
  commerce -. "via contracts/" .-> catalog_compatibility
  commerce -. "via contracts/" .-> build_history
  optimization_scoring -. "via contracts/" .-> catalog_compatibility
  build_history -. "via contracts/" .-> catalog_compatibility
  build_history -. "via contracts/" .-> optimization_scoring
  build_history -. "via contracts/" .-> auth_requirement
```

| Module | Vai Trò Nghiệp Vụ | Contract (Điểm Giao Tiếp) | Nơi Lưu Dữ Liệu |
| :--- | :--- | :--- | :--- |
| **Tài Khoản, Profile & Yêu Cầu** (`auth_requirement`) | [Member 1] JWT Auth, Profile View/Edit + Đổi mật khẩu (`GET/PATCH /api/auth/me`), xử lý `RequirementState` & NLP input | `modules/auth/ & modules/requirement/` | postgresql (`users` + `phone/defaultAddress`, `conversation_contexts` + `requirementStateJson`) |
| **Intent Router & AI Agent (Lớp 2)** (`ai_assistant`) | [Member 1] Intent Router + Hybrid Chat (`Adaptive Grill-Me` 3 câu + Multi-Slot NLP) + Planning Loop <= 4 bước, 7 Tools Allowlist | `modules/aiAssistant/intentRouter.service.ts & toolRegistry.ts` | conversation.service (`activeBuildId`, `requirementStateJson`) |
| **Giỏ Hàng, Checkout & Đơn 6 Trạng Thái** (`commerce`) | [Member 1] Login Guard Checkout, Giỏ hàng 3 tầng, Revalidate `newPriceVnd`, Tạo đơn ACID, SePay VietQR 10:00, Theo dõi 6 trạng thái & hoàn kho | `modules/commerce/commerce.service.ts & sepay.adapter.ts` | postgresql (`carts`, `cart_items`, `orders`, `order_items`, `order_status_histories`, `idempotency_keys`, `payment_transactions`) |
| **Gian Hàng 3 Tầng, Kho & Tương Thích** (`catalog_compatibility`) | [Member 2] Catalog **3 tầng** (`hasIntegratedGpu`, `driveBays35`, `maxFans120mm`, `slotGroup`), Atomic Stock, **10 luật `R1–R10`** + `useIgpu` + cảnh báo mềm Ngoại vi | `modules/compatibility/compatibilityEngine.ts & modules/catalog/inventoryPort.ts` | postgresql (`components`, `workloads`, `benchmarks`, `stock_reservations`) |
| **Benchmark & Two-Phase Solver** (`optimization_scoring`) | [Member 3] Partial Live + Full Benchmark (tách giá Ngoại vi khỏi $S_{\text{Value}}$), **Two-Phase Budget Split** (PC + Monitor), nhánh `iGPU`, `pinnedSlots`, 3 Trade-offs khi `BUDGET_EXCEEDED` | `modules/optimization/optimizationSolver.ts & scoringEngine.ts` | — |
| **Snapshot 3 Tầng, Đã Lưu & So Sánh** (`build_history`) | [Member 3] Snapshot 3 tầng + `useIgpu` (`builds`), Optimistic Lock + `DELETE /saved/:id` ABAC (`saved_builds`), Revalidate & Compare 2–3 builds + So sánh 2 linh kiện | `modules/history/history.service.ts` | postgresql (`recommendation_sessions`, `builds`, `saved_builds`) |

### 1.1. Bề Mặt Giao Diện (UI Surfaces & Layout Shells)
> **Quy tắc Copywriting:** Toàn bộ giao diện khách hàng (`home`, `storefront`, `workbench`, `configurator`, `saved`, `cart`) dùng tiếng Việt tự nhiên, không hiển thị mã thuật toán/luật nội bộ (`R1–R10`, `Grill-Me`, `NLP`, `2-Phase`). Logo `spc-logo.svg` & icon User gọn (mở Modal xem/sửa Tài khoản) hiển thị đồng nhất trên Header.

| Surface | Layout Shell | Các Màn Hình / Routes Chính |
| :--- | :--- | :--- |
| **home & storefront** | `top-nav-commerce` | `/` **Trang chủ** (AI-first prompt, 0% shopping grid, tách biệt canvas `#0B0A08`/`#EFECE3` vs card `#1A1612`/`#FFFFFF`) · `/catalog` **Gian hàng 3 tầng** (+ Lắp thử) · `/workbench` **Tự lắp `35/65` 3-Tab** (`Lõi PC / Mở rộng / Ngoại vi`, `iGPU`, `So sánh 2 món` dưới search + `Wi-Fi tích hợp`, `⚠ + 👁`, Partial Live Benchmark) · `/saved` **Đã lưu 3 tầng** (+ Delete `AlertDialog` + Compare) · `/cart` **Giỏ hàng & Đơn hàng 6 trạng thái** (Login guard + 10m VietQR) |
| **assistant** | `split-workspace-copilot` | `/configurator` **Tư vấn `38/62`** (Chat AI lai Trái: 1 dòng ràng buộc + 4 chip; Canvas Chỉ-đọc Phải: bản nháp phỏng vấn $\to$ cấu hình 3 tầng + `Lưu · Sửa ở Tự lắp · Thêm vào giỏ` ngay dưới giá + Trade-off 3 phương án) |
| **admin** | `sidebar-dashboard` | `/admin` Quản lý Catalog **3 tầng** & chuyển tiếp **6 trạng thái Đơn hàng** (+ `AlertDialog` xóa/hủy) |

## 2. End-to-End Business & Technical Workflows
### 2.1. Tư vấn `38/62`: Chat AI lai (`Adaptive Grill-Me + NLP`) + Canvas Chỉ-đọc 3 Tầng
> Trang chủ (`/`) hoặc Chat Trái nhận prompt $\to$ cập nhật `RequirementState` (hỏi tối đa 3 câu + Bỏ qua hoặc bóc tách NLP) $\to$ Two-Phase Split + Solver giải cấu hình 3 tầng đạt `R1–R10` $\to$ Render lên Canvas Phải kèm hàng nút `Lưu · Sửa ở Tự lắp · Thêm vào giỏ` ngay dưới giá.
```mermaid
sequenceDiagram
  autonumber
  participant WebUI as Tư vấn 38/62 (Chat Trái + Canvas Phải)
  participant API as Express API & Zod
  participant Compat as CompatibilityEngine (R1-R10 + iGPU)
  participant Solver as Two-Phase Solver & Scoring
  participant HistoryDB as Snapshot 3 Tầng & Đã Lưu
  WebUI->>API: Gửi câu chat / trả lời phỏng vấn / Bỏ qua (RequirementState)
  alt Thiếu dữ liệu cốt lõi & chưa đủ 3 câu phỏng vấn
    API-->>WebUI: Trả câu hỏi 1 chạm tiếp theo + cập nhật Bản nháp trên Canvas
  else Đủ ràng buộc hoặc User chọn Bỏ qua & Build luôn
    API->>Compat: Lọc linh kiện còn hàng & kiểm tra R1–R10 (kèm iGPU)
    Compat->>Solver: Chạy Two-Phase Split (nếu kèm Màn hình) & giải VERIFIED
    alt Tìm thấy cấu hình tối ưu trong ngân sách
      Solver->>HistoryDB: Lưu snapshot 3 tầng bất biến vào builds
      API-->>WebUI: Trả cấu hình 3 tầng (Benchmark + Cảnh báo) & giữ Bản tạm trước đó
      WebUI->>HistoryDB: Bấm Lưu -> ghi SavedBuild 3 tầng; hoặc Sửa ở Tự lắp
    else Vượt ngân sách / Lỗi dữ liệu
      Solver-->>API: Trả BUDGET_EXCEEDED kèm Delta & 3 phương án Trade-off
      API-->>WebUI: Hiển thị 3 thẻ Trade-off 1 chạm trên Canvas
    end
  end
```

### 2.2. Hỏi đáp & Điều chỉnh qua Intent Router + Agent Orchestrator
> Intent Router định tuyến nút nhanh/mẫu đơn giản thẳng vào Layer 3 (`0` gọi Gemini); chỉ câu hỏi tự do phức tạp mới chạy Agent Planning Loop <= 4 bước, 10s, chống lặp, và không lặp lại bảng Benchmark/nút thao tác đã có bên Canvas Phải.
```mermaid
sequenceDiagram
  autonumber
  participant ChatUI as Chat Panel (38% Trái)
  participant Router as Intent Router (Fast-Path)
  participant Agent as Agent Orchestrator (Lớp 2)
  participant LLM as Gemini SDK
  participant Core as Tool Executor & Lớp 3
  ChatUI->>Router: Gửi câu hỏi / interviewAnswer + RequirementState
  alt Action nhanh từ UI hoặc trả lời chip (0 gọi Gemini)
    Router->>Core: Gọi thẳng tool READ/PROPOSE (< 20ms)
    Core-->>ChatUI: Trả Actionable JSON dựng từ số liệu thật
  else Câu hỏi ngôn ngữ tự nhiên đa ràng buộc
    Router->>Agent: Chuyển ngữ cảnh sang Agent Orchestrator
    loop Tối đa 4 bước / Timeout 10s / Chống lặp tool
      Agent->>LLM: Bóc tách Multi-Slot & chọn tool từ 7-tool allowlist
      Agent->>Core: Validate Zod, kiểm tra READ/PROPOSE & chạy Lớp 3
      Core-->>Agent: Trả dữ liệu thật (snapshot 3 tầng, R1-R10, draft)
    end
    Agent->>LLM: Tổng hợp câu trả lời gọn (ưu/nhược, lý do chọn)
    Agent-->>ChatUI: Trả Actionable JSON (kèm confirmationToken nếu PROPOSE)
  end
  alt Người dùng bấm Lưu hoặc Xóa cấu hình đã lưu (WRITE)
    ChatUI->>Core: Gọi POST /builds/:id/save hoặc DELETE /builds/saved/:savedId (JWT + Confirm)
    Core-->>ChatUI: Tạo/Xóa SavedBuild 3 tầng (ABAC + version)
  else Người dùng chỉ xem tư vấn / bỏ qua đề xuất
    ChatUI-->>ChatUI: Giữ nguyên snapshot gốc trong DB, không ghi đè
  end
```

### 2.3. Chốt cấu hình -> Giỏ hàng, Checkout (Login Guard) & Theo dõi 6 Trạng Thái
> Xuất cấu hình 3 tầng đã đạt chuẩn `R1–R10` hoặc mua lẻ -> Revalidate giá (`newPriceVnd`) & tồn kho -> Bắt buộc đăng nhập JWT + điền sẵn Profile -> Đặt đơn (`COD` / `VietQR 10:00`) -> Theo dõi 6 trạng thái & Hoàn kho Atomic khi hủy.
```mermaid
sequenceDiagram
  autonumber
  participant ShopUI as Gian hàng / Tự lắp / Tư vấn / Giỏ
  participant Commerce as Commerce & SePay Adapter
  participant History as Build Revalidate (T3)
  participant Inventory as Catalog & Atomic Stock
  participant SePay as SePay VietQR API
  alt Khách xuất cấu hình 3 tầng vào giỏ (chặn nếu lỗi R1-R10 trên Workbench)
    ShopUI->>Commerce: Gửi yêu cầu export buildId sang giỏ hàng
    Commerce->>History: Revalidate giá (newPriceVnd) & tồn kho 3 tầng
    History-->>Commerce: Trả trạng thái khớp giá hoặc cảnh báo đổi giá/hết hàng
  else Khách mua lẻ từ Gian hàng 3 tầng
    ShopUI->>Commerce: Thêm componentId + quantity vào giỏ
  end
  ShopUI->>Commerce: Kiểm tra JWT (yêu cầu Đăng nhập nếu Guest) -> lấy phone/defaultAddress từ Profile
  ShopUI->>Commerce: Chọn COD hoặc VietQR 10:00 (AlertDialog nếu hủy VietQR)
  Commerce->>Inventory: Giữ / trừ tồn kho Atomic (WHERE stock >= qty) trong Transaction
  alt COD hoặc SePay đã xác nhận PAID
    SePay->>Commerce: Webhook / Polling báo PAID khớp phiên VietQR 10:00 (Idempotent)
    Commerce-->>ShopUI: Ghi OrderStatusHistory (PENDING_CONFIRMATION -> CONFIRMED -> ASSEMBLING -> SHIPPING -> DELIVERED)
  else User hủy đơn trước SHIPPING hoặc hết 10:00 / Hết hàng
    Inventory-->>Commerce: Hoàn tồn kho Atomic & ghi OrderStatusHistory (CANCELLED)
    Commerce-->>ShopUI: Cập nhật trạng thái hoặc giữ nguyên Giỏ hàng nếu hủy giữ chỗ
  end
```

## 3. Core Entity State Machine (PCBuild, Order & AgentOrchestrator (Vòng Đời Kết Hợp))

### Luồng Nâng cấp PC (FR-010)

`UpgradePage → POST /api/upgrades/search → UpgradeService`. Thành phần lắp ghép tại `backend/src/app.ts` cấp các cổng đọc Danh mục và các phép tính Tương thích, Chấm điểm. Màn hình lấy cấu hình qua `GET /api/builds/saved` đã xác thực rồi chỉnh bản nháp trong phiên. Module nâng cấp chạy đọc và tính toán, không sở hữu bảng dữ liệu. Sau khi kiểm tra lại phương án, giao diện dùng Build History (`/builds/custom`, `/builds/:id/save`) để tạo bản mới hoặc Commerce (`POST /api/cart/upgrade`) để thêm riêng các món thay vào giỏ. [Hợp đồng HTTP](PC_UPGRADE_CONTRACT.md).
```mermaid
stateDiagram-v2
  state "[Build] Đề xuất tạm (Draft)" as Build_Draft
  state "[Build] Đạt chuẩn R1-R10 (VERIFIED)" as Build_Verified
  state "[Build] Thiếu dữ liệu (PARTIAL)" as Build_Partial
  state "[Build] Xung đột cứng (Loại)" as Build_Incompatible
  state "[Build] Snapshot 3 tầng bất biến" as Build_Snapshot
  state "[Build] Đã lưu (saved_builds)" as Build_Saved
  state "[Build] Bản tối ưu con (Child)" as Build_Reoptimized
  state "[Order] Đã xuất vào Giỏ hàng" as Order_CartExported
  state "[Order] 1. Chờ xác nhận (PENDING_CONFIRMATION)" as Order_Pending
  state "[Order] 2. Đã xác nhận (CONFIRMED)" as Order_Confirmed
  state "[Order] 3. Đang lắp ráp (ASSEMBLING)" as Order_Assembling
  state "[Order] 4. Đang giao hàng (SHIPPING)" as Order_Shipping
  state "[Order] 5. Đã giao hàng (DELIVERED)" as Order_Delivered
  state "[Order] 6. Đã hủy (CANCELLED - Hoàn kho)" as Order_Cancelled
  state "[Agent] Sẵn sàng (Idle)" as Agent_Idle
  state "[Agent] Lập kế hoạch (Planning)" as Agent_Planning
  state "[Agent] Chạy Tool (READ/PROPOSE)" as Agent_ExecutingTool
  state "[Agent] Tổng hợp JSON (Synthesizing)" as Agent_Synthesizing
  state "[Agent] Hoàn tất trả UI" as Agent_Completed
  state "[Agent] Ngắt vòng lặp (Guardrail)" as Agent_LoopAborted
  state "[Agent] Quá hạn 10s (Timeout)" as Agent_TimedOut
  [*] --> Build_Draft
  Build_Draft --> Build_Verified : Đủ dữ liệu & đạt R1–R10 (kèm iGPU)
  Build_Draft --> Build_Partial : Thiếu dữ liệu một số luật
  Build_Draft --> Build_Incompatible : Vi phạm ít nhất 1 luật R1–R10
  Build_Verified --> Build_Snapshot : Lưu cấu hình bất biến 3 tầng
  Build_Snapshot --> Build_Saved : User xác nhận lưu (WRITE)
  Build_Saved --> Build_Saved : Sửa ghi chú/tên cấu hình (Optimistic Lock)
  Build_Snapshot --> Build_Reoptimized : Re-optimize / thay linh kiện
  Build_Snapshot --> Order_CartExported : Chốt cấu hình xuất ra giỏ
  Order_CartExported --> Order_Pending : Khách (đã login JWT) đặt đơn COD / SePay VietQR
  Order_Pending --> Order_Confirmed : SePay PAID hoặc Admin duyệt đơn COD
  Order_Confirmed --> Order_Assembling : Admin chuyển sang Đang lắp ráp & Test
  Order_Assembling --> Order_Shipping : Admin bàn giao vận chuyển (carrier/trackingCode/eta)
  Order_Shipping --> Order_Delivered : Khách bấm Đã nhận hoặc Admin hoàn tất
  Order_Pending --> Order_Cancelled : Khách hủy (AlertDialog) hoặc Admin hủy
  Order_Confirmed --> Order_Cancelled : Khách hủy (AlertDialog) hoặc Admin hủy
  Order_Assembling --> Order_Cancelled : Khách hủy (AlertDialog) hoặc Admin hủy
  Build_Snapshot --> Agent_Idle : Mở Chat trên build đang xem
  Agent_Idle --> Agent_Planning : Nhận yêu cầu chat từ User
  Agent_Planning --> Agent_ExecutingTool : Chọn tool trong 7-tool allowlist
  Agent_ExecutingTool --> Agent_Planning : Cần thêm bước thu thập dữ liệu
  Agent_ExecutingTool --> Build_Draft : Tool PROPOSE sinh bản nháp
  Agent_ExecutingTool --> Agent_Synthesizing : Đã đủ dữ liệu trả lời
  Agent_Planning --> Agent_LoopAborted : Vượt 4 bước hoặc lặp tool y hệt
  Agent_ExecutingTool --> Agent_TimedOut : Tổng thời gian > 10 giây
  Agent_LoopAborted --> Agent_Synthesizing : Tổng hợp từ dữ liệu đã có
  Agent_Synthesizing --> Agent_Completed : Đóng gói xong Actionable JSON
```

| Từ Trạng Thái | Sang Trạng Thái | Ý Nghĩa | Điều Kiện Kỹ Thuật / Quy Tắc |
| :--- | :--- | :--- | :--- |
| **[Build] Đề xuất tạm (Draft)** | **[Build] Đạt chuẩn R1-R10 (VERIFIED)** | Đủ dữ liệu & đạt `R1–R10` | `isCompatible == true && verificationStatus == VERIFIED` |
| **[Build] Đề xuất tạm (Draft)** | **[Build] Thiếu dữ liệu (PARTIAL)** | Thiếu dữ liệu một số luật | `isCompatible == true && verificationStatus == PARTIAL` (Không vào Solver) |
| **[Build] Đề xuất tạm (Draft)** | **[Build] Xung đột cứng (Loại)** | Vi phạm ít nhất 1 luật `R1–R10` | `isCompatible == false` (Chặn Lưu/Giỏ trên Workbench) |
| **[Build] Đạt chuẩn R1-R10 (VERIFIED)** | **[Build] Snapshot 3 tầng bất biến** | Lưu cấu hình bất biến | Append-only vào bảng `builds` (`useIgpu`, add-ons, peripherals, `ruleVersion`) |
| **[Build] Snapshot 3 tầng bất biến** | **[Build] Đã lưu (saved_builds)** | User xác nhận lưu (`WRITE`) | JWT Auth + `confirmationToken` -> `saved_builds` (`version = 1`) |
| **[Build] Đã lưu (saved_builds)** | **[Build] Đã lưu (saved_builds)** | Sửa ghi chú/tên cấu hình | Optimistic Locking: `WHERE version = currentVersion` (`version++`) |
| **[Build] Snapshot 3 tầng bất biến** | **[Build] Bản tối ưu con (Child)** | Re-optimize / thay linh kiện | Sinh bản ghi `builds` mới liên kết `parent_build_id` |
| **[Build] Snapshot 3 tầng bất biến** | **[Order] Đã xuất vào Giỏ hàng** | Chốt cấu hình xuất ra giỏ | Revalidate giá (`newPriceVnd`) & tồn kho 3 tầng -> tạo `cart_items` |
| **[Order] Đã xuất vào Giỏ hàng** | **[Order] 1. Chờ xác nhận** | Khách đặt đơn (Login Guard + ACID) | Bắt buộc JWT + DB Transaction: Atomic stock update + `Idempotency-Key` |
| **[Order] 1. Chờ xác nhận** | **[Order] 2. Đã xác nhận** | SePay `PAID` hoặc Admin duyệt COD | Webhook/Polling Idempotent hoặc Admin `PATCH /status` (+ `OrderStatusHistory`) |
| **[Order] 2. Đã xác nhận** | **[Order] 3. Đang lắp ráp** | Chuyển khâu lắp ráp & Burn-in | Admin `PATCH /admin/orders/:id/status` -> ghi `OrderStatusHistory` |
| **[Order] 3. Đang lắp ráp** | **[Order] 4. Đang giao hàng** | Bàn giao đơn vị vận chuyển | Bắt buộc kèm `carrier`, `trackingCode`, `eta`; chặn quyền hủy của Khách từ bước này |
| **[Order] 4. Đang giao hàng** | **[Order] 5. Đã giao hàng** | Khách nhận máy thành công | `POST /api/orders/:id/confirm-delivery` hoặc Admin hoàn tất |
| **[Order] 1 / 2 / 3 (Trước SHIPPING)** | **[Order] 6. Đã hủy (Hoàn kho)** | Khách hủy (`AlertDialog`) hoặc Admin hủy | Compensating Action: hoàn trả `stock_quantity` Atomic + ghi `OrderStatusHistory` |
| **[Build] Snapshot bất biến (builds)** | **[Agent] Sẵn sàng (Idle)** | Mở Chat trên build đang xem | Gắn activeBuildId vào conversation.service |
| **[Agent] Sẵn sàng (Idle)** | **[Agent] Lập kế hoạch (Planning)** | Nhận yêu cầu chat từ User | Khởi tạo stepCount = 0, timer <= 10000ms |
| **[Agent] Lập kế hoạch (Planning)** | **[Agent] Chạy Tool (READ/PROPOSE)** | Chọn tool trong 7-tool allowlist | Validate Zod + kiểm tra quyền READ/PROPOSE |
| **[Agent] Chạy Tool (READ/PROPOSE)** | **[Agent] Lập kế hoạch (Planning)** | Cần thêm bước thu thập dữ liệu | stepCount < 4 && không trùng tham số lần trước |
| **[Agent] Chạy Tool (READ/PROPOSE)** | **[Build] Đề xuất tạm (Draft)** | Tool PROPOSE sinh bản nháp | findCompatibleReplacements / reoptimizeBuild (chưa ghi DB) |
| **[Agent] Chạy Tool (READ/PROPOSE)** | **[Agent] Tổng hợp JSON (Synthesizing)** | Đã đủ dữ liệu trả lời | Dừng vòng lặp, chuyển sang Response Builder |
| **[Agent] Lập kế hoạch (Planning)** | **[Agent] Ngắt vòng lặp (Guardrail)** | Vượt 4 bước hoặc lặp tool y hệt | stepCount >= 4 \|\| duplicateCall(2) -> ép tổng hợp |
| **[Agent] Chạy Tool (READ/PROPOSE)** | **[Agent] Quá hạn 10s (Timeout)** | Tổng thời gian > 10 giây | elapsedMs > 10000 -> trả ASSISTANT_TIMEOUT (504) |
| **[Agent] Ngắt vòng lặp (Guardrail)** | **[Agent] Tổng hợp JSON (Synthesizing)** | Tổng hợp từ dữ liệu đã có | Safe fallback từ các tool results sẵn có |
| **[Agent] Tổng hợp JSON (Synthesizing)** | **[Agent] Hoàn tất trả UI** | Đóng gói xong Actionable JSON | Kèm confirmationToken nếu có đề xuất cần WRITE |

## 4. Active Rules vs Disabled Packs (Anti-Context-Rot)
| Pack / Profile | Trạng Thái | Ghi Chú / Lý Do |
| :--- | :---: | :--- |
| `00-CORE_PRINCIPLES.md` | ✅ **BẬT** | Hiến chương lõi bắt buộc cho 100% dự án |
| `domains/backend-architecture.md` | ✅ **BẬT** | Domain Pack đang áp dụng |
| `domains/security-and-auth.md` | ✅ **BẬT** | Domain Pack đang áp dụng |
| `domains/ai-and-resilience.md` | ✅ **BẬT** | Domain Pack đang áp dụng |
| `domains/frontend-architecture.md` | ✅ **BẬT** | Domain Pack đang áp dụng |
| `domains/testing-and-quality.md` | ✅ **BẬT** | Domain Pack đang áp dụng |
| `domains/devops-deployment.md` | ✅ **BẬT** | Domain Pack đang áp dụng |
| `profiles/backend-node-ts.md` | ✅ **BẬT** | Tech Stack Profile đang áp dụng |
| `profiles/frontend-react-ts.md` | ✅ **BẬT** | Tech Stack Profile đang áp dụng |
| `profiles/devops-docker-k8s.md` | ✅ **BẬT** | Tech Stack Profile đang áp dụng |
| `domains/rule-engine.md` | ⬜ TẮT | 10 luật tương thích `R1–R10`, nhánh `iGPU` và công thức chấm điểm được cài đặt tất định trong Pure Class (`CompatibilityEngine`, `ScoringEngine`), không dùng tập luật động cho BA chỉnh không cần deploy. |
| `domains/distributed-microservices.md` | ⬜ TẮT | Strict Gate: Dự án ở Level 2 (team 3 người), bắt buộc dùng Modular Monolith 4 tầng. |
| `domains/event-sourcing-cqrs.md` | ⬜ TẮT | Dùng bảng snapshot append-only (builds + parent_build_id) và Optimistic Locking (saved_builds) trên PostgreSQL, không cần Event Store / Full CQRS. |
| `domains/data-streaming-architecture.md` | ⬜ TẮT | Chưa có nhu cầu Lakehouse, CDC hay Streaming Analytics quy mô lớn. |
| `domains/local-first-mobile.md` | ⬜ TẮT | Chỉ chạy Web SPA trực tuyến, chưa có Mobile app hoặc chế độ mất mạng. |
| `domains/serverless-edge.md` | ⬜ TẮT | Backend Express.js chạy server dài hạn kết nối PostgreSQL, không dùng FaaS/Edge Isolates. |

## 5. Dev-to-Prod CI/CD Quality Gates & Evolution Triggers
```mermaid
flowchart LR
  Dev["Local Dev"]
  G1["1. Suite 1: Compatibility R1-R10, iGPU & VerificationStatus (Coverage >= 90%)"]
  Dev --> G1
  G2["2. Suite 2: Partial/Full Scoring, Two-Phase Solver & Trade-off Errors"]
  G1 --> G2
  G3["3. Suite 3: Hybrid Chat (Adaptive Interview + NLP) & Agent Loop (4-Step / 10s)"]
  G2 --> G3
  G4["4. Suite 4: Auth/Profile API, ABAC Delete & confirmationToken WRITE Guard"]
  G3 --> G4
  G5["5. Suite 5: Commerce ACID Stock, 6-Status Order Tracking & Revalidate-on-Export"]
  G4 --> G5
  G6["6. Frontend Lint, A11y & Type-Check (tsc --noEmit)"]
  G5 --> G6
  G7["7. Docker Multi-Stage Non-Root Build, docker compose config & Trivy Image Scan"]
  G6 --> G7
  Prod["Production & Observability"]
  G7 --> Prod
```

### 📈 Evolution Triggers (Khi nào cần nâng cấp kiến trúc?)
* Mở rộng thêm cổng thẻ quốc tế / ví điện tử ngoài SePay -> Gắn Adapter qua PaymentGatewayPort + HMAC Webhook
* Catalog mở rộng lên nhiều quy tắc động do Admin tự cấu hình không cần deploy -> Kích hoạt rule-engine.md
* CCU > 500 hoặc team mở rộng > 10 người -> Nâng lên Level 3 (Advanced Modular Monolith)
* Cần chạy đa máy chủ (multi-node), auto-scaling hoặc SLA 99.99% -> Mở rộng từ Docker Compose lên cụm Kubernetes (theo devops-docker-k8s.md)
