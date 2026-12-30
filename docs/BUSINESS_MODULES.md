# BUSINESS MODULES SPECIFICATION — SPC Hardware Studio

> **Nguồn hợp nhất:** Chuẩn hóa từ [BUSINESS_MODULES.md](../BUSINESS_MODULES.md), [SYSTEM_RULES.md](../SYSTEM_RULES.md), [TECHNOLOGY_PROFILE.md](../TECHNOLOGY_PROFILE.md), [MASTER.md](../design-system/smart-pc-builder/MASTER.md) và mở rộng 3 tầng linh kiện, Chat AI lai, So sánh, Hồ sơ cá nhân & Theo dõi Đơn hàng 6 trạng thái.

---

## 1. Project Overview (Tổng Quan & Phạm Vi)

* **Tên dự án:** **SPC Hardware Studio** *(Smart PC Builder V2)*
* **Mục tiêu kinh doanh:** Xây dựng hệ thống Web bán hàng & tư vấn tối ưu cấu hình PC tách biệt giữa **Trang chủ AI-first (`/`)**, **Gian hàng linh kiện 3 tầng (`/catalog`)**, **Tự lắp thủ công `35/65` 3 Tab (`R1–R10`, `iGPU`, `So sánh 2 món`, Live Partial Benchmark)**, **Tư vấn cấu hình `38/62` (Chat AI lai + Canvas Chỉ-đọc 3 tầng)**, **Cấu hình Đã lưu & So sánh (`Saved + Compare`)**, **Hồ sơ tài khoản (`Profile View/Edit`)**, và **Giỏ hàng → Đặt đơn → Theo dõi 6 Trạng thái (`COD` / `VietQR giữ chỗ 10:00`)**.
* **Phạm vi In-Scope:**
  * **Trang chủ (`/`) & Gian hàng (`/catalog`):** Trang chủ tập trung khung prompt AI dẫn sang Tư vấn *(0% lưới mua sắm, không có thanh trust strip dưới cùng)*; Gian hàng trưng bày linh kiện **3 Tầng** (`Lõi PC` · `Mở rộng nội bộ` · `Ngoại vi`), lọc theo tầng/loại/hãng/tầm giá/còn hàng, mua lẻ hoặc bấm **"Lắp thử"** đưa thẳng sang Tự lắp.
  * **Tự lắp thủ công (`Workbench` `35/65` 3-Tab Studio):** Cột trái chia 3 tab `Lõi PC` *(bật/tắt `iGPU` trên khe VGA đạt `8/8` hợp lệ)* · `Mở rộng` (`HDD`, `Quạt case`, `Card mở rộng`) · `Ngoại vi` (`Màn hình`, `Bàn phím`, `Chuột`, `Tai nghe/Loa`); Cột phải gồm bộ chọn linh kiện tích hợp **So sánh 2 món** ngay dưới thanh tìm kiếm *(Mainboard tách riêng dòng `Wi-Fi tích hợp`)*, biểu tượng **`⚠ + 👁`** xem chi tiết xung đột khe, **Live Partial Benchmark**, tách giá **Thùng PC** vs **Ngoại vi**, và chặn Lưu/Xuất giỏ nếu còn lỗi tương thích.
  * **Tư vấn cấu hình (`Configurator` `38/62`):** Cột Trái là Chat AI lai (**Adaptive Interview tối đa 3 câu + Bỏ qua** kết hợp **Multi-Slot NLP**, khung ràng buộc 1 dòng gọn + 4 chip nhanh); Cột Phải là **Canvas Chỉ-đọc** *(bản nháp khi phỏng vấn $\to$ cấu hình tối ưu 3 tầng + hàng nút `Lưu · Sửa ở Tự lắp · Thêm vào giỏ` ngay dưới giá, Two-Phase Budget Split PC + Màn hình, Thẻ Trade-off 3 phương án khi vượt ngân sách)*.
  * **Cấu hình Đã lưu & Hồ sơ (`Saved + Profile`):** Lưu/xem/nạp lại cấu hình **3 tầng + `useIgpu`**, kiểm tra giá hôm nay, **Xóa cấu hình đã lưu** có confirm `AlertDialog`, so sánh 2–3 bộ; icon User gọn trên Header mở modal xem/sửa **Thông tin tài khoản & đổi mật khẩu** đồng bộ mặc định Checkout.
  * **Giỏ hàng & Theo dõi Đơn hàng 6 Trạng thái:** Xuất cấu hình đã vượt kiểm tra tương thích ra Giỏ hàng (Revalidate giá & tồn kho), đặt đơn với `COD` / `VietQR 10:00`, theo dõi **6 trạng thái** (`Chờ xác nhận → Đã xác nhận → Đang lắp ráp → Đang giao → Đã giao` / `Đã hủy`) kèm lịch sử thời gian & mã vận đơn, xác nhận `AlertDialog` khi hủy đơn / xóa mục.
  * **Quy tắc Copywriting Khách hàng:** Tuyệt đối **không** hiển thị mã thuật toán/quy tắc nội bộ (`R1–R7`, `R1–R10`, `R8–R10`, `Grill-Me`, `NLP`, `2-Phase`, `Solver`, `ACID`, `BUDGET_EXCEEDED`) trên giao diện người mua.
* **Phạm vi Out-of-Scope (Pha 1) & Ghi chú Mở rộng:**
  * **Cổng thanh toán thẻ/ví ngoài VietQR (VNPay / MoMo / Stripe):** *Chưa bật ở pha 1* (pha 1 hỗ trợ **COD** + **Chuyển khoản VietQR qua SePay Free tier** bằng Polling trên localhost hoặc Webhook qua tunnel, kèm nút giả lập dev); giữ sẵn `PaymentGatewayPort`.
  * **Giới hạn mô hình hóa phần cứng MVP:** Chưa kiểm tra phiên bản BIOS chi tiết hay độ ổn định ép xung XMP/EXPO thủ công.

---

## 2. Actors & Permissions (Tác Nhân & Quyền Hạn)

| Actor / Role | Mô tả | Quyền chính (RBAC) | Ràng buộc Sở hữu / Ngữ cảnh (ABAC / IDOR) |
| :--- | :--- | :--- | :--- |
| **Guest (Public)** | Khách truy cập chưa đăng nhập | Xem Trang chủ (`/`), duyệt Gian hàng (`/catalog`) 3 tầng, dùng Tự lắp thủ công, chat Tư vấn AI lai, xem frame so sánh, thêm sản phẩm vào giỏ tạm (session/local) | Không được lưu/xóa cấu hình (`401`), không xem/sửa Profile (`401`), **bắt buộc đăng nhập JWT trước khi vào Checkout / Đặt đơn / Theo dõi Đơn hàng**. |
| **User (Authenticated)** | Khách hàng đã đăng nhập JWT | Toàn quyền Guest + Xem/sửa **Thông tin tài khoản & đổi mật khẩu**, Lưu/Xóa cấu hình 3 tầng (`saved_builds`), Xuất bộ/mua lẻ vào Giỏ hàng, Đặt đơn (`COD`/VietQR), **Theo dõi 6 trạng thái**, Xác nhận đã nhận hàng hoặc Hủy đơn trước khi giao | Chỉ xem/sửa/xóa `saved_builds`, `carts`, `orders`, `user` thuộc sở hữu của mình (`ownerId === currentUser.id`). Mọi thao tác `WRITE` từ AI hoặc xóa/hủy bắt buộc xác nhận tường minh (`confirmationToken` / `AlertDialog`). |
| **Admin (Store & Hardware Admin)** | Quản trị viên kho & đơn hàng | CRUD linh kiện 3 tầng (`slotGroup`, thông số iGPU/bay/fan/màn hình), ảnh `imageUrl`, giá, tồn kho, benchmark (`isEstimated`), và **cập nhật chuyển tiếp trạng thái đơn hàng** (`CONFIRMED → ASSEMBLING → SHIPPING → DELIVERED` / `CANCELLED` + `carrier`/`trackingCode`/`eta`) | Chỉ tài khoản có role `ADMIN` mới được truy cập Admin Catalog & Order Management API/UI. |
| **AI Agent (Layer 2)** | Agent Orchestrator | Chỉ gọi 7 tools `READ`/`PROPOSE` trong allowlist (`T1–T7`) | **Cấm ghi DB, cấm tự thêm hàng vào giỏ hoặc tự đặt đơn thay khách.** |

---

## 3. Business Modules (Cân Bằng 3 Thành Viên)

| Module (`backend/src/modules/<name>`) | Owner | Trách nhiệm Cốt lõi | Bảng DB Sở hữu Độc quyền | Public Contract |
| :--- | :---: | :--- | :--- | :--- |
| `auth`, `requirement`, `aiAssistant` | **Member 1** | JWT Auth, **Profile (`GET/PATCH /api/auth/me`)**, **RequirementState** + **Hybrid Chat (`Adaptive Grill-Me + Multi-Slot NLP`)** + **Zero-Tech Consultative Advisory (`AdvisoryAuditService` 3 lớp + `generateSalesAdvisory`)** + Grounded AI `explain-build` + Agent Orchestrator 4 bước + 7 tools | `users` (`phone`, `defaultAddress`), `conversation_contexts` (`requirementStateJson`) | `auth.service`, `intentRouter.service`, `toolRegistry` |
| `commerce` | **Member 1** | Giỏ hàng 3 tầng, Revalidate xuất build, Đặt đơn **COD & SePay VietQR** + **Worker tự hủy đơn VietQR quá 10 phút (`vietqr-expiry.worker.ts`)** + **Theo dõi 6 trạng thái** + Idempotency + Hoàn kho Atomic | `carts`, `cart_items`, `orders`, `order_items`, `order_status_histories`, `idempotency_keys`, `payment_transactions` | `commerce.service`, `sepay.adapter` |
| `catalog`, `compatibility` | **Member 2** | Gian hàng **3 tầng** (Seed + JSON/CSV + AI Spec Extractor), Admin CRUD `components` & `workloads`, **3-Tier `BenchmarkResolverService`** (`MEASURED` / `k-NN ESTIMATED` / Admin override), **Atomic Stock Reserve/Release**, **10 luật `R1–R10`** + nhánh `iGPU` + cảnh báo mềm VRM/Cooler/PSU 1.25× & Ngoại vi, cùng `audit_logs` bất biến | `components` (`slotGroup`, iGPU/bay/fan/screen specs, `ramSpeedMhz`, `casLatency`, `isEcc`, `benchmarkProfileJson`), `workloads`, `benchmarks`, `stock_reservations`, `audit_logs` | `CompatibilityEngine`, `InventoryPort`, `CatalogSourceAdapter`, `BenchmarkResolverService` |
| `scoring`, `optimization`, `build`, `history` | **Member 3** | `ScoringEngine` (**Partial + Full**, đọc `benchmarkProfile` từ DB, tách giá Ngoại vi), `OptimizationSolver` (**Dynamic Feature-Group Skyline Pareto**, **Context-Aware Tier 2**, **Two-Phase Budget Split**, `iGPU`, **Surplus Policy 2 lớp**, Trade-off), Snapshot **3 tầng + `useIgpu` + `quantities`** (`builds`), Optimistic Lock + Delete (`saved_builds`), Revalidate & **Compare** | `recommendation_sessions`, `builds` (`useIgpu`, add-ons, peripherals, `quantities`), `saved_builds` | `ScoringEngine`, `OptimizationSolver`, `history.service` |

---

## 4. Functional Requirements & Business Rules (`FR-xxx` & `BR-xxx`)

### 4.1. Yêu cầu Chức năng (`FR-xxx`)
| Mã | Ưu tiên | Nội dung Yêu cầu Chức năng | Module Thực thi |
| :--- | :---: | :--- | :--- |
| `FR-001` | Must | Khách khởi đầu tại **Trang chủ (`/`)** với ô prompt AI dẫn thẳng sang Tư vấn, hoặc mở **Gian hàng (`/catalog`)** duyệt linh kiện **3 tầng** (`Lõi PC` / `Mở rộng` / `Ngoại vi`), lọc theo loại/hãng/tầm giá/còn hàng, thêm lẻ vào giỏ hoặc bấm **"Lắp thử"** để đưa sang Tự lắp. | `catalog`, `commerce`, `compatibility` |
| `FR-002` | Must | Khách trò chuyện với Trợ lý AI ở giao diện **Tư vấn `38/62`** (hỗ trợ **Adaptive Interview tối đa 3 câu + Bỏ qua** kết hợp **Multi-Slot NLP**) để nhận cấu hình **3 tầng** tối ưu nhất *(tự động Two-Phase Split nếu cần Màn hình, gợi ý 3 Trade-off nếu vượt ngân sách)* cùng Benchmark tác vụ và hàng nút hành động ngay dưới giá trên Canvas chỉ-đọc. | `requirement`, `compatibility`, `optimization`, `aiAssistant` |
| `FR-003` | Must | Khách lưu/xem/nạp/xóa cấu hình **3 tầng + `useIgpu`** tại trang **Đã lưu** *(xóa có confirm `AlertDialog`)* và mở **Quick Compare Sheet** đối chiếu 2–3 cấu hình theo Benchmark thực tế, giá hôm nay và khác biệt từng khe. | `history` (`compareBuilds`, `saved_builds`) |
| `FR-004` | Must | Trợ lý AI cập nhật `RequirementState` theo ngữ cảnh (`REFINE` vs `RESET_NEW` / Interview Answer), gọi Solver giải mới hoàn toàn đạt `R1–R10` và trả tóm tắt gọn (không trùng lặp bảng FPS/nút thao tác đã có bên Canvas phải); lưu vĩnh viễn chỉ khi khách bấm xác nhận. | `aiAssistant`, `optimization` |
| `FR-005` | Must | Khách (đã đăng nhập JWT) bấm **"Thêm vào giỏ"** trên cấu hình hợp lệ hoặc mua lẻ linh kiện và hoàn tất **Đặt đơn (`COD` / `VietQR 10:00`)** với Revalidate giá & tồn kho tự động. | `commerce`, `history`, `catalog`, `auth` |
| `FR-006` | Must | Admin quản lý Catalog **3 tầng** (ảnh, giá, tồn kho, `slotGroup`, iGPU, thông số mở rộng/ngoại vi, benchmark) và **chuyển tiếp 6 trạng thái đơn hàng** (`CONFIRMED`, `ASSEMBLING`, `SHIPPING` + vận đơn, `DELIVERED`, `CANCELLED`). | `catalog`, `commerce`, `auth` |
| `FR-007` | Must | Khách dùng **Tự lắp thủ công (`35/65` 3-Tab Studio)** (`Lõi PC / Mở rộng / Ngoại vi`, bật/tắt **iGPU** trên VGA, bộ chọn bên phải có **So sánh 2 món** ngay dưới thanh tìm kiếm, biểu tượng **`⚠ + 👁`** xem lỗi tương thích, **Partial Live Benchmark** ngay khi đang lắp dở, tách giá PC & Ngoại vi) để phối lại hoặc tự lắp và chỉ cho phép Lưu/Xuất giỏ khi đạt tương thích. | `compatibility`, `scoring`, `history`, `commerce` |
| `FR-008` | Must | Khách theo dõi chi tiết **6 trạng thái đơn hàng** (`Chờ xác nhận → Đã xác nhận → Đang lắp ráp → Đang giao → Đã giao` / `Đã hủy`) kèm timeline `OrderStatusHistory`, mã vận đơn khi giao, tự bấm **"Đã nhận hàng"** hoặc **"Hủy đơn"** *(chỉ trước `SHIPPING`, bắt buộc `AlertDialog` xác nhận)*. | `commerce` |
| `FR-009` | Must | Khách bấm icon User gọn trên Header để **xem/sửa Thông tin tài khoản (`name`, `phone`, `defaultAddress`)** và **đổi mật khẩu**; thông tin mới tự động điền mặc định ở bước Checkout. | `auth` |

### 4.2. Luật Nghiệp vụ Cốt lõi (`BR-xxx`)
| Mã | Nhóm | Nội dung Luật Nghiệp vụ | Vị trí Thực thi |
| :--- | :---: | :--- | :--- |
| `BR-001` | Compatibility | **10 Luật `R1–R10` + Nhánh `iGPU` & Cảnh báo mềm Ngoại vi:** Lõi PC `R1–R7` (miễn trừ GPU rời & ép kiểm `CPU.hasIntegratedGpu == true` khi `useIgpu == true`), Mở rộng nội bộ (`R8`: `HDD <= Case.driveBays35`, `R9`: `CASE_FAN <= Case.maxFans120mm`, `R10`: khe PCIe trống trên Mainboard cho `EXPANSION_CARD`), Ngoại vi Tầng 3 chỉ phát cảnh báo mềm (Màn hình 2K/4K vs sức mạnh GPU). | `CompatibilityEngine` |
| `BR-002` | Verification | **Trạng thái `verificationStatus` & Chặn xuất lỗi:** Chỉ tổ hợp `isCompatible == true && verificationStatus == "VERIFIED"` (còn tồn kho) mới vào kết quả Solver; trên Workbench chặn Lưu & Thêm vào giỏ nếu bất kỳ khe nào vi phạm `R1–R10` (`isCompatible == false`). | `CompatibilityEngine`, `OptimizationSolver` |
| `BR-003` | Scoring | **Chuẩn hóa Điểm `[0, 100]` (Full & Partial) & Tách giá Ngoại vi:** `S_Perf` (Baseline i5-12400F + RTX 3060 = 50, hỗ trợ `igpuBenchmarkScore` và tính điểm từng phần khi Workbench mới lắp CPU/GPU/RAM), `S_Value` (**loại trừ giá Ngoại vi Tầng 3** khỏi `Total Price`), `S_Fit`, `S_Overall`, 5 hàm mục tiêu và Deterministic Benchmark (`FPS 1080p/2K`, `Render 4K`, `Noise dB`, `Bottleneck %`). | `ScoringEngine` |
| `BR-004` | Benchmark Data | **Thiếu/Ước lượng Benchmark:** Bỏ qua linh kiện thiếu benchmark (`score === null && !isEstimated`) ở mức ứng viên (Candidate Skipping); chỉ trả `DATA_INCOMPLETE_ERROR` khi cả danh mục thiếu dữ liệu. Điểm ước lượng phải gắn `WARN_ESTIMATED_BENCHMARK`. | `ScoringEngine`, `OptimizationSolver` |
| `BR-005` | Optimization | **3 Bước Phân loại Lỗi, Dynamic Skyline Pareto, Context-Aware Tier 2, Two-Phase Split & Surplus Policy 2 lớp:** Lọc **Dynamic Feature-Group Skyline Pareto** (không fix cứng mốc 16/32/64GB), giải mở rộng Tầng 2 (`HDD`, `CASE_FAN`, `EXPANSION_CARD`, `addonSpecs`) trong ngữ cảnh Mainboard/Case (tự bỏ card Wi-Fi rời khi Mainboard có `hasIntegratedWifi`), tách **Two-Phase Budget Split** khi cần Màn hình, xử lý dư ngân sách 2 lớp (**Upgrade Waterfall** có trần giảm hiệu quả biên + **`surplusAdvice`** khuyên tiết kiệm thật thà); khi $P_{\min\_feasible} > \text{Budget}$ trả `BUDGET_EXCEEDED` (`422`) kèm **3 phương án Trade-off**. | `OptimizationSolver` |
| `BR-006` | Snapshot & Lock | **Snapshot Bất biến 3 tầng, Optimistic Lock & Delete ABAC:** `builds` lưu đủ Lõi + `useIgpu` + `quantities` (`RAM/SSD` `1..2`) + Mở rộng + Ngoại vi (Append-Only); `saved_builds` hỗ trợ Optimistic Locking `version` và `DELETE /api/builds/saved/:savedId` kiểm tra quyền sở hữu. | `SnapshotBuilder`, `history.service` |
| `BR-007` | Agent Guardrails | **Chat lai `Adaptive Grill-Me + NLP`, Zero-Tech Consultative Advisory & Giới hạn Agent:** Duy trì `RequirementState` qua `requirementStateJson` (tối đa **3 câu hỏi interview + Bỏ qua** xen kẽ Multi-Slot NLP, `experienceFilters`, và nhận diện linh kiện động `resolveMentionedParts` theo từng lượt — tự xóa `mentionedPartIds` sau khi giải). Khi khách nhắc linh kiện cụ thể, chạy `AdvisoryAuditService` 3 lớp (Hard/Soft/Workload & Budget) ra `AuditFactSheetDto` → `generateSalesAdvisory` (Gemini hoặc `FACT_RENDERER` fallback) + 2 phương án 1 chạm (`TECH_RECOMMENDED` / `KEEP_MENTIONS`). Agent chỉ dùng 7 tools `READ`/`PROPOSE`, tối đa **4 bước**, ngắt lặp 2 lần, timeout **`10000ms`**, PII masking/prompt-injection guard/circuit breaker, mọi `WRITE` cần `confirmationToken`. | `agentOrchestrator.service`, `intentRouter.service`, `advisory-audit.service.ts` |
| `BR-008` | Export & Stock ACID | **Revalidate Xuất Giỏ & Trừ Kho Atomic:** Kiểm tra giá (`newPriceVnd`) & `stock_quantity` cho toàn bộ linh kiện 3 tầng trước khi đưa vào giỏ (`PRICE_CHANGED_RECONFIRM` / `OUT_OF_STOCK`). Đặt đơn dùng DB Transaction + `Idempotency-Key` + Atomic Update (`WHERE stock_quantity >= qty`). | `commerce.service`, `InventoryPort` |
| `BR-009` | Order Lifecycle | **Vòng đời Đơn hàng 6 Trạng thái & Hoàn kho Atomic:** `PENDING_CONFIRMATION → CONFIRMED → ASSEMBLING → SHIPPING → DELIVERED` (hoặc `CANCELLED` khi đang ở 3 trạng thái đầu); mỗi lần chuyển ghi `OrderStatusHistory`; hủy đơn bắt buộc hoàn lại `stock_quantity` Atomic trong transaction. | `commerce.service`, `InventoryPort` |
| `BR-010` | Safety & Copywriting | **Confirm `AlertDialog` & Quy tắc Copywriting Khách hàng:** Mọi thao tác xóa/hủy (`Xóa cấu hình đã lưu`, `Xóa món/giỏ`, `Xóa linh kiện Admin`, `Hủy đơn hàng`, `Hủy VietQR`) phải có bước xác nhận `AlertDialog`. UI người mua không hiển thị mã quy tắc/thuật toán nội bộ. | Presentation Layer (`frontend`) |

---

## 5. Core Workflows (4 Luồng Nghiệp Vụ Chính)

* **`WF-001` — Trang chủ AI-first & Tư vấn Lai (`38/62` Studio + Zero-Tech Advisory):** Khách nhập prompt từ **Trang chủ (`/`)** hoặc khung Chat Trái $\to$ bóc tách Multi-Slot NLP (`experienceFilters`, `addonSpecs`, `resolveMentionedParts`) cập nhật `RequirementState` $\to$ nếu thiếu ràng buộc cốt lõi, bật tối đa **3 câu hỏi Adaptive Interview (kèm nút Bỏ qua)** $\to$ nếu có linh kiện khách tự nhắc, chạy **Kiểm toán 3 lớp (`AdvisoryAuditService`)** và trả thẻ góp ý 2 phương án 1 chạm (`TECH_RECOMMENDED` / `KEEP_MENTIONS`) $\to$ Solver (**Dynamic Skyline Pareto**, **Context-Aware Tier 2**, **Two-Phase Split**, **Surplus Policy 2 lớp**) giải cấu hình tối ưu mặc định (`topK = 1`) đạt `R1–R10` $\to$ Render lên **Canvas Chỉ-đọc bên phải** *(kèm `surplusAdvice`, `advisoryNotes` chỉ trên tab hiện tại, và thẻ 3 phương án Trade-off nếu `BUDGET_EXCEEDED`)*.
* **`WF-002` — Điều phối AI Agent & Giải mới liên tục:** Khung Chat Trái nhận câu chỉnh sửa tự nhiên $\to$ Intent Router / `agentOrchestrator` (≤ 4 bước, 10s, chống lặp) bóc ràng buộc mới (`REFINE` hoặc `RESET_NEW`) $\to$ Giải mới hoàn toàn 3 tầng và tóm tắt ngắn gọn (không lặp bảng FPS/nút thao tác đã có bên Canvas Phải) $\to$ Chỉ lưu vào `saved_builds` khi khách bấm Lưu (`confirmationToken` + JWT).
* **`WF-003` — Xuất Cấu hình ra Giỏ hàng, Đặt đơn & Theo dõi 6 Trạng thái:**
  1. Khách chọn **"Thêm vào giỏ"** (từ `Tư vấn`, `Tự lắp` đã hợp lệ `R1–R10`, hoặc `Cấu hình đã lưu`) hoặc mua lẻ ở **Gian hàng (`/catalog`)**.
  2. Với xuất bộ: `commerce` gọi `history.revalidateForExport(buildId)` kiểm tra giá (`newPriceVnd`) và tồn kho cho đủ 3 tầng; nếu khớp $\to$ thêm vào giỏ; nếu chênh giá/hết món $\to$ yêu cầu xác nhận cập nhật.
  3. Tại Giỏ hàng, hệ thống **bắt buộc đăng nhập JWT** (lấy sẵn `phone` & `defaultAddress` từ Profile) trước khi tạo đơn: chọn **`COD`** (tạo đơn trạng thái `PENDING_CONFIRMATION`) hoặc **`BANK_TRANSFER_SEPAY`** (hiển thị **VietQR giữ chỗ 10:00**; nếu bấm *Quay lại giỏ hàng* phải mở `AlertDialog` xác nhận hủy giữ chỗ).
  4. Đơn hàng đi qua **6 trạng thái**: `PENDING_CONFIRMATION → CONFIRMED → ASSEMBLING → SHIPPING` *(Admin gắn `carrier`, `trackingCode`, `eta`)* `→ DELIVERED` *(khách bấm "Đã nhận hàng" hoặc Admin hoàn tất)*, hoặc `CANCELLED` *(chỉ trước `SHIPPING`, bắt buộc `AlertDialog`, tự động hoàn tồn kho Atomic)*.
* **`WF-004` — Tự lắp PC thủ công `35/65` 3 Tab & Lắp thử từ Gian hàng:**
  1. Khách khởi tạo từ bàn trống (`0/8` khe) trên tab `Lõi PC` / `Mở rộng` / `Ngoại vi` hoặc bấm **"Sửa ở Tự lắp"** từ Tư vấn/Đã lưu *(nhân bản sang nháp riêng, giữ nguyên snapshot gốc)*, có thể bật công tắc **Dùng iGPU** trên khe VGA (`7 + iGPU = 8/8`).
  2. Khi bấm **"Lắp thử"** từ Gian hàng hoặc chọn ở cột Phải *(tích hợp **So sánh 2 món** ngay dưới thanh tìm kiếm, Mainboard tách dòng `Wi-Fi tích hợp`, **badge 2 tầng Đỏ/Vàng/Xanh** ngay trên cột ứng viên trước khi lắp, **stepper số lượng `RAM/SSD` `1..2`**, nhãn `Bạn chọn` / `Hệ thống gợi ý`)*, hệ thống gọi `POST /api/compatibility/check` (kèm `quantities`) kiểm tra **`R1–R10`** + cảnh báo mềm VRM/Tản/PSU/Ngoại vi *(có fallback cục bộ `workbench-compat.ts` đồng bộ 1:1)* và cập nhật **Live Partial Benchmark** ngay khi đang lắp dở; khi bấm **"Gợi ý tối ưu"** trên bàn đang có linh kiện sẽ chạy kiểm toán 3 lớp và mở Dialog tư vấn 3 lựa chọn nếu phát hiện xung đột hoặc lệch nhu cầu.
  3. Chỉ khi đủ lõi hợp lệ (hoặc + iGPU) và **không còn bất kỳ lỗi `R1–R10`** ở cả 3 tầng, khách mới được **Lưu** hoặc **Thêm vào giỏ**.

---

## 6. Data Entities & State Transitions

* **Thực thể chính:** `users` (`phone`, `defaultAddress`), `conversation_contexts` (`requirementStateJson`), `components` (`imageUrl`, `stock_quantity`, `category` 3 tầng, `slotGroup`, `hasIntegratedGpu`, `igpuBenchmarkScore`, `driveBays35`, `maxFans120mm`, `availablePcieSlots`, `hasIntegratedWifi`, `ramSpeedMhz`, `casLatency`, `isEcc`, `benchmarkProfileJson`, `brand`), `workloads` (CRUD động bởi Admin), `benchmarks`, `stock_reservations`, `recommendation_sessions`, `builds` (`useIgpu`, `quantities`, add-ons, peripherals), `saved_builds` (`version`), `carts`, `cart_items` (`bundleBuildId?`), `orders` (`paymentMethod`, `paymentStatus`, `orderStatus` 6 trạng thái, `carrier`, `trackingCode`, `eta`, `totalAmount`), `order_items`, `order_status_histories`, `idempotency_keys`, `payment_transactions`, `audit_logs` (6 trường bất biến).
* **Tác vụ nền:** `vietqr-expiry.worker.ts` tự động quét hủy các đơn `BANK_TRANSFER_SEPAY` trạng thái `UNPAID` quá **10 phút** và hoàn trả tồn kho Atomic.
* **Vòng đời kết hợp (`PCBuild`, `Order 6 Statuses`, `AgentOrchestrator`):** *(Xem sơ đồ chi tiết tại [ARCHITECTURE_MAP.md §3](./ARCHITECTURE_MAP.md))*.

---

## 7. Input & Output Contracts (Đồng bộ 3 Tầng, Profile & Order 6 Trạng thái)

### 7.1. REST Endpoints Chính
| Method & Route | Quyền | Request DTO | Success Response | Error Codes |
| :--- | :---: | :--- | :--- | :--- |
| `GET / PATCH /api/auth/me` | User Auth | PATCH: `{ name?, phone?, defaultAddress?, currentPassword?, newPassword? }` | `200 OK`: Profile người dùng đồng bộ Checkout | `400`, `401`, `403 INVALID_PASSWORD` |
| `GET /api/catalog/components` | Public | Query: `tier?, category?, brand?, minPrice?, maxPrice?, inStockOnly?, q?` | `200 OK`: Danh sách linh kiện 3 tầng (ảnh, thông số, giá, tồn kho) | `400 VALIDATION_ERROR` |
| `GET / POST / PATCH / DELETE /api/catalog/workloads` | Public GET / Admin write | CRUD mục đích sử dụng (`name`, `description`, `alphaCpu`, `betaPerf/Fit/Value`, `minRamGb`, `minVramGb`, `minSsdGb`) | `200/201`: Danh sách / Workload đã cập nhật | `400`, `401`, `403`, `404` |
| `POST /api/recommendations/generate` | Public/User | `{ budget, workloadId, includePeripherals?, includeAddons?, addonSpecs?, experienceFilters?, softPreferences?, pinnedSlots? }` | `200 OK`: `{ sessionId, builds }` (Dynamic Skyline Pareto, Context-Aware Tier 2, Two-Phase + iGPU + `surplusAdvice`) | `400`, `422 NO_CATALOG_SOLUTION`, `422 BUDGET_EXCEEDED` (+ Trade-offs), `500 DATA_INCOMPLETE_ERROR` |
| `POST /api/compatibility/check` | Public/User | `{ componentIds: { cpuId?, mainId?, ..., addons?, peripherals? }, quantities?: { RAM?: 1\|2, SSD?: 1\|2 }, useIgpu?: boolean, workloadId?: string }` | `200 OK`: Kết quả 10 luật `R1–R10`, `verificationStatus`, `partialScore?`, xung đột khe | `400 INVALID_COMPONENT_IDS` |
| `POST /api/builds/custom` | Public/User | `{ componentIds, quantities?: { RAM?: 1\|2, SSD?: 1\|2 }, useIgpu?, addons?, peripheralIds?, workloadId?, parentBuildId? }` | `201 Created`: Snapshot 3 tầng bất biến từ Tự lắp (giữ đơn giá & `quantity`) | `400`, `422 BUILD_INCOMPATIBLE` |
| `POST /api/builds/compare` | Public/User | `{ buildIds: string[] }` *(2–3 ID)* | `200 OK`: So sánh Radar, chênh lệch giá PC/Ngoại vi & danh sách slot khác nhau | `400`, `404 BUILD_NOT_FOUND` |
| `POST /api/assistant/chat` | Public/User | `{ conversationId?, activeBuildId?, message, interviewAnswer?, skipInterview?, resetConversation?, requirementOverride? }` | `200 OK`: Actionable JSON (`requirementState`, `interviewQuestion?`, `salesAdvisory?`, `surplusAdvice?`, `advisoryNotes?`, `tradeoffOptions?`) | `400`, `404 BUILD_NOT_FOUND`, `504 ASSISTANT_TIMEOUT` |
| `POST /api/assistant/explain-build` | Public/User | `{ buildId? \| componentIds?, quantities?: { RAM?: 1\|2, SSD?: 1\|2 }, useIgpu?, addons?, peripheralIds?, workloadId? }` | `200 OK`: Đánh giá grounded (`source: 'GEMINI' \| 'RULE_ENGINE'`, cache 15 phút, `summary`, `strengths`, `limitations`, `compatibilityNotes`) | `400`, `404` |
| `POST /api/builds/:id/save` | User Auth | `{ customName, notes?, confirmationToken? }` | `201 Created`: `SavedBuild` (3 tầng) | `401`, `403 INVALID_CONFIRMATION`, `404` |
| `DELETE /api/builds/saved/:savedId` | User Auth | `savedId` (Param, ABAC owner check) | `200 OK`: `{ deleted: true }` | `401`, `403 FORBIDDEN`, `404` |
| `POST /api/cart/from-build/:buildId` | User/Session | `{ acceptUpdatedPrices?: boolean }` | `200 OK`: Giỏ hàng đã thêm trọn bộ 3 tầng | `404 BUILD_NOT_FOUND`, `409 PRICE_CHANGED_RECONFIRM` (`newPriceVnd`), `422 OUT_OF_STOCK` |
| `POST /api/cart/items` | User/Session | `{ componentId, quantity }` | `200 OK`: Giỏ hàng cập nhật | `400`, `422 OUT_OF_STOCK` |
| `GET / POST /api/orders` | User Auth | POST: `{ shippingAddress, phone, paymentMethod: 'COD' \| 'BANK_TRANSFER_SEPAY', note? }` + Header `Idempotency-Key` | `200/201`: `Order` + `OrderStatusHistory` + `vietQrUrl?` | `400`, `401`, `409 DUPLICATE_IDEMPOTENCY`, `422 OUT_OF_STOCK`, `422 EMPTY_CART` |
| `PATCH /api/admin/orders/:id/status` | Admin | `{ status, carrier?, trackingCode?, eta?, note? }` | `200 OK`: Đơn hàng đã chuyển trạng thái & ghi lịch sử | `400`, `401`, `403`, `409 INVALID_TRANSITION` |
| `POST /api/orders/:id/confirm-delivery` | User Auth | `id` (Param, khi đang `SHIPPING`) | `200 OK`: Chuyển sang `DELIVERED` + ghi lịch sử | `403`, `404`, `409 INVALID_TRANSITION` |
| `GET /api/orders/:id/payment-status` | User Auth | `id` (Param) | `200 OK`: Kiểm tra SePay Polling & trả trạng thái (`PENDING` / `PAID`) | `403`, `404` |
| `POST /api/webhooks/sepay` | SePay Key | SePay Webhook payload + Header `Authorization: Apikey ...` | `200 OK`: Xác nhận `PAID` Idempotent qua `sepayTransactionId` | `401 INVALID_WEBHOOK_KEY`, `400` |
| `POST /api/catalog/import` | Admin | JSON/CSV danh sách linh kiện 3 tầng | `200 OK`: Kết quả nạp/cập nhật vào `components` | `400`, `401`, `403` |
| `POST /api/catalog/extract-spec` | Admin | `{ rawSpecText, category }` | `200 OK`: JSON spec gợi ý (`null` nếu thiếu) chờ Admin duyệt | `400`, `401`, `403` |
| `POST /api/orders/:id/cancel` | User/Admin | `{ reason? }` (chỉ trước `SHIPPING`) | `200 OK`: Chuyển `CANCELLED`, ghi lịch sử & hoàn tồn kho Atomic | `403`, `404`, `409 ORDER_CANNOT_CANCEL` |

### 7.2. Allowlist 7 Backend Tools cho Agent
* Giữ nguyên 7 tools chuẩn: **READ** (`T1 getBuildSnapshot`, `T2 getBuildEvaluation`, `T3 revalidateBuild`, `T4 checkComponentReplacement`, `T7 compareBuilds`) và **PROPOSE** (`T5 findCompatibleReplacements`, `T6 reoptimizeBuild`).

---

## 8. Edge Cases & Concurrency Scenarios

* **2 khách đặt cùng lúc linh kiện cuối cùng trong kho:** Cả hai xuất cùng 1 cấu hình ra giỏ khi `stock_quantity == 1` $\to$ Tại bước `POST /api/orders`, `InventoryPort.reserveStockAtomic` dùng `UPDATE components SET stock_quantity = stock_quantity - qty WHERE id = $1 AND stock_quantity >= $2` trong Transaction $\to$ Khách 1 thành công, Khách 2 rollback toàn bộ đơn và nhận `422 OUT_OF_STOCK` nêu đích danh món vừa hết.
* **Khách bấm nút "Đặt hàng" 2 lần khi mạng chậm:** `Idempotency-Key` đảm bảo chỉ tạo duy nhất 1 đơn hàng và chỉ trừ tồn kho 1 lần (`BR-008`).
* **Xuất cấu hình đã lưu từ 2 tuần trước ra giỏ hàng:** Giá hoặc tồn kho đã đổi $\to$ `revalidateForExport` phát hiện chênh lệch và trả cảnh báo giá mới / món hết hàng để khách xác nhận trước khi đưa vào giỏ; snapshot gốc trong `builds` vẫn giữ nguyên giá lịch sử (`BR-006`, `BR-008`).
* **Sửa đồng thời `saved_builds` từ 2 thiết bị:** Chặn bằng Optimistic Locking `version` (`BR-006`).
* **Agent lặp vòng lặp / timeout:** Cắt sau tối đa 4 bước, lặp 2 lần hoặc quá `10000ms` (`BR-007`).

---

## 9. Acceptance Criteria (Tiêu Chí Nghiệm Thu — 5 Test Suites)

* [ ] `TC-001` *(Suite 1 — `BR-001`, `BR-002`)*: Unit test độc lập 10 luật `R1–R10`, nhánh `iGPU`, cảnh báo mềm Ngoại vi & 4 trạng thái `verificationStatus` (Coverage **$\ge 90\%$**).
* [ ] `TC-002` *(Suite 2 — `BR-003`–`BR-005`)*: Kiểm chứng công thức `ScoringEngine` (Full, Partial, tách giá Ngoại vi), Two-Phase Budget Split Solver, `iGPU`, `pinnedSlots`, Candidate Skipping & 3 mã lỗi (+ Trade-offs).
* [ ] `TC-003` *(Suite 3 — `BR-007`)*: Kiểm thử Hybrid Chat (`Adaptive Grill-Me` 3 câu + `Multi-Slot NLP` trên `RequirementState`), Loop State Machine Agent, Loop Detection 2 lần, trần 4 bước & timeout `10000ms`.
* [ ] `TC-004` *(Suite 4 — `BR-006`, `BR-007`)*: Kiểm thử phân quyền `READ`/`PROPOSE`/`WRITE`, `confirmationToken`, `builds` 3 tầng bất biến, Optimistic Locking & `DELETE /api/builds/saved/:savedId` ABAC, cùng `GET/PATCH /api/auth/me`.
* [ ] `TC-005` *(Suite 5 — `BR-008`, `BR-009`)*: Kiểm thử **Commerce ACID, Concurrency & Order Tracking 6 Trạng thái**: Revalidate 3 tầng trước khi xuất giỏ (`newPriceVnd` & hết hàng), đặt đơn đồng thời món cuối cùng (1 thành công, 1 `OUT_OF_STOCK`), `Idempotency-Key`, chuyển tiếp 6 trạng thái (`PENDING_CONFIRMATION → DELIVERED`), và hoàn kho Atomic khi hủy đơn trước `SHIPPING`.

---

## 10. Open Questions & Decisions (Mở rộng Pha sau)

### 10.3. Nâng cấp đã hoàn tất ngày 2026-12-30 (Zero-Tech Advisory, Skyline Pareto & Workbench Guardrails)
* [x] **3-Tier DB-Driven Multi-Dimensional Benchmarks:** Cột `benchmarkProfileJson`, `ramSpeedMhz`, `casLatency`, `isEcc` trên `components`; `BenchmarkResolverService` hỗ trợ `MEASURED` model-family, `ESTIMATED` `k-NN` đồng kiến trúc, và Admin override.
* [x] **Dynamic Feature-Group Skyline Pareto & Context-Aware Tier 2:** Loại bỏ fix cứng mốc 16/32/64GB, giải kho 1.000 SKU `< 150ms`; giải `includeAddons` / `addonSpecs` sau khi chọn Mainboard & Case (tự bỏ card Wi-Fi thừa khi Mainboard có Wi-Fi tích hợp); bổ sung chính sách dư ngân sách 2 lớp (`applySurplusUpgradeWaterfall` có trần chống lãng phí + `surplusAdvice`).
* [x] **Zero-Tech Consultative Sales-Tech Loop:** Experience-to-Spec + `resolveMentionedParts` + `AdvisoryAuditService` 3 lớp + `GeminiLlmAdapter.generateSalesAdvisory()` (Grounded Gemini + `FACT_RENDERER` fallback) + thẻ góp ý 2 phương án 1 chạm & thẻ tiết kiệm ngân sách trên `ConfiguratorPage`.
* [x] **Workbench Hard + Soft Guardrails:** Đồng bộ `R1–R10` cục bộ (`R4→R6`, bổ sung `R3/R4/R5/R7`), stepper số lượng `RAM/SSD`, badge Đỏ/Vàng ngay trên cột chọn ứng viên trước khi lắp, nhãn `Bạn chọn` / `Hệ thống gợi ý`, và Dialog tư vấn 3 lựa chọn cho `Gợi ý tối ưu`.
* [x] **Vá lỗi biên & gom helper dùng chung (`thermal-tier.ts`):** Gom single-source-of-truth cho luật tản nhiệt/VRM (`CompatibilityEngine`, `AdvisoryAuditService`, `OptimizationSolver`, đồng bộ `DUAL_TOWER` ở `workbench-compat.ts`); xóa `mentionedPartIds` sau lượt giải / khi khách đổi câu không nhắc linh kiện; bổ sung khớp động model token trong `resolveMentionedParts`; giới hạn `salesAdvisory`, `surplusAdvice`, `advisoryNotes` vào tab `canvasTab === 'active'` trên `ConfiguratorPage`.

### 10.1. Hướng mở rộng Thuật toán & Hệ thống Thông minh (Sau bảo vệ đồ án)
* [ ] **Enterprise Constraint Solver (CP-SAT / Google OR-Tools / MILP):** Ở quy mô cửa hàng hiện tại (`50–2.000 SKU`), kiến trúc TypeScript (**CSP `R1–R10` + Dominance Pruning + Branch-and-Bound + TOPSIS**) đủ nhanh và chính xác. Khi mở rộng thành sàn đa gian hàng vượt `> 10.000 SKU` (nhiều ổ NVMe chia làn PCIe, multi-GPU), cần tách microservice tối ưu dùng CP-SAT / MILP.
* [ ] **Telemetry Feedback Loop (Học tăng cường / Collaborative Re-ranking):** Tận dụng bảng `audit_logs`, `saved_builds` và tỉ lệ giữ nguyên cấu hình (khách không sửa lại ở Workbench) để thống kê cặp CPU–GPU hiệu quả và tự hiệu chỉnh nhẹ trọng số xếp hạng theo dữ liệu thật.
* [ ] **Mở rộng luật phần cứng chuyên sâu:** Kiểm tra độ cao tản RAM so với tản khí tháp đôi, tương thích phiên bản BIOS theo thế hệ CPU/Mainboard, và chia băng thông làn PCIe giữa khe M.2 NVMe với cổng SATA.

### 10.2. Mở rộng Xác thực & Thanh toán
* [ ] **Xác thực bổ sung:** Đăng nhập Google OAuth2 và luồng Quên mật khẩu qua OTP email.
* [ ] **Cổng thanh toán bổ sung (Pha 2):** Bên cạnh **SePay VietQR** đã tích hợp, mở rộng thêm Adapter theo `PaymentGatewayPort` cho **VNPay / MoMo / Stripe** kèm xác thực chữ ký HMAC và chống replay timestamp.
