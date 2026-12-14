# CORE ENGINEERING PRINCIPLES (UNIVERSAL CONSTITUTION)

> **Status:** Active Core Constitution (V3.0.0 — Modular Pack Architecture)  
> **Scope:** Universal (100% dự án: Backend, Frontend, Mobile, Desktop, CLI, AI, Embedded)  
> **Usage:** **LUÔN NẠP** file này cho mọi dự án & AI Agent, sau đó chỉ nạp thêm các pack phù hợp trong `docs/domains/` để tối ưu context (Progressive Disclosure).

---

## 🗺️ Modular Pack Router (Nạp Đúng Thứ Cần Dùng)

| Pack | Đường dẫn | Khi nào nạp? | Các Mục |
| :--- | :--- | :--- | :---: |
| 🔒 **Core (File này)** | [00-CORE_PRINCIPLES.md](./00-CORE_PRINCIPLES.md) | **Mọi dự án (Bắt buộc)** | 0–2, 33–36 |
| 🏛️ **Backend Architecture** | [domains/backend-architecture.md](./domains/backend-architecture.md) | Dự án có Backend / API / DB / Modular Monolith | 3–13, 16–17, 21, 24–27 |
| 🛡️ **Security & Auth** | [domains/security-and-auth.md](./domains/security-and-auth.md) | Dự án có người dùng, PII/tài chính hoặc kết nối mạng | 18–20, 22–23 |
| ⚙️ **Rule Engine** | [domains/rule-engine.md](./domains/rule-engine.md) | *Conditional:* Chỉ khi có tập luật động phức tạp | 14–15 |
| 🤖 **AI & External Resilience** | [domains/ai-and-resilience.md](./domains/ai-and-resilience.md) | *Conditional:* Khi gọi API ngoài trọng yếu hoặc AI/LLM/Agent | 28 |
| 🧪 **Testing & Quality** | [domains/testing-and-quality.md](./domains/testing-and-quality.md) | Thiết lập Test Suite, CI/CD & quản trị nhóm | 29–32 |
| 🎨 **Frontend Architecture** | [domains/frontend-architecture.md](./domains/frontend-architecture.md) | Dự án có giao diện Web / SPA / SSR | F1–F8 |
| 🚀 **DevOps & Deployment** | [domains/devops-deployment.md](./domains/devops-deployment.md) | Đóng gói, CI/CD Supply Chain, Zero-Downtime DB, OTel, DR | D1–D7 |
| 🌐 **Distributed Microservices** | [domains/distributed-microservices.md](./domains/distributed-microservices.md) | *Conditional Level 3–4 Only:* Khi chạm Evolution Trigger §0.5 | M1–M6 |
| 📜 **Event Sourcing & Full CQRS** | [domains/event-sourcing-cqrs.md](./domains/event-sourcing-cqrs.md) | *Conditional Per-Aggregate:* Audit Trail bất biến / Time-Travel | E1–E6 |
| 🌊 **Data & Streaming** | [domains/data-streaming-architecture.md](./domains/data-streaming-architecture.md) | *Conditional Data Platform:* Lakehouse, CDC, Streaming, FinOps | DA1–DA6 |
| 📱 **Local-First & Mobile** | [domains/local-first-mobile.md](./domains/local-first-mobile.md) | *Conditional Mobile/Offline:* iOS/Android hoặc Web Offline-First | L1–L6 |
| ⚡ **Serverless & Edge** | [domains/serverless-edge.md](./domains/serverless-edge.md) | *Conditional Serverless/Edge:* FaaS, Edge Isolates, Durable Steps | S1–S6 |

---

## 0. Project Complexity Assessment & Tailoring Framework

Áp dụng **Kiến trúc Hướng Rủi ro (Risk-Based Architecture)** để vừa chống *Over-engineering* (dự án nhỏ không gánh cơ chế phân tán), vừa chống *Under-engineering* (dự án nhỏ nhưng đụng tiền/PII/tải đột biến vẫn phải kích hoạt rào chắn an toàn).

### 0.1. Bảng Tra Nhanh 4 Cấp Độ Trong 30 Giây (The 30-Second Quick Classification)

| Cấp độ | Phạm vi Nghiệp vụ | Quy mô Tải & Dữ liệu | Tích hợp Ngoài | Đội ngũ | Định hướng Kiến trúc Mục tiêu |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Level 1: Low** | CRUD phẳng, luồng đơn tuyến, ít ràng buộc chéo. | `< 1K` DAU, `< 50` CCU, `< 1 GB`, `< 10` TPS. | 0–1 API đơn giản (Email/SMS). | 1–3 devs | **Pragmatic Monolith (Transaction Script):** Tối ưu tốc độ bàn giao; cho phép lược bỏ Repository/UoW độc lập. |
| **Level 2: Moderate** | Nhiều thực thể liên kết, State Machine 3–5 bước, RBAC. | `1K–50K` DAU, `50–500` CCU, `1–100 GB`. | 2–4 dịch vụ (Payment, OAuth, Storage), Webhook cơ bản. | 4–10 devs | **Standard Modular Monolith / Clean Layers:** Phân tách 4 tầng logic, cô lập Domain, Unit Test nghiệp vụ lõi. |
| **Level 3: High** | Nghiệp vụ phức tạp, phụ thuộc chéo, Audit Trail nghiêm ngặt. | `50K–500K` DAU, `500–5K` CCU, `100 GB–10 TB`, `100–1K` TPS. | 5+ dịch vụ, Webhook HMAC, đồng bộ 2 chiều, Idempotency. | 10–30 devs | **Advanced Modular Monolith (Vertical Slices):** Khóa ranh giới qua `contracts/`, ACID Unit of Work, Concurrency Control, Worker Queue. |
| **Level 4: Very High** | Phân tán quy mô lớn, tuân thủ pháp lý khắt khe, SLA 99.99%. | `> 500K` DAU, `> 5K` CCU, `> 10 TB`, `> 1K` TPS. | Đa giao thức (RPC, Broker), tích hợp Core Legacy/Ngân hàng. | > 30 devs | **Distributed Autonomous Services / EDA:** Polyglot persistence, Transactional Outbox, Saga (khi đa DB), Zero-Trust perimeters. |

> 💡 **2 Nguyên lý Thực chiến:**
> 1. **Tải động (CCU/TPS) quyết định Kiến trúc, không phải Tổng tài khoản:** 20.000 user đọc tin dàn trải là Level 1; nhưng 2.000 user cùng tranh chấp 1 slot flash sale/đăng ký tín chỉ trong 1 giây là **Level 3 về Concurrency**.
> 2. **Level 3 KHÔNG đồng nghĩa ép buộc Microservices:** Modular Monolith khóa ranh giới bằng `contracts/` vừa giữ trọn vẹn ACID cục bộ vừa phục vụ hàng chục nghìn CCU mà không gánh chi phí vận hành phân tán.

### 0.2. Cổng Chặn Rủi Ro Cục Bộ (Risk Override Gateways — Veto Rules)

Dù dự án nằm ở Level thấp, hệ thống **BẮT BUỘC KÍCH HOẠT CỤC BỘ** các tiêu chuẩn cao hơn ngay khi chạm một trong 4 ngưỡng sau:
* 🛡️ **Financial, PII & Sensitive Data Gateway (Xử lý tiền tệ, đơn hàng, dữ liệu cá nhân/nhạy cảm):**
  1. **Mục 17:** Bắt buộc **Strict ACID Transaction** cho toàn bộ thao tác tài chính và cập nhật trọng yếu.
  2. **Mục 19–20:** Bắt buộc **Resource-level Authorization (ABAC / Ownership Check)** chống IDOR; mã hóa dữ liệu nhạy cảm khi lưu trữ (**Encryption at Rest**) và quản lý bí mật qua **Secret Management**.
  3. **Mục 22:** Bắt buộc **Immutable Audit Trail** đủ 6 trường (`Actor`, `Action`, `Resource`, `Timestamp`, `Result`, `Context`); cấm ghi PII/Token vào log.
* ⚡ **High Concurrency & Shared-State Gateway (`CCU >= 500` hoặc `TPS >= 100` trên tài nguyên chia sẻ):**
  1. **Mục 17:** Bắt buộc **Connection Pooling** và **Concurrency Control** (Atomic Conditional Update / Optimistic hoặc Pessimistic Locking) chống Race Condition.
  2. **Mục 11 & 16:** Bắt buộc **Strict Pagination & Indexing** chống OOM.
  3. **Mục 7.6:** Bắt buộc **Async Queue / Worker** để san phẳng đỉnh tải khi TPS vượt ngưỡng chịu tải tức thì của DB.
* 🔗 **Critical Integration & Webhook Gateway (Cổng thanh toán / đối tác trọng yếu):**
  1. **Mục 24 & 26:** Bắt buộc xác thực chữ ký **HMAC Signature** cho mọi Webhook đầu vào.
  2. **Mục 17:** Bắt buộc kiểm tra **Idempotency Key** bền vững để chống xử lý trùng lặp khi đối tác retry.
* 🤖 **AI / LLM Capability Gateway (Dự án có tích hợp AI/LLM):**
  * Tự động kích hoạt **Mục 28** (Adapter cô lập SDK, Structured Output Validation, Resilience Policy & Safe Fallback) bất kể Level nào.

### 0.3. Trạng Thái Tuân Thủ (Goal-Oriented Compliance Stances)

* 🔴 **Mandatory:** Bắt buộc đạt mục tiêu kiến trúc; không thể bỏ qua.
* 🟡 **Recommended:** Mẫu kiến trúc chuẩn mặc định; nếu chọn phương án thay thế phải lập **ADR** (Mục 35).
* 🟢 **Conditional:** Chỉ kích hoạt khi dự án phát sinh đúng năng lực hoặc rủi ro tương ứng (Trigger-based).
* ⚪ **N/A:** Không áp dụng khi hệ thống không có thuộc tính kỹ thuật liên quan (vd: Monolith → N/A với Saga).

### 0.4. Ma Trận Tuân Thủ 36 Mục (Tech-Agnostic Compliance Matrix)

*(Ánh xạ thư viện và công cụ cụ thể cho từng Level nằm độc quyền tại `02-TECHNOLOGY_PROFILE.md` và `docs/profiles/<stack>.md`.)*

| Nhóm Quy tắc | Mục | Level 1 | Level 2 | Level 3 | Level 4 | Mục tiêu Kiến trúc Chuẩn (Tech-Agnostic) |
| :--- | :--- | :---: | :---: | :---: | :---: | :--- |
| **Bất biến (Non-negotiables)** | 1, 2, 6, 8, 9, 20, 21, 23 | 🔴 | 🔴 | 🔴 | 🔴 | SoC, Inward DIP, Server-side Validation, Zero Hardcoded Secret, Standard Error Contract |
| **Clean Layering & Boundaries** | 3, 4, 5, 11, 12, 13 | 🟢 Giản lược | 🔴 4 Tầng | 🔴 Modular Monolith | 🔴 Cách ly tuyệt đối | Protocol Adaptation (DTO), Framework-agnostic Domain, Khóa ranh giới `contracts/` |
| **Rule Engine Architecture** | 14, 15 | 🟢 | 🟢 | 🟢 | 🟢 | **Conditional mọi Level:** Chỉ kích hoạt khi nghiệp vụ có tập luật động phức tạp cần tách khỏi code tĩnh |
| **Persistence & Transactions** | 16, 17 | 🟢 Gọi ORM trực tiếp | 🟡 Repo Port | 🔴 Repo + ACID UoW | 🔴 Strict Isolation | Repository Abstraction, Unit of Work, Atomic Transaction Boundary |
| **Concurrency & Locking** | 17 | ⚪ N/A | 🟢 Khi có tranh chấp | 🔴 | 🔴 | Atomic Conditional Update / Optimistic hoặc Pessimistic Locking cho Shared State |
| **Distributed Transactions** | 17 | ⚪ N/A | ⚪ N/A | ⚪ N/A | 🟢 Khi đa DB | Saga + Compensating Action (chỉ khi vượt ranh giới 1 ACID DB) |
| **Event-Driven & Outbox** | 7.6 | ⚪ N/A | 🟢 Background Job | 🟢 Queue/Worker | 🟢 Khi Dual-write | Transactional Outbox, Idempotent Consumer, Retry Backoff & DLQ |
| **Security, Auth & Audit** | 18, 19, 22 | 🟢 Cơ bản | 🔴 RBAC + Audit chính | 🔴 ABAC + Full Audit | 🔴 Zero-Trust | Token/Session Lifecycle, Resource AuthZ (chống IDOR), Immutable Audit Log |
| **Contracts & Test Doubles** | 24, 25, 26, 30 | 🟢 API cơ bản | 🔴 Module Contract | 🔴 Strict Contract | 🔴 Auto Contract Test | Explicit Public Interfaces, Schema Evolution & Backward Compatibility |
| **Testing & Quality Gates** | 29, 34 | 🟢 Core & Happy Path | 🔴 Unit + API Test | 🔴 Risk-based Pyramid | 🔴 + Resilience/Chaos | Risk-based Testing, Boundary Cases, Test Isolation (không chạy theo con số cứng) |
| **External & AI Resilience** | 28 | 🟢 Nếu có | 🟢 Nếu có | 🔴 Nếu có | 🔴 Nếu có | Port/Adapter, Timeout/Retry/Circuit Breaker phù hợp tác vụ, Structured Output Verification |
| **Governance & Traceability** | 31, 32, 33, 35, 36 | 🟢 Nhẹ | 🔴 Bộ 3 file chuẩn | 🔴 Module Owner | 🔴 ADR & Arch Linter | Requirements Traceability (`FR->BR->IMP->TC`), Evidence-based Compliance, ADR |

### 0.5. Điểm Kích Hoạt Tiến Hóa Kiến Trúc (Evolution Triggers)

1. **Trigger Luật động:** Quy tắc nghiệp vụ biến đổi liên tục, cần cấu hình/giải thích kết quả độc lập → Kích hoạt **Rule Engine (Mục 14–15)**.
2. **Trigger Xung đột Ghi:** Xuất hiện Race Condition / Lost Update → Kích hoạt **Concurrency Control (Mục 17)**.
3. **Trigger Hiệu năng & Tải:** Độ trễ tăng đột biến do xử lý đồng bộ hoặc nghẽn DB → Kích hoạt **Async Queue & Caching**.
4. **Trigger Quy mô Nhóm:** Đội ngũ $> 3$ người hoặc xung đột sửa chéo nghiệp vụ → Nâng lên **Modular Monolith & `contracts/` (Mục 4)**.

---

## 1. Purpose & Scope (Mục đích, Phạm vi & Quản trị Tài liệu)

File này là **Hiến pháp Kỹ thuật (Technical Constitution)** định nghĩa bộ quy chuẩn bất biến, độc lập công nghệ và độc lập nghiệp vụ cho toàn bộ dự án phần mềm.

### 1.1. Độc Lập Công Nghệ & Phân Cấp 4 Nấc Kỹ Nghệ (Technology Independence)

* **Được phép (Technology Reference):** Nhắc đến khái niệm/giao thức trừu tượng (*HTTP, REST, Database, Message Queue, ORM, Cache*) để định rõ ngữ cảnh và ranh giới.
* **Nghiêm cấm (Technology Dependency):** Cấm đưa cú pháp thư viện, tên framework/driver cụ thể hoặc tham số vận hành cố định vào các quy tắc bắt buộc của file này. Toàn bộ lựa chọn công nghệ nằm tại `02-TECHNOLOGY_PROFILE.md` và `docs/profiles/<stack>.md`.

| Nấc Kỹ nghệ | Bản chất | Nguồn Chân lý (SSOT) |
| :--- | :--- | :--- |
| 🎯 **Standard** | Mục tiêu chất lượng/an toàn bắt buộc (vd: dữ liệu tài chính phải đảm bảo ACID). | `01-SYSTEM_RULES.md` |
| 🏛️ **Principle** | Định hướng thiết kế trừu tượng (SoC, SRP, DIP, Explicit Contracts). | `01-SYSTEM_RULES.md` |
| ⚖️ **Rule** | Ràng buộc đo lường/kiểm chứng được (`REQ-*` theo chuẩn RFC 2119). | `01-SYSTEM_RULES.md` |
| 📘 **Guideline** | Thư viện, cú pháp, cấu trúc thư mục, cấu hình linter theo từng stack. | `02-TECHNOLOGY_PROFILE.md` / `docs/profiles/<stack>.md` |

### 1.2. Độc Lập Nghiệp Vụ & Phép Thử Đổi Ngành (Business Independence)

* **Phép thử Đổi Ngành (Industry-Swap Litmus Test):** Thử đổi đề tài từ Thương mại điện tử sang Y tế hoặc Ngân hàng. Nếu quy tắc trở nên vô nghĩa → đó là **Business Rule** (thuộc `03-BUSINESS_MODULES.md`). Nếu vẫn đúng 100% → đó là **Design Principle / System Rule** (thuộc file này).
* **Ví dụ minh họa (Non-normative Examples):** Các ví dụ như `Order`, `StudentEnrollment`, `PCBuild` trong file này chỉ mang tính minh họa trực quan, **không phải** quy tắc ràng buộc nghiệp vụ.
* **Ràng buộc kỹ thuật đặc thù theo module** (vd: PCI-DSS cho thanh toán, GPU pipeline cho AI Vision) phải ghi trong đặc tả module tại `03-BUSINESS_MODULES.md` kèm **ADR**, không nhồi vào quy chuẩn toàn cục.

### 1.3. Phạm Vi Áp Dụng & 5 Thao Tác May Đo (Capability-Based Tailoring)

* 🌐 **Universal Rules (100% phần mềm — Web, Mobile, Desktop, CLI, Embedded):** SoC, SRP, Encapsulation, Testability, Validation Authority, Zero Hardcoded Secrets, Standardized Error Handling.
* ⚙️ **Capability-Scoped Rules (Chỉ kích hoạt khi có năng lực tương ứng):** HTTP/Network API → Router/Controller; Database Persistence → Repository/Transaction; Async Messaging → Queue/Outbox/DLQ; AI/LLM → AI Guardrails.

| Thao tác May đo | Ý nghĩa | Thẩm quyền |
| :--- | :--- | :--- |
| 🟢 **Adopt** | Áp dụng nguyên trạng quy tắc vào dự án. | Mặc định |
| 🟡 **Adapt** | Giữ tinh thần quy tắc, điều chỉnh hình thức theo loại ứng dụng (vd: Mobile/CLI). | Tech Lead |
| 🟠 **Replace** | Thay bằng cơ chế tương đương phù hợp môi trường thực thi. | Tech Lead + **ADR** |
| ⚪ **Exclude (N/A)** | Loại bỏ vì hệ thống không có năng lực kỹ thuật tương ứng. | Developer (theo bảng năng lực) |
| 🔴 **Add** | Bổ sung quy tắc đặc thù ngoài bộ khung chung. | Architect + **ADR** |

### 1.4. Thứ Bậc Thẩm Quyền & Chính Sách Công Nghệ (SSOT Governance)

$$\text{Tầng 1: } \mathbf{01\text{-}SYSTEM\_RULES.md} \;\;>\;\; \text{Tầng 2: } \mathbf{03\text{-}BUSINESS\_MODULES.md} \;\;>\;\; \text{Tầng 3: } \mathbf{02\text{-}TECHNOLOGY\_PROFILE.md\ /\ profiles/}$$

* **Quyền Phủ Quyết (Veto Power):** Tầng 1 nắm quyền cao nhất về sàn an toàn và toàn vẹn; yêu cầu nghiệp vụ (Tầng 2) hay lựa chọn công nghệ (Tầng 3) không bao giờ được phá vỡ sàn cứng của Tầng 1.
* **Chính sách Công nghệ (Golden Path):** Dùng đúng stack trong `02-TECHNOLOGY_PROFILE.md` / `docs/profiles/<stack>.md` thì mặc nhiên hợp chuẩn. Dùng công nghệ ngoài Golden Path phải vượt qua Sàn Cứng (Mục 0.2), bọc qua Adapter nếu xâm lấn Domain, và ghi nhận bằng **ADR**.
* **Phân định Hiến pháp ≠ Bản vẽ Dự án:** `01-SYSTEM_RULES.md` chỉ chứa quy chuẩn tái sử dụng đa dự án; sơ đồ triển khai và luồng cụ thể của từng ứng dụng lưu tại `docs/ARCHITECTURE.md`; mọi thay đổi kiến trúc phải commit cùng mã nguồn (Docs-as-Code) và cập nhật `scripts.md`.

---

## 2. Core Architecture Principles (Hiến Chương Nguyên Tắc Cốt Lõi)

> [!NOTE]
> **Single Home Rule:** Mục 2 chỉ định nghĩa **tinh thần cốt lõi, ranh giới chống cực đoan và dấu hiệu vi phạm** của 8 nguyên tắc nền tảng. Chi tiết triển khai, sơ đồ và mã quy chuẩn (`REQ-*`) nằm độc quyền tại từng "nhà chính" được dẫn link bên dưới.

| # | Nguyên tắc Cốt lõi | Bản chất & Điều khoản Chống Cực Đoan | Dấu hiệu Vi phạm (Red Flags) | Nhà chính (Single Home) |
| :--- | :--- | :--- | :--- | :--- |
| **2.1** | **Separation of Concerns (SoC)** | Tách các mối quan tâm khác nhau linh hoạt theo quy mô (**Hàm → Class → Module → Layer**). *Chống Over-engineering:* không đẻ thêm class/layer nếu không giúp cô lập thay đổi hoặc tăng testability. | Một hàm/class vừa parse HTTP, vừa tính nghiệp vụ, vừa chạy SQL, vừa gửi email; sửa UI phải đụng code nghiệp vụ. | [Mục 3](./domains/backend-architecture.md#3-system-architecture-model), [Mục 5](./domains/backend-architecture.md#5-layer-responsibilities--boundaries-trách-nhiệm--ranh-giới-các-tầng) |
| **2.2** | **Single Responsibility (SRP)** | Mỗi đơn vị mã chỉ phục vụ **một phạm vi trách nhiệm thống nhất** (cùng Actor / lý do thay đổi). *Chống Class Explosion:* một Service có nhiều method cùng vòng đời thực thể là hợp lệ; cấm tách file chỉ để code ngắn. | Class `GodService` ôm nhiều miền không liên quan; hoặc ngược lại đẻ hàng chục class 1 dòng passthrough vô nghĩa. | [Mục 5](./domains/backend-architecture.md#5-layer-responsibilities--boundaries-trách-nhiệm--ranh-giới-các-tầng) |
| **2.3** | **High Cohesion & Low Coupling** | **High Cohesion:** gom theo năng lực nghiệp vụ & quyền sở hữu dữ liệu chung. **Low Coupling:** giao tiếp liên module qua `contracts/`, cấm chọc nội bộ, cấm ghi chung bảng DB của module khác, cấm circular dependency và control flag. *Chống cực đoan:* Coupling thấp ≠ Coupling bằng 0. | Import trực tiếp Repository/Entity của module khác; sửa module A làm vỡ module B; xuất hiện túi rác `CommonUtils`. | [Mục 4](./domains/backend-architecture.md#4-module-architecture--project-skeleton-ranh-giới-module--đóng-gói), [Mục 6](./domains/backend-architecture.md#6-dependency-rules--model-boundary-management) |
| **2.4** | **Inward Dependency (DIP)** | Phụ thuộc mã nguồn (compile-time import) luôn hướng vào lõi: `Presentation -> Application -> Domain <- Infrastructure`. Tầng trong sở hữu Interface (Port), tầng ngoài cài đặt Adapter. **Lưu ý:** Dùng DI (tiêm class cụ thể) ≠ tuân thủ DIP. | Domain/Use Case import trực tiếp ORM, HTTP framework hoặc SDK đối tác; nhầm lẫn giữa Runtime Call với Source-code Dependency. | [Mục 3.2](./domains/backend-architecture.md#32-mô-hình-4-tầng-logic-nội-bộ--ba-góc-nhìn-sơ-đồ-chuẩn), [Mục 6](./domains/backend-architecture.md#6-dependency-rules--model-boundary-management) |
| **2.5** | **Explicit Contracts** | Mọi giao tiếp qua ranh giới độc lập (API, Module, Data, Event, Error) phải có hợp đồng tường minh về input, output, error code và chính sách tương thích ngược (Breaking Change phải tăng version). *Chống cực đoan:* 2 class trong cùng module được gọi trực tiếp. | Đổi tên/ngữ nghĩa trường dữ liệu âm thầm làm sập đối tác; trả chuỗi lỗi tự do thay vì Error Code định danh. | [Mục 24–26](./domains/backend-architecture.md#24-api-contract-rules-capability-scoped-network-api--webhooks) |
| **2.6** | **Business Logic Isolation** | Phân định 3 tầng logic: **Business Logic** (bất biến, tính toán tiền/quy tắc → Domain), **Application Logic** (điều phối thứ tự bước & transaction → Use Case), **Infrastructure Logic** (SQL/HTTP/SDK). Tính toán nghiệp vụ ≠ Formatting hiển thị. Đảm bảo nhất quán đa kênh (API, Job, CLI). | Logic tính chiết khấu/chuyển trạng thái bị viết rải rác ở Controller, Frontend hoặc SQL Trigger; kết quả khác nhau giữa API và Cron Job. | [Mục 5.4](./domains/backend-architecture.md#54-ranh-giới-chuyên-sâu-application-vs-domain--liên-kết-nhà-chính), Mục 12, 13 |
| **2.7** | **Validation Authority** | Phòng thủ đa lớp độc lập (Client UX → Input Boundary → AuthZ Guard → Domain Invariants → DB Constraints). **Nguyên tắc thép:** Đúng schema ≠ Có quyền; Có quyền Admin ≠ Được phá vỡ Domain Invariant; DB Constraint là chốt chặn cuối chống Race Condition. | Tin tưởng dữ liệu từ Frontend; nhét kiểm tra quyền sở hữu (IDOR) vào Schema Validator; bỏ trống `UNIQUE`/Invariant vì nghĩ Controller đã check. | [Mục 9](./domains/backend-architecture.md#9-validation-rules-categorization--placement-methodology), [Mục 10.2](./domains/backend-architecture.md#102-phân-định-ranh-giới-7-mối-quan-tâm-cắt-ngang-thường-gặp) |
| **2.8** | **External Service Abstraction** | Tầng trong định nghĩa Port theo nhu cầu nghiệp vụ, **không mirror SDK ngoài**. Infrastructure Adapter bọc Mapping Request/Response/Error/Auth và **cấm rò rỉ SDK Object** vào Domain/Use Case. *Chống Over-abstraction:* dịch vụ đơn giản, ít đổi có thể giữ gọn; dịch vụ rủi ro cao (Thanh toán, AI, Identity) bắt buộc bọc Adapter ngay từ đầu. | Use Case nhận hoặc trả thẳng SDK object / response thô của nhà cung cấp; muốn viết Unit Test phải gọi mạng ra API thật. | [Mục 28](./domains/ai-and-resilience.md#28-external-services--ai-capability-framework-capability-scoped-integrations--aillm) |
| **2.9** | **Reuse-Before-Write & Minimalism** | Trước khi viết logic mới hoặc thêm dependency, kiểm tra theo thứ tự: *Codebase hiện có → Stdlib/Platform → Dependency đã cài → Code tối thiểu*. Cấm cài thêm package cho vài dòng code; không cắt validation/security/error handling để lấy code ngắn. | Tự code lại helper đã có trong repo hoặc cài thư viện ngoài chỉ để xử lý vài dòng utility. | [Mục 4.3](./domains/backend-architecture.md#43-quản-trị-shared-chống-bãi-rác-dùng-chung) |

---

## 33. Requirements Traceability & Development Lifecycle *(Universal)*

### 33.1. Chuỗi Truy Xuất Nguồn Gốc 5 Mắt Xích (Bidirectional Traceability)
$$\mathbf{FR\text{-}xxx} \text{ (Requirement)} \longrightarrow \mathbf{BR\text{-}xxx} \text{ (Business Rule)} \longrightarrow \mathbf{DES\text{-}xxx} \text{ (Design/Contract)} \longrightarrow \mathbf{IMP\text{-}xxx} \text{ (Code)} \longrightarrow \mathbf{TC\text{-}xxx} \text{ (Test)}$$
* **Forward Traceability (Xuôi):** Bảo đảm 100% yêu cầu và quy tắc nghiệp vụ đều được triển khai và có bài test kiểm chứng (chống sót tính năng/quên test).
* **Backward Traceability (Ngược):** Bảo đảm mọi class/Use Case/Rule tồn tại đều có lý do nghiệp vụ rõ ràng (chống mã rác và Gold-plating).
* **May đo hình thức theo quy mô:** Level 1–2 dùng **In-code Traceability** nhẹ nhàng (`// Implements: BR-001` trong code và tiêu đề test); Level 3–4 bổ sung **Living Traceability Matrix** trong tài liệu dự án.

### 33.2. Vòng Đời Phát Triển Lặp (Iterative Lifecycle & Dev vs Release)
* **Không tuyến tính cứng nhắc:** Phát triển tính năng là vòng lặp có kiểm soát (*Clarify → Design/Contract → Implement → Test/Review → Refine*); khi phát hiện yêu cầu mơ hồ hoặc thiết kế vênh trong lúc code, bắt buộc quay lại cập nhật đặc tả/Contract trước khi đi tiếp.
* **Tách Feature Development khỏi Release/Ops:** Ngoài bước viết code & test, quy trình đưa tính năng lên vận hành phải bao gồm Code Review, quét bảo mật, kiểm thử Migration dữ liệu, triển khai thử nghiệm (Staging/Canary) và theo dõi sau phát hành (Post-release Monitoring).
* **`REQ-GOV-01` (MUST):** Duy trì truy xuất 2 chiều (`FR ↔ BR ↔ IMP ↔ TC`) theo hình thức phù hợp cấp độ dự án và đồng bộ tài liệu/Contract cùng Pull Request mã nguồn (Docs-as-Code).

---

## 34. Definition of Done (DoD — Tiêu Chí Hoàn Thành Động Theo Level & Năng Lực)

Một tính năng chỉ được xem là **DONE** khi thỏa mãn đầy đủ các cổng chất lượng khách quan tương ứng với bản quy tắc đã may đo của dự án (không áp đặt điều kiện không tồn tại như *Rule Engine test* cho dự án không có Rule Engine):
1. [ ] **Kiến trúc & Ranh giới:** Tuân thủ Layer Responsibilities, Inward DIP và Module Boundaries; pass Architecture Linter trên CI (Level 3–4).
2. [ ] **Bảo mật & Dữ liệu (Server-side):** Đủ Input Validation (Allow-list), Authorization (Endpoint + Resource IDOR), không rò rỉ Secret/PII trong code và Log; pass SCA/SAST & Secret-scanning trên CI.
3. [ ] **Hợp đồng & Truy xuất:** Đã cập nhật API/Module/Data Contract (pass Breaking-Change Check nếu Level 2–4) và gắn mã truy xuất `BR-xxx` vào mã nguồn & bài test.
4. [ ] **Kiểm thử Hướng Rủi Ro:** Pass đầy đủ Unit/Integration/Contract Test theo mức độ rủi ro (bao gồm negative/boundary cases); *(nếu có Rule Engine)* pass Table Linting & Fixture Tests; *(nếu có AI)* pass Eval & Red-Teaming.
5. [ ] **Vận hành (Level 2–4):** Migration chạy sạch (có kế hoạch rollback), có Structured Log / Metric / Audit Trail (nếu chạm Gateway Financial/PII) và đạt Graceful Shutdown.

* **`REQ-GOV-02` (MUST):** Mọi tiêu chí trong Definition of Done phải kiểm chứng được một cách khách quan bằng bằng chứng kỹ thuật (CI pass, test report, PR review), không đánh giá cảm tính.

---

## 35. Architecture Exceptions & ADR Governance *(Quản Trị Ngoại Lệ)*

### 35.1. Cấu Trúc Chuẩn 6 Phần Của Một ADR
Mọi quyết định kiến trúc trọng yếu hoặc ngoại lệ vi phạm quy tắc chung bắt buộc ghi nhận thành file tại `docs/04-ARCHITECTURE_DECISION_RECORDS/ADR-XXX-<slug>.md` khi hội đủ **3 điều kiện lọc ADR** (*khó đảo ngược + gây bất ngờ cho người đọc sau nếu thiếu ngữ cảnh + có trade-off thật sự*), gồm 6 phần:
1. **Context & Problem Statement** (Bối cảnh và bài toán cụ thể).
2. **Considered Options** (Tối thiểu 2 phương án được cân nhắc).
3. **Decision Outcome** (Phương án chọn + thao tác Tailoring: `Adapt / Replace / Add`).
4. **Rationale** (Lý do kỹ thuật thuyết phục).
5. **Consequences & Trade-offs** (Hệ quả, rủi ro phát sinh và biện pháp giảm thiểu).
6. **Status & Lifecycle** (`Proposed / Accepted / Deprecated / Superseded` + ngày hết hạn nếu là ngoại lệ tạm thời).

### 35.2. Phân Biệt Ngoại Lệ Tạm Thời vs Quyết Định Dài Hạn & Phân Cấp Phê Duyệt
* **Temporary Exception (Technical Debt có hạn trả):** Ngoại lệ ngắn hạn do áp lực tiến độ phải gắn **Expiry / Review Date**, ticket trả nợ kỹ thuật và marker `shortcut: <ceiling>, <trigger>` trong code nêu rõ ngưỡng trần + điều kiện nâng cấp (shortcut thiếu trigger `no-trigger` bị xem là nợ kỹ thuật rủi ro).
* **Long-Term Architecture Decision:** Quyết định đánh đổi dài hạn phù hợp đặc thù hệ thống (vd: dùng Reporting View chỉ đọc, hoặc chuyển sang Polyglot Service).
* **Phân cấp Phê duyệt theo Rủi ro:** Ngoại lệ cấu trúc code nhỏ → *Tech Lead*; ngoại lệ chạm **Sàn Cứng An Ninh / Toàn Vẹn Dữ Liệu / Cổng Rủi Ro (Mục 0.2)** → *Software Architect / Security Review* (mặc định từ chối nếu không có biện pháp bù trừ tương đương).
* **`REQ-GOV-03` (MUST):** Mọi vi phạm quy tắc `MUST` không có ADR được phê duyệt đều bị xem là lỗi nghiêm trọng (Block Release); mọi Temporary Exception bắt buộc có ngày hết hạn xử lý.

---

## 36. Architecture Compliance & Verification Methods *(Nghiệm Thu Bằng Bằng Chứng)*

Việc tuân thủ bộ Hiến pháp này không dựa trên lời hứa mà bắt buộc xác minh qua **6 Phương Thức Bằng Chứng Kỹ Thuật Khách Quan (Evidence-Based Compliance)**:

| # | Phương thức Nghiệm thu | Bằng chứng Khách quan Bắt buộc |
| :-: | :--- | :--- |
| **1** | 🔍 **Code Review** | PR checklist tách 2 trục độc lập (**Standards** vs **Spec**), truy vết caller ngoài phạm vi diff (kể cả lệch rule ở nhiều nơi), nêu rõ tải giả định (*assumed load*) và **Merge Danger** (`One-way / Two-way Door` + `Blast Radius`). |
| **2** | 🤖 **Static Analysis & Arch Linter** | CI Build Gate chặn tự động lỗi cơ học (import sai hướng DIP, Module Cycle, Breaking Contract Change; **Mechanical $\rightarrow$ Linter > Prose Rule**, áp Ratchet cho Legacy). |
| **3** | 🧪 **Automated Testing Evidence** | Báo cáo pass từ Unit, Real Integration, Contract Test, AuthZ Regression, Fault-Injection (Level 3–4) và AI Eval (nếu có AI). |
| **4** | 🛡️ **Security & Secrets Audit** | Kết quả sạch từ SCA (dependency CVE), SAST, Secret-scanning và kiểm tra cấu hình TLS / Log Redaction. |
| **5** | 📑 **Architecture Review** | Đối chiếu bản vẽ thực tế (`docs/ARCHITECTURE.md`) với mã nguồn triển khai trước mỗi Major Release. |
| **6** | 📝 **Exception ADR Verification** | Xuất trình mã ADR hợp lệ, còn hiệu lực và đã được phê duyệt cho mọi điểm may đo hoặc ngoại lệ. |

* **`REQ-GOV-04` (MUST):** Đánh giá tuân thủ kiến trúc phải dựa trên bằng chứng tự động và kiểm chứng được theo 6 phương thức trên, đối chiếu đúng trên bản quy tắc đã may đo của dự án.
