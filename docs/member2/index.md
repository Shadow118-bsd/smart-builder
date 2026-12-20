# HƯỚNG DẪN ĐỌC TÀI LIỆU DỰ ÁN (TRƯỚC KHI CODE)

> **Mục đích file này:** Chỉ dẫn cho **Lập trình viên (Dev)** và **AI Agent** biết chính xác **cần đọc file nào, theo thứ tự nào và để phục vụ mục đích gì** trước khi bắt tay vào viết hoặc sửa code trong dự án **SPC Hardware Studio (Smart PC Builder V2)**.

---

## 1. Thứ tự đọc bắt buộc trước khi code

Nếu bạn (hoặc AI Agent) chuẩn bị viết/sửa code, hãy đọc theo đúng 5 bước dưới đây:

0. **Bước 0 — Kiểm tra tiến độ hiện tại (Bắt buộc đọc & cập nhật liên tục):**
   * **Bắt buộc đọc [member2_tracking.md](./member2_tracking.md)** trước khi bắt tay vào bất kỳ đầu việc nào để biết **tiến độ hiện tại của Module 2 đang làm tới đâu**, phần nào đã hoàn thành/commit, phần nào còn tồn đọng và cần làm tiếp.
   * **Quy tắc cập nhật bắt buộc:** Sau mỗi lần hoàn thành một tính năng, sửa lỗi, thêm test hoặc commit code thuộc Module 2, **BẮT BUỘC phải liên tục cập nhật ngay tiến độ mới nhất vào [member2_tracking.md](./member2_tracking.md)** (trạng thái hoàn thành, commit/ngày cập nhật, phần việc tiếp theo) để không bị lệch trạng thái giữa các phiên làm việc.
1. **Bước 1 — Nắm luật chơi & quy trình làm việc:**
   * Đọc [AGENTS.md](../../AGENTS.md) để biết **6 quy tắc cấm tuyệt đối (Veto Rules)**, quy trình 5 bước trước khi sửa code và danh sách rule đang bật.
   * Đọc [docs/rules/00-CORE_PRINCIPLES.md](../rules/00-CORE_PRINCIPLES.md) để nắm nguyên tắc thiết kế lõi (Level 2, các cổng rủi ro Financial/AI/Auth).
2. **Bước 2 — Hiểu nghiệp vụ, yêu cầu chức năng & đặc tả Module 2:**
   * Đọc [docs/BUSINESS_MODULES.md](../BUSINESS_MODULES.md) *(nguồn chuẩn mới nhất)* để hiểu toàn bộ tính năng (`FR-001` → `FR-010`), luật nghiệp vụ (`BR-001` → `BR-011`), phân quyền RBAC/ABAC, hợp đồng API và phạm vi công việc của **3 thành viên**.
   * **Bắt buộc đọc [module2-engineering-spec.md](./module2-engineering-spec.md)** để nắm toàn bộ phân tích tổng quan & chuyên sâu dành cho **Module 2 (`catalog` & `compatibility`)**: schema DB 3 tầng, `CatalogQueryPort`, `InventoryPort` (ACID Atomic), `SpecExtractorService`, 10 luật `R1–R10`, nhánh `iGPU`, API contracts, ma trận test và các điểm cần hoàn thiện.
   * Nếu làm tính năng **Nâng cấp PC (`FR-010`)**, đọc thêm [docs/PC_UPGRADE_CONTRACT.md](../PC_UPGRADE_CONTRACT.md).
3. **Bước 3 — Xem bản đồ kiến trúc, luồng chạy & công thức lõi:**
   * Đọc [docs/ARCHITECTURE_MAP.md](../ARCHITECTURE_MAP.md) để nắm ranh giới 6 cụm module, quyền sở hữu bảng DB, sơ đồ luồng (Sequence Diagram) và vòng đời trạng thái (Build / Order / AI Agent).
   * Đọc [SYSTEM_RULES.md](../../SYSTEM_RULES.md) để nắm công thức chính xác của **10 luật tương thích `R1–R10`**, nhánh **`iGPU`**, công thức **ScoringEngine**, **Two-Phase Budget Split** và **Agent Guardrails**.
4. **Bước 4 — Tuân thủ quy chuẩn kỹ thuật theo mảng bạn code:**
   * **Backend:** Đọc [docs/rules/domains/backend-architecture.md](../rules/domains/backend-architecture.md), [security-and-auth.md](../rules/domains/security-and-auth.md) và [profiles/backend-node-ts.md](../rules/profiles/backend-node-ts.md).
   * **Frontend:** Đọc [docs/rules/domains/frontend-architecture.md](../rules/domains/frontend-architecture.md), [profiles/frontend-react-ts.md](../rules/profiles/frontend-react-ts.md) và xem thiết kế mẫu tại [design-system/smart-pc-builder/MASTER.md](../../design-system/smart-pc-builder/MASTER.md) + [preview.html](../../design-system/smart-pc-builder/preview.html).
   * **AI / LLM:** Đọc [docs/rules/domains/ai-and-resilience.md](../rules/domains/ai-and-resilience.md).
   * **Test & Docker:** Đọc [docs/rules/domains/testing-and-quality.md](../rules/domains/testing-and-quality.md) và [docs/rules/domains/devops-deployment.md](../rules/domains/devops-deployment.md).

---

## 2. Bảng tra cứu mục đích từng file tài liệu

### A. Nhóm tài liệu Nghiệp vụ & Đặc tả Module
| File | Đọc để làm gì? | Khi nào cần đọc? |
| :--- | :--- | :--- |
| [README.md](../../README.md) | Biết cách cài đặt, chạy dự án bằng **Docker Compose** hoặc **Local (Node + PostgreSQL)**, lấy tài khoản mẫu (`user@smartpc.example`, `admin@smartpc.example`) và lệnh chạy test. | Khi mới kéo code về máy hoặc cần chạy/test lại hệ thống. |
| [docs/BUSINESS_MODULES.md](../BUSINESS_MODULES.md) | **Tài liệu nghiệp vụ chuẩn nhất:** Hiểu các `FR-xxx`, `BR-xxx`, 4 luồng `WF-001`–`WF-004`, bảng phân quyền Guest/User/Admin/AI, danh sách API Endpoint, xử lý tranh chấp tồn kho và 5 bộ tiêu chí nghiệm thu `TC-001`–`TC-005`. | **Bắt buộc đọc trước khi code** bất kỳ tính năng mới hoặc sửa API nào. |
| [module2-engineering-spec.md](./module2-engineering-spec.md) | **Đặc tả kỹ thuật chuyên sâu Module 2 (Member 2):** Phân tích tổng quan & chi tiết schema 3 tầng, `CatalogQueryPort`, `InventoryPort` (ACID Atomic), `CatalogSourceAdapter`, `SpecExtractorService`, 10 luật `R1–R10` + `iGPU`, API `/api/catalog/*` + `/api/compatibility/check`, ma trận kiểm thử và 5 điểm kỹ thuật cần hoàn thiện. | **Bắt buộc đọc trước khi code/sửa** bất kỳ phần nào thuộc `catalog` và `compatibility`. |
| [member2_tracking.md](./member2_tracking.md) | **Bảng theo dõi tiến độ Module 2:** Ghi nhận chi tiết trạng thái hoàn thành từng sub-module (`catalog`, `compatibility`), commit gần nhất, các thay đổi đã làm và đầu việc còn lại. | **Bắt buộc đọc trước khi code** để biết tiến độ làm tới đâu và **bắt buộc cập nhật liên tục** sau mỗi task/commit. |
| [BUSINESS_MODULES.md](../../BUSINESS_MODULES.md) | Bản tóm tắt tổng quan 3 Vertical Domains (Member 1, 2, 3), bảng 7 Backend Tools (`T1–T7`) và chính sách Snapshot bất biến. | Khi muốn xem nhanh bức tranh phân chia 3 thành viên. |
| [docs/PC_UPGRADE_CONTRACT.md](../PC_UPGRADE_CONTRACT.md) | Hiểu chi tiết hợp đồng API, ràng buộc khóa khe, đổi nền tảng 3 món (`CPU + MAIN + RAM`) và kịch bản demo của tính năng **Nâng cấp PC (`FR-010 / BR-011`)**. | Khi code hoặc sửa module `upgrade` và `UpgradePage`. |
| [SYSTEM_RULES.md](../../SYSTEM_RULES.md) | Nắm đặc tả thuật toán lõi: **10 luật `R1–R10`**, `verificationStatus` (`VERIFIED` vs `PARTIAL`), công thức chấm điểm `[0, 100]`, **Two-Phase Solver**, 3 mã lỗi Solver + Trade-offs và giới hạn vòng lặp Agent. | Khi code/sửa `CompatibilityEngine`, `ScoringEngine`, `OptimizationSolver`, `aiAssistant`. |

### B. Nhóm tài liệu Kiến trúc & Bản đồ Hệ thống
| File | Đọc để làm gì? | Khi nào cần đọc? |
| :--- | :--- | :--- |
| [AGENTS.md](../../AGENTS.md) | Nắm quy trình 5 bước làm việc, **6 Veto Rules** (cấm chọc nội bộ module khác, cấm SQL JOIN chéo bảng, cấm rò Entity...) và danh sách UI surfaces. | **Bắt buộc đọc đầu tiên** trước khi AI Agent hoặc Dev sửa code. |
| [docs/ARCHITECTURE_MAP.md](../ARCHITECTURE_MAP.md) | Xem sơ đồ Mermaid về ranh giới 6 cụm module (`contracts/`), bảng nào thuộc module nào, 3 Sequence Diagrams luồng chạy chính và State Machine kết hợp (Build + Order + Agent). | Khi cần biết module A gọi module B qua đâu, hoặc kiểm tra chuyển tiếp trạng thái. |
| [docs/PROJECT_ARCHITECTURE.md](../PROJECT_ARCHITECTURE.md) | Xem tổng quan phân hạng Level 2, các Risk Gateways đang bật và bảng quyết định kiến trúc (`Adopt / Defer / Exclude`). | Khi cần hiểu lý do chọn kiến trúc Modular Monolith và điểm mở rộng tương lai. |
| [docs/project-blueprint.json](../project-blueprint.json) | Dữ liệu JSON gốc mô tả kiến trúc để sinh `AGENTS.md` và `architecture-blueprint.html`. | Khi thay đổi cấu trúc module lớn và cần sync lại blueprint. |
| [docs/architecture-blueprint.html](../architecture-blueprint.html) | Giao diện web trực quan hóa kiến trúc (mở bằng trình duyệt). | Khi cần xem sơ đồ kiến trúc dạng đồ họa tương tác. |
| [TECHNOLOGY_PROFILE.md](../../TECHNOLOGY_PROFILE.md) | Xem sơ đồ 4 tầng công nghệ và State Machine vòng lặp của AI Agent. | Khi tìm hiểu tổng quan tầng AI Orchestrator. |

### C. Nhóm tài liệu Quy chuẩn Kỹ thuật (`docs/rules/`) — Tuân thủ khi viết code
| File | Đọc để tuân thủ điều gì? | Áp dụng cho ai? |
| :--- | :--- | :--- |
| [00-CORE_PRINCIPLES.md](../rules/00-CORE_PRINCIPLES.md) | Nguyên tắc kỹ nghệ nền tảng, phân cấp Level 1–4 và 4 Cổng chặn rủi ro. | Toàn bộ team. |
| [domains/backend-architecture.md](../rules/domains/backend-architecture.md) | Quy tắc 4 tầng (`Presentation → Application → Domain ← Infrastructure`), khóa ranh giới `contracts/`, cấm `JOIN` chéo module, quản trị `shared/`. | Dev Backend. |
| [domains/security-and-auth.md](../rules/domains/security-and-auth.md) | Quy tắc JWT/Session, chống IDOR/BOLA/BFLA (RBAC + ABAC), chống SSRF, ẩn bí mật trong log (Auto-Redaction) và Audit Log. | Dev Backend (đặc biệt Auth, Commerce, Admin). |
| [domains/ai-and-resilience.md](../rules/domains/ai-and-resilience.md) | Guardrails cho AI/LLM (Input Rails, Output Rails 2 lớp, Least Privilege Tooling, Human-in-the-Loop, Safe Fallback) và Timeout/Retry API ngoài. | Dev module `aiAssistant`, `spec-extractor`, `sepay`. |
| [domains/frontend-architecture.md](../rules/domains/frontend-architecture.md) | Chiều phụ thuộc `shared → features → app` (cấm import chéo giữa các feature), phân 4 tầng State, xử lý đủ 7 trạng thái UI và **cấm lộ mã nội bộ (`R1–R10`, `NLP`...) lên giao diện**. | Dev Frontend. |
| [domains/testing-and-quality.md](../rules/domains/testing-and-quality.md) | Chiến lược viết test theo rủi ro (không viết test sáo rỗng), phân biệt Stub/Mock/Fake và tiêu chuẩn Real Integration Test. | Toàn bộ team khi viết test. |
| [domains/devops-deployment.md](../rules/domains/devops-deployment.md) | Quy chuẩn Docker multi-stage non-root, không dùng `:latest`, quét lỗ hổng và migration an toàn. | Khi sửa `Dockerfile`, `docker-compose.yml` hoặc CI/CD. |
| [profiles/backend-node-ts.md](../rules/profiles/backend-node-ts.md) | Quy ước code TypeScript/Express/Zod `.strict()`/Prisma/Pino/Vitest cụ thể. | Dev Backend. |
| [profiles/frontend-react-ts.md](../rules/profiles/frontend-react-ts.md) | Quy ước code React 19/Vite/Tailwind/`shadcn/ui`/TanStack Query/Zustand cụ thể. | Dev Frontend. |
| [profiles/devops-docker-k8s.md](../rules/profiles/devops-docker-k8s.md) | Chuẩn đóng gói Docker & lộ trình nâng cấp Kubernetes/Observability. | DevOps / Triển khai. |

---

## 3. Lưu ý quan trọng tránh đọc nhầm phiên bản cũ
* **Nguồn chuẩn ưu tiên khi có khác biệt:** Luôn ưu tiên [docs/BUSINESS_MODULES.md](../BUSINESS_MODULES.md), [module2-engineering-spec.md](./module2-engineering-spec.md), [SYSTEM_RULES.md](../../SYSTEM_RULES.md), [docs/ARCHITECTURE_MAP.md](../ARCHITECTURE_MAP.md) và [docs/PC_UPGRADE_CONTRACT.md](../PC_UPGRADE_CONTRACT.md) (đã cập nhật đủ **3 tầng linh kiện**, **10 luật `R1–R10`**, nhánh **`iGPU`**, **6 trạng thái đơn hàng** và **Nâng cấp PC**).
* Một số file đời đầu như [TECHNOLOGY_PROFILE.md](../../TECHNOLOGY_PROFILE.md) hoặc ghi chú đầu file [docs/PROJECT_ARCHITECTURE.md](../PROJECT_ARCHITECTURE.md) vẫn còn nhắc `R1–R7` hoặc cấu trúc `.js` cũ — khi code thực tế hãy theo **TypeScript trong `backend/` và `frontend/`** cùng bộ tài liệu chuẩn nêu trên.
