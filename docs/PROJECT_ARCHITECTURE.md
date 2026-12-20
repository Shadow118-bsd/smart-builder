# PROJECT ARCHITECTURE BLUEPRINT — Smart PC Builder

> **Source of Truth:** Hợp nhất từ [SYSTEM_RULES.md](../SYSTEM_RULES.md), [TECHNOLOGY_PROFILE.md](../TECHNOLOGY_PROFILE.md), [project-blueprint.json](./project-blueprint.json) và yêu cầu mở rộng Storefront + Giỏ hàng/Đặt hàng + So sánh Top builds.  
> **Trạng thái mã nguồn:** Dự án đang ở giai đoạn kiến trúc & thiết kế (`backend/` và `frontend/` chưa triển khai code — các đường dẫn code bên dưới là vị trí dự kiến).

---

## 1. Phân Hạng & Cổng Rủi Ro Đang Kích Hoạt
* **Complexity Level:** `Level 2 (Moderate — Standard Modular Monolith / 4-Layer Clean Headless Architecture)` *(3-Member Balanced Feature Module System)*
* **Active Risk Override Gateways:**
  * `[x]` **Financial & PII (Cart, Stock, COD & SePay VietQR):** Kích hoạt **Strict ACID Transaction** + **Atomic Stock Update** (`WHERE stock_quantity >= qty`), **Idempotency Key** chống đặt đơn trùng, **SePay Webhook/Polling Idempotency** qua `payment_transactions` + kiểm tra API Key, **ABAC/IDOR** kiểm tra chủ sở hữu giỏ/đơn hàng, và Audit Log biến động kho/đơn. *(Giữ cổng mở `PaymentGatewayPort` khi mở rộng thêm VNPay / MoMo / Stripe ở pha sau).*
  * `[ ]` **High Concurrency (`CCU >= 500` / `TPS >= 100`):** N/A ở tải hiện tại; đã áp dụng sẵn Optimistic Locking (`version`) trên `saved_builds` và Atomic Update trên `components.stock_quantity`.
  * `[ ]` **Critical Webhook:** Chờ kích hoạt khi gắn VNPay / MoMo / Stripe *(khi đó bắt buộc thêm HMAC Signature & Idempotent Webhook Consumer)*.
  * `[x]` **AI / LLM Capability Gateway:** Kích hoạt bắt buộc cho Lớp 2 (`Agent Orchestrator`) — cô lập SDK (`@google/genai` / `openai`), Allowlist 7 tools với Zod validation, Loop Guardrail (4 bước, chặn lặp 2 lần, timeout `10000ms`), Output Rails (`Actionable JSON`) và Human-in-the-Loop (`confirmationToken` + JWT cho mọi thao tác `WRITE`; Agent không tự thêm giỏ/đặt đơn).

---

## 2. Sơ Đồ Tổng Quan Hệ Thống (4-Layer Clean Headless + Storefront & Commerce)

*(Xem sơ đồ tương tác tại [architecture-blueprint.html](./architecture-blueprint.html) và Mermaid tại [ARCHITECTURE_MAP.md](./ARCHITECTURE_MAP.md))*

```text
[LỚP 1: Presentation & Entrypoints]
  React 18+ (Vite) SPA:
    • Gian hàng 42+ Linh kiện (Ảnh, Giá, Tồn kho, Mua lẻ) + Tự lắp 2 khối cố định
    • ChatGPT Canvas Configurator (Chat Trái · 1 Cấu hình Active + 1 Bản tạm & Benchmark Phải)
    • Cấu hình Đã lưu (So sánh 2–3 bộ) + Giỏ hàng & Màn VietQR 10:00 + Admin dashboard20
  ──(HTTPS/JSON)──> Express.js REST Controllers + Zod Validation + JWT Middleware
                           │
                           ├──> [LỚP 2: AI Orchestration Layer (Agent Orchestrator)]
                           │      Dynamic Planning Loop (<= 4 bước, 10s, Loop Detection)
                           │      Tool Registry (Allowlist 7 Tools: READ / PROPOSE)
                           │      Response Builder (Actionable JSON + confirmationToken)
                           │      └──(Adapter Port)──> [@google/genai / OpenAI SDK]
                           │
                           ▼
                    [LỚP 3: Business Capability Layer (Headless Core)]
                      ├── [Member 1] auth, requirement & commerce (Cart/Order ACID + Idempotency)
                      ├── [Member 2] catalog (Storefront + Atomic Stock Port) & compatibility (R1–R7)
                      └── [Member 3] scoring, optimization (Top 3) & build_history (Snapshot + Compare)
                           │
                           ▼
                    [LỚP 4: Data & Infrastructure Layer]
                      Prisma ORM ──> PostgreSQL (users, components, stock_reservations,
                                                 recommendation_sessions, builds, saved_builds,
                                                 carts, cart_items, orders, order_items, idempotency_keys)
                      └──(Mở rộng sau)──> PaymentGatewayPort (VNPay / MoMo / Stripe)
```

---

## 3. Bản Đồ Module & Phân Công Cân Bằng 3 Thành Viên (Single Table Ownership)

*(Quy tắc: Mỗi bảng DB chỉ thuộc 1 module; cấm SQL JOIN hoặc ghi chéo bảng giữa các module; giao tiếp chéo đi qua interface/contract của module).*

| Module (`backend/src/modules/<name>` — Dự kiến) | Owner | Trách nhiệm Cốt lõi (Cân bằng khối lượng & độ khó) | Bảng DB Sở hữu Độc quyền | Public Contract (Dự kiến) |
| :--- | :---: | :--- | :--- | :--- |
| `auth` & `requirement` | **Member 1** | Xác thực JWT, RBAC User/Admin, Wizard & NLP input | `users`, `conversation_contexts` | `auth.service`, `wizard.service` |
| `aiAssistant` *(Lớp 2)* | **Member 1** | **Intent Router** (`0` LLM cho nút nhanh/fast-path) + Agent Orchestrator (≤ 4 bước, 10s, chống lặp), 7-Tool Registry, Actionable JSON | `conversation_contexts` | `intentRouter.service`, `toolRegistry` (7 tools Zod) |
| `commerce` | **Member 1** | Giỏ hàng (xuất cả bộ 8 món từ Build + thêm lẻ), Revalidate trước khi thêm giỏ, Tạo đơn **COD / SePay VietQR** (Polling + Webhook) + Idempotency Key | `carts`, `cart_items`, `orders`, `order_items`, `idempotency_keys`, `payment_transactions` | `commerce.service`, `sepay.adapter` |
| `catalog` & `compatibility` | **Member 2** | Storefront 42+ linh kiện (Seed Cách A + Import JSON/CSV + AI Spec Extractor), Admin CRUD, **Atomic Stock Reserve/Release**, và **7 luật R1–R7** (`verificationStatus`) | `components`, `workloads`, `benchmarks`, `stock_reservations` | `CompatibilityEngine`, `InventoryPort`, `CatalogSourceAdapter` |
| `scoring` & `optimization` | **Member 3** | Quy đổi Benchmark tác vụ (`FPS 1080p/2K`, `Render 4K`, `W`, `dB`) + **OptimizationSolver** giải mới hoàn toàn trả **1 cấu hình tối ưu nhất** (hoặc `topK`) + 3 mã lỗi chuẩn | *(Stateless Pure Engine)* | `ScoringEngine`, `OptimizationSolver` |
| `build` & `history` | **Member 3** | Snapshot bất biến (`builds`), Optimistic Locking (`saved_builds`), `revalidateBuild` (cả cho checkout), Re-optimize & **Compare 2–3 builds** | `recommendation_sessions`, `builds`, `saved_builds` | `SnapshotBuilder`, `history.service` (`compareBuilds`, `revalidateForExport`) |

> **Đánh giá cân bằng 3 thành viên:**
> * **Member 1:** Điều phối Agent AI + Auth + Cart/Order Checkout *(tích hợp đa luồng, ACID Order & Idempotency)*.
> * **Member 2:** Compatibility R1–R7 (`>= 90%` test) + Storefront Catalog có ảnh + Atomic Stock Reservation *(giải quyết tranh chấp tồn kho & quản trị dữ liệu)*.
> * **Member 3:** Scoring + Multi-Objective Solver (Top 3) + Immutable Snapshot + Side-by-Side Comparison Frame *(thuật toán lõi & đối chiếu phiên bản)*.

---

## 4. Các Luồng Quan Trọng Nhất (Key Runtime Flows)

* **Tư vấn nâng cấp PC:** Module `upgrade` sử dụng Danh mục, Tương thích và Chấm điểm qua các hợp đồng, không sở hữu bảng dữ liệu. Bộ sinh ứng viên giới hạn hai món thay vì dùng bộ tối ưu dựng cả máy. Quyền nạp bản đã lưu đi qua luồng của Build History hiện có.

* **ChatGPT Canvas & Fresh-Solve Flow:**
  * `POST /api/recommendations/generate` (hoặc chat `solveFreshBuild`) giải mới hoàn toàn 8 khe `VERIFIED`, trả **1 cấu hình tối ưu nhất** kèm Benchmark tác vụ & Ưu/Nhược điểm; bản cũ ngay trước đó được giữ ở ô **Bản tạm trước đó** trong phiên. Khi muốn so sánh 2–3 cấu hình lâu dài, user lưu vào `saved_builds` để đối chiếu tại trang **Đã lưu** (`compareBuilds`).
* **Export Build to Cart & Checkout Flow (COD / Chuyển khoản):**
  * `POST /api/cart/from-build/:buildId` -> gọi `history.revalidateForExport(buildId)` đối chiếu giá & `stock_quantity` hiện tại -> nếu đổi giá hoặc hết món nào sẽ trả thông báo cần xác nhận/gợi ý thay thế; nếu khớp sẽ thêm gói 8 món vào `carts` (giữ nguyên `builds` snapshot bất biến).
  * `POST /api/orders` (kèm `Idempotency-Key` & JWT) -> chạy Prisma `$transaction` gọi `InventoryPort.reserveStockAtomic` (`WHERE stock_quantity >= qty`), tạo `orders` ở trạng thái `PENDING_CONFIRMATION` (COD hoặc Chuyển khoản thủ công), xóa item trong giỏ. Nếu Admin/Khách hủy đơn khi chưa giao $\to$ hoàn kho qua `InventoryPort.releaseStock`.
* **Agent Orchestration Flow:**
  * `POST /api/assistant/chat` -> vòng lặp ≤ 4 bước, timeout `10000ms`, loop detection 2 lần -> chỉ chạy `READ`/`PROPOSE` -> trả Actionable JSON kèm `confirmationToken` nếu muốn sửa build.

---

## 5. Bảng May Đo Quy Chuẩn & Điểm Mở Rộng (`00-CORE §1.3`)

| Mục / Năng lực | Thao tác | Lý do & Định hướng Mở rộng |
| :--- | :---: | :--- |
| Clean 4-Layer Architecture (`backend-architecture.md`) | `Adopt` | Tách biệt Presentation, AI Orchestrator (Lớp 2), Business Capabilities (Lớp 3) và Data (Lớp 4). |
| Financial / Order ACID & Atomic Stock (`backend-architecture.md §17`) | `Adopt` | Bắt buộc cho `commerce` & `catalog` khi trừ tồn kho và tạo đơn hàng COD/CK. |
| AI & Agent Guardrails (`ai-and-resilience.md`) | `Adopt` | Kiểm soát LLM SDK, Allowlist 7 tools, vòng lặp 4 bước và Human-in-the-Loop. |
| Security & Auth (`security-and-auth.md`) | `Adopt` | JWT RBAC, ABAC kiểm tra chủ sở hữu đơn hàng/build, Idempotency Key & `confirmationToken`. |
| Docker & Docker Compose (`devops-deployment.md`) | `Adopt` | Đóng gói Multi-stage Non-root cho `backend` & `frontend`, chạy cùng `postgres:16` qua `docker-compose.yml` và quét CVE bằng `trivy`. |
| Kubernetes / GitOps (`devops-docker-k8s.md`) | `Defer (Evolution Trigger)` | Hiện tại team 3 người dùng Docker Compose (1 máy/VPS); chỉ kích hoạt phần Kubernetes/Argo khi cần chạy đa máy chủ (multi-node) hoặc auto-scale. |
| Online Payment Gateway (`VNPay / MoMo / Stripe`) | `Defer (Evolution Trigger)` | Pha 1 dùng COD & SePay VietQR; khi mở rộng thêm cổng khác sẽ gắn qua `PaymentGatewayPort`, HMAC Webhook Verification & Idempotent Consumer. |
| Rule Engine (§14–15) & Microservices | `Exclude (N/A)` | Luật R1–R7 cố định trong Pure Class; đội ngũ 3 người giữ Modular Monolith Level 2. |

---

## 6. Quy Trình Build & Chạy Bằng Docker (Level 2 — Docker Compose)

*(Các tệp `docker-compose.yml`, `backend/Dockerfile`, `frontend/Dockerfile` là vị trí dự kiến — sẽ được tạo khi khởi tạo mã nguồn).*

```text
docker-compose.yml
  ├── postgres  (postgres:16-alpine, healthcheck pg_isready, volume pgdata)
  ├── backend   (Multi-stage Node 20 non-root: build TS -> runtime dist/ + prisma migrate deploy)
  └── frontend  (Multi-stage Node 20 build Vite -> Nginx non-root phục vụ static + proxy /api -> backend)
```

* **Khởi chạy local / 1 VPS:** `docker compose up --build -d`
* **Cổng kiểm soát Docker trước khi phát hành (`REQ-OPS-01, 02`):**
  1. Image runtime dùng multi-stage build, chạy bằng user `non-root` (cấm thẻ `:latest`, pin phiên bản cụ thể).
  2. Không nhúng file `.env` hoặc secret vào Docker image layer (truyền biến môi trường lúc runtime).
  3. Quét lỗ hổng image (`trivy image`) và kiểm tra migration Prisma an toàn trước khi đẩy lên môi trường chạy thật.
