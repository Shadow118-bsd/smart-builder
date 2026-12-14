# DOMAIN PACK: BACKEND ARCHITECTURE, DATA & CONTRACTS

> **Base Constitution:** [00-CORE_PRINCIPLES.md](../00-CORE_PRINCIPLES.md)  
> **Scope:** Backend, API, Modular Monolith, Persistence, Concurrency, Contracts & State (Mục 3–13, 16–17, 21, 24–27)

---

## 3. System Architecture Model

### 3.1. Phân Định 5 Khối Khái Niệm Nền Tảng (Architectural Building Blocks)

| Khái niệm | Bản chất & Phạm vi | Lưu ý Ranh giới |
| :--- | :--- | :--- |
| **Layer (Tầng logic)** | Vùng trách nhiệm & quy tắc phụ thuộc theo chiều ngang (`Presentation`, `Application`, `Domain`, `Infrastructure`). | **Logical Layers ≠ Physical Directories:** không ép mọi dự án phải có đủ 4 thư mục vật lý. |
| **Component** | Đơn vị mã gắn kết thực hiện 1 nhiệm vụ rõ ràng qua interface (vd: `AuthComponent`, `PaymentAdapter`). | Nằm bên trong một hoặc nhiều Layer. |
| **Module** | Đơn vị phân rã theo chiều dọc (Vertical Slice) bao bọc trọn vẹn 1 miền nghiệp vụ (Bounded Context). | Sở hữu dữ liệu, domain rules và `contracts/` riêng. |
| **Service** | *In-process Service* (class logic nghiệp vụ) HOẶC *Out-of-process Service* (tiến trình mạng độc lập). | Phân biệt rõ để tránh nhầm class Service với Microservice. |
| **External System** | Tài nguyên ngoại cảnh ngoài mã nguồn (Database, Message Broker, Cloud/Third-party API). | **Không phải 1 tầng code nội bộ.** Ứng dụng chỉ sở hữu tầng `Infrastructure` làm cầu nối. |

### 3.2. Mô Hình 4 Tầng Logic Nội Bộ & Ba Góc Nhìn Sơ Đồ Chuẩn

> ⛔ **QUY TẮC VẼ SƠ ĐỒ:** Mọi sơ đồ kiến trúc bắt buộc phải ghi rõ đang mô tả góc nhìn nào (**Runtime Call Flow**, **Source-code Dependency**, hay **Data Flow**). Cấm vẽ mũi tên liên tầng chung chung không rõ ngữ nghĩa.

#### 🎯 Góc nhìn 1: Luồng Thực thi khi Chạy (Runtime Call Flow)
```
[Client / Trigger] ──> [Presentation: Controller/Subscriber] ──> [Application: Use Case]
                                                                       │
        ┌──────────────────────────────────────────────────────────────┘
        ▼
[Domain: Entity / Policy] ──(Use Case gọi Output Port)──> [Infrastructure: Repo / Adapter] ══(Network/Driver)══> [External Resources]
```

#### 🎯 Góc nhìn 2: Hướng Phụ thuộc Mã nguồn (Compile-Time Dependency — Inward DIP)
```
[Presentation Layer] ──depends on──> [Application Layer (Use Cases & Output Ports)] ──depends on──> [Domain Layer (Core Logic)]
                                                        ▲                                                   ▲
                                                        └────────── implements Port Interface ──────────────┴── [Infrastructure Layer]
```
* **Quy tắc Thép:** `Domain` nằm ở lõi trung tâm, không phụ thuộc bất kỳ tầng nào. `Infrastructure` trỏ ngược vào `Application / Domain` để cài đặt Interface (Ports).

#### 🎯 Góc nhìn 3: Luồng Chuyển đổi Dữ liệu qua Ranh giới (Data Flow)
```
[Raw Protocol Payload] ─(Validate)─> [Presentation DTO] ─(Map)─> [App Command/Query] ─> [Domain Entity] ─(Map)─> [Persistence Model] ─> [Storage Row]
```

### 3.3. Vị Trí Của Rule Engine & May Đo Phong Cách Kiến Trúc

* **Domain Model là chủ sở hữu nghiệp vụ lõi** (Invariants, Calculations, State Transitions). **Rule Engine** chỉ là một **cơ chế tùy chọn (Conditional Mechanism)** trực thuộc Domain (khi đánh giá luật lõi) hoặc Application (khi điều phối kịch bản) — **không phải** một tầng kiến trúc bắt buộc ngang hàng với Domain (chi tiết tại Mục 14–15).
* **May đo Phong cách Kiến trúc (Architecture Styles):**
  * **Level 1:** Pragmatic Monolith / Transaction Script (cho phép gộp Presentation + Application; lược bỏ Repository).
  * **Level 2–3:** Layered / Modular Monolith (khóa ranh giới bằng `contracts/`; giữ trọn ACID cục bộ).
  * **Level 4:** Distributed / Event-Driven Services (chỉ tách khi có nhu cầu scale/deploy độc lập thực sự; tuân thủ Mục 7.6 & Mục 17).
  * **Non-Web (Mobile/Desktop/CLI/Embedded):** Adapt 4 tầng logic sang hình thái tương ứng (vd: `UI -> ViewModel/Presentation -> Domain -> Data`) thông qua thao tác **Adapt** (Mục 1.3).

---

## 4. Module Architecture & Project Skeleton (Ranh Giới Module & Đóng Gói)

### 4.1. Cấu Trúc Khái Niệm Chuẩn (Conceptual Reference Layout: Package by Feature)

*(Đây là bản vẽ khái niệm trung lập công nghệ. Quy ước đặt tên file, đuôi mở rộng và cấu trúc package cụ thể theo từng ngôn ngữ/framework nằm tại `02-TECHNOLOGY_PROFILE.md` và `docs/profiles/<stack>.md`.)*

```text
<project-root>/
├── modules/                            # 📦 TỔ CHỨC THEO TÍNH NĂNG (Package by Feature)
│   └── <feature-name>/                 # Mỗi miền nghiệp vụ là 1 Bounded Context độc lập
│       ├── contracts/                  # 🌐 PUBLIC API DUY NHẤT (Service Ports, Contract DTOs, Public Events)
│       ├── presentation/               # 🔌 Giao tiếp biên (Controllers, API DTOs, Routes) [Optional cho Worker/CLI]
│       ├── application/                # 🎯 Use Cases, Outward Ports (Interfaces), Input/Output Commands
│       ├── domain/                     # 💎 Entities, Value Objects, Domain Exceptions, Domain Services
│       └── infrastructure/             # 🔌 Repo Implementations, Persistence Models, External Adapters, Mappers
├── shared/                             # 🛠️ DÙNG CHUNG CÓ KIỂM SOÁT (Xem 4.3)
│   ├── kernel/                         # Value Objects bất biến cấp hệ thống (Money, GenericId)
│   ├── utils/                          # Tiện ích kỹ thuật thuần túy (0% Business Logic)
│   ├── errors/                         # Base Exceptions & Standard Error Codes
│   └── infrastructure/                 # Hạ tầng dùng chung (DB Pool, Logger, EventBus)
└── <composition-root>                  # 🚀 Điểm khởi chạy & ráp nối Dependency Injection
```

* **Tailoring theo quy mô:** Level 1 được phép gom phẳng file nhưng vẫn giữ tách biệt theo feature; Worker/CLI/Cron bỏ thư mục `presentation/`; Level 2–4 bắt buộc bảo toàn ranh giới `contracts/` vs phần nội bộ (tên thư mục vật lý có thể Adapt theo stack).

### 4.2. Ranh Giới Đóng Gói: Public `contracts/` vs Private Internal

```
[MODULE A] ──> contracts/ (PUBLIC: Ports, DTOs, Events — 0% Implementation)
           └── presentation/, application/, domain/, infrastructure/ (PRIVATE)

[MODULE B] ❌ CẤM import nội bộ của Module A | ❌ CẤM query/JOIN trực tiếp bảng DB của Module A
           ✅ CHỈ ĐƯỢC gọi qua Module A `contracts/` hoặc lắng nghe Domain Event
```

* **Thư mục `contracts/`** chỉ chứa Interfaces (Ports), Contract DTOs và Public Events; **tuyệt đối không chứa implementation**.
* **Cấm Database Sharing:** Mỗi module sở hữu độc quyền các bảng dữ liệu của mình. Cấm module khác ghi chung bảng hoặc viết SQL `JOIN` xuyên ranh giới module.

### 4.3. Quản Trị `shared/` (Chống "Bãi Rác Dùng Chung")

Trước khi đưa một đoạn code vào `shared/`, bắt buộc vượt qua **4 câu hỏi sàng lọc**:
1. *Có chứa Business Logic hoặc chính sách kinh doanh không?* → **CÓ = CẤM VÀO `shared/`.**
2. *Các module có cùng ngữ nghĩa và cùng một lý do thay đổi không?* → **KHÔNG = Giữ riêng (tránh False DRY).**
3. *Có Owner và trách nhiệm rõ ràng không?* → **KHÔNG = Chưa được đưa vào.**
4. *Lợi ích tái sử dụng có vượt chi phí Coupling không?* → **KHÔNG = Giữ riêng.**

* ⛔ **Chiều phụ thuộc đáy:** `shared/` **TUYỆT ĐỐI CẤM** import ngược bất kỳ thứ gì từ `modules/`.

### 4.4. Giao Tiếp Liên Module & Ổn Định Hợp Đồng (Contract Stability)

* **2 Kênh hợp lệ:** *(1) Đồng bộ:* gọi Public Interface trong `contracts/` khi cần dữ liệu tức thời; *(2) Bất đồng bộ:* phát Domain Event ra Event Bus khi tiến trình không cần chờ đợi.
* **Ổn định ngữ nghĩa (Semantic Stability):** Chỉ thêm optional fields cho thay đổi non-breaking; cấm âm thầm đổi bản chất/đơn vị của trường cũ (vd: giá trước thuế → sau thuế); thay đổi phá vỡ phải gắn `@deprecated` và duy trì chu kỳ chuyển giao (chi tiết Versioning tại Mục 24–26).
* **Giải pháp Đọc & Báo cáo Liên Module (Cross-Module Read / Reporting):** Vì `REQ-MOD-03` cấm SQL `JOIN` chéo bảng DB của module khác, các màn hình Dashboard/Report tổng hợp dữ liệu đa module bắt buộc chọn 1 trong 3 chiến lược hợp lệ theo cấp độ:
  1. *In-memory Contract Aggregation (Level 2):* Application Service gọi `contracts/` của từng module liên quan rồi ghép dữ liệu trong bộ nhớ (bắt buộc batch theo danh sách ID để chống N+1 query).
  2. *Event-driven Read Model / Projection (Level 3–4):* Module báo cáo lắng nghe Domain Events từ các module nguồn và tự duy trì bảng đọc cục bộ (denormalized) tối ưu cho truy vấn.
  3. *Dedicated Read-Only Reporting View (Ngoại lệ có ADR):* Tạo Database View / Read Replica chỉ đọc cho BI/Report; **cấm tuyệt đối** ghi dữ liệu hoặc dùng View này làm đầu vào cho luồng ghi nghiệp vụ (Write Path).

### 4.5. Khung Quy Chuẩn RFC 2119 & Checklist Kiểm Toán Module

* **`REQ-MOD-01` (MUST):** Tổ chức mã nguồn theo tính năng nghiệp vụ (Package by Feature), không gom phẳng toàn hệ thống theo layer kỹ thuật ở dự án Level 2–4.
* **`REQ-MOD-02` (MUST):** Mọi tương tác đồng bộ liên module đi qua `contracts/`; cấm import trực tiếp nội bộ (`domain/`, `application/`, `infrastructure/`, `presentation/`) của module khác.
* **`REQ-MOD-03` (MUST):** Cấm truy vấn hoặc SQL `JOIN` trực tiếp vào bảng dữ liệu thuộc quyền sở hữu của module khác.
* **`REQ-MOD-04` (MUST):** `shared/` không chứa Domain Entity/Business Logic và không import ngược từ `modules/`.
* **`REQ-MOD-05` (MUST):** Thay đổi trên Public Contract phải đảm bảo tương thích ngược hoặc tuân thủ chu kỳ deprecation minh bạch.

**Checklist Kiểm Toán Module (6 Tiêu chí):**
1. [ ] Tính năng mới có đóng gói trọn vẹn trong 1 module feature độc lập không?
2. [ ] `contracts/` có là cổng public duy nhất và hoàn toàn không chứa implementation không?
3. [ ] Có import trái phép xuyên vào nội bộ của module khác không?
4. [ ] Có truy vấn/JOIN chéo bảng DB của module khác không?
5. [ ] `shared/` có sạch bóng Business Logic và không import ngược `modules/` không?
6. [ ] Thay đổi Contract DTO có bảo toàn ngữ nghĩa và tương thích ngược không?

---

## 5. Layer Responsibilities & Boundaries (Trách Nhiệm & Ranh Giới Các Tầng)

### 5.1. Phân Biệt 3 Cấp Độ: Architectural Layer vs Component vs Design Pattern

Chống **Bệnh cào bằng khái niệm** (xem Router, Middleware, Controller, Repository ngang hàng với 4 Layer):
1. **Architectural Layer (4 tầng vĩ mô):** `Presentation`, `Application`, `Domain`, `Infrastructure`.
2. **Component (đơn vị mã bên trong Layer):** `Router`, `Controller`, `Use Case`, `Domain Service`, `Rule Engine`, `Adapter`.
3. **Design Pattern / Mechanism (mẫu tương tác):** `Middleware Pipeline`, `Repository Pattern` (bị xẻ đôi bởi DIP: *Interface* ở Core, *Implementation* ở Infra), `Adapter Pattern`.

### 5.2. Quyền Sở Hữu Quyết Định (Decision Ownership) & Bài Toán `POST /orders`

Kiến trúc phân ranh giới dựa trên **Decision Ownership**, không cấm máy móc theo cú pháp:
* **Controller ĐƯỢC PHÉP** kiểm tra định dạng/schema đầu vào (Fail-fast Request Validation), nhưng **TUYỆT ĐỐI CẤM** chiếm quyền quyết định nghiệp vụ (`if (order.status === 'CONFIRMED')`, `if (creditScore < 600)`).

| Bước trong `POST /orders` | Thành phần Chịu Trách nhiệm | Ranh giới Trách nhiệm |
| :--- | :--- | :--- |
| 1. Khớp URL/Method | **Router** (Presentation) | Ánh xạ endpoint → handler; không đọc body, không logic. |
| 2. Đọc & kiểm tra format payload | **Validation / Controller** (Presentation) | Kiểm tra schema đầu vào; trích xuất DTO sạch. |
| 3. Xác thực & kiểm tra đủ điều kiện | **Guard + Application / Domain Policy** | AuthN/Endpoint RBAC ở Guard; Resource AuthZ & điều kiện nghiệp vụ ở App/Domain. |
| 4. Tính tiền & áp dụng chính sách | **Domain** (Entity / Domain Service) | Tính toán nghiệp vụ ở Domain; format hiển thị (`500.000 đ`) ở Presentation. |
| 5. Lưu đơn hàng trong Transaction | **Application → Repo Port → Infra** | App chốt phạm vi Transaction; Port định nghĩa hợp đồng; Infra chạy SQL/ORM. |
| 6. Trả HTTP Response | **Controller** (Presentation) | Map Output DTO sang Response + HTTP Status (`201 Created`). |

### 5.3. Thành Phần Tùy Chọn & Nguyên Tắc Bảo Toàn Trách Nhiệm

* **Triết lý Need-Based & Phép thử Deletion Test:** Chỉ tạo component riêng khi thực sự có bài toán/độ phức tạp cần cô lập; không đẻ các lớp trung gian passthrough rỗng (*Anemic Passthrough Layers*). Áp dụng **Deletion Test**: tưởng tượng xóa module đi — nếu độ phức tạp biến mất theo thì đó là lớp passthrough thừa; nếu tràn ra nhiều caller thì module đang tạo *leverage* thật.
* **Tuyên ngôn Cốt tử:** $\mathbf{\text{Missing Dedicated Component}} \centernot\implies \mathbf{\text{Missing Responsibility}}$.
  * *Không có Router/Controller (CLI/Worker)* → Entrypoint/Consumer đảm nhận bóc tách input.
  * *Không có Rule Engine* → Domain Entity / Domain Service đảm nhận luật nghiệp vụ.
  * *Không có Repository (Level 1)* → Use Case / Transaction Script truy xuất dữ liệu trực tiếp nhưng vẫn bảo toàn Validation & Transaction.

### 5.4. Ranh Giới Chuyên Sâu: Application vs Domain & Liên Kết Nhà Chính

* **Application Layer (Orchestration):** Điều phối luồng Use Case, nạp dữ liệu, gọi phương thức Domain, kiểm soát ranh giới Transaction và phát sự kiện. **Không** tự viết thuật toán nghiệp vụ hay dùng setter để bypass trạng thái Domain.
* **Domain Layer (Invariants & Rich Model):** Entity/Aggregate tự bảo vệ tính bất biến qua **Domain Methods** (cấm biến thành Anemic Data Bag chỉ có getter/setter mở toang; chỉ cho phép setter trên metadata không ảnh hưởng invariant). **Domain Service** chỉ dùng cho logic in-memory liên quan nhiều Entity — cấm gọi DB/I/O.
* **CQRS-Lite (Tách Đường Ghi Command vs Đường Đọc Query):**
  * **Write Path (Command):** Bắt buộc đi qua `Use Case → Domain Entity → Repository Port` để bảo vệ 100% Domain Invariants và Transaction Boundary.
  * **Read Path (Query / Search / List / Report):** Được phép dùng **Read Port** (thuộc Application) truy vấn trực tiếp và trả về **Read DTO phẳng** (bypass Domain Entity), tránh lãng phí CPU/RAM khi hydrate hàng trăm Entity chỉ để hiển thị. Read Path tuyệt đối không được gây tác dụng phụ (side-effect-free). *(Quy tắc thực dụng: đọc 1 Aggregate đơn lẻ theo ID có thể đi qua Aggregate store; mọi truy vấn lọc đa thuộc tính hoặc xuyên nhiều Aggregate bắt buộc đi qua Read Model/Projection để không bẻ cong Domain.)*
* **Ranh giới Repository (Tóm lược → Nhà chính tại Mục 16):** Repository Interface thuộc tầng sử dụng (*Domain* cho Aggregate Root, *Application* cho Read Port); Implementation thuộc *Infrastructure*. Repository được quyền tối ưu truy vấn kỹ thuật (`WHERE`, `ORDER BY`, `LIMIT`, `JOIN` trong nội bộ module) nhưng **cấm** tự ý áp đặt chính sách kinh doanh.
* **Ranh giới Validation & Concurrency (Tóm lược → Nhà chính tại [Mục 9](#9-validation-rules-categorization--placement-methodology) & Mục 17):** Bảo vệ đa lớp độc lập (Input Boundary → Domain Invariant → DB Constraints); cấm trùng lặp vô nghĩa in-process; không chỉ dựa vào pre-check ở Application để chống Race Condition.

### 5.5. Khung Quy Chuẩn RFC 2119 & Checklist Kiểm Toán Tầng

* **`REQ-LAY-01` (MUST):** Tổ chức trách nhiệm dựa trên 4 tầng logic (`Presentation`, `Application`, `Domain`, `Infrastructure`); không cào bằng Layer với Component/Pattern.
* **`REQ-LAY-02` (MUST):** Mỗi tầng thực hiện đúng quyền sở hữu quyết định; cấm rò rỉ logic nghiệp vụ ra Presentation hoặc Infrastructure.
* **`REQ-LAY-03` (MUST):** May đo component theo nhu cầu thực tế (Need-based); khi giản lược component phải bảo toàn đầy đủ trách nhiệm tại thành phần thay thế.
* **`REQ-APP-01` (MUST):** Application chỉ điều phối Use Case và ranh giới giao dịch; cấm chiếm đoạt thuật toán nghiệp vụ cốt lõi của Domain.
* **`REQ-APP-02` (MUST):** Domain Model tự bảo vệ Invariants qua Domain Methods; cấm Application dùng setter trực tiếp để bypass trạng thái nghiệp vụ.
* **`REQ-APP-03` (MUST):** Domain Service chỉ xử lý logic đa Entity trong bộ nhớ (in-memory); cấm gọi I/O hoặc Database trực tiếp.
* **`REQ-APP-04` (SHOULD):** Áp dụng CQRS-Lite cho các truy vấn danh sách/báo cáo lớn: Write Path bắt buộc qua Domain Entity, Read Path đi qua Read Port trả Read DTO phẳng và không gây side-effect.

**Checklist Kiểm Toán Tầng (6 Tiêu chí):**
1. [ ] Có phân định rõ 4 Layer với Component và Design Pattern không?
2. [ ] Quyết định nghiệp vụ có nằm trọn trong Domain thay vì rò rỉ ra Controller/Repository không?
3. [ ] Entity có tự bảo vệ Invariant qua Domain Methods thay vì Anemic setters không?
4. [ ] Application Use Case có đúng vai trò điều phối mà không nuốt chửng thuật toán Domain không?
5. [ ] Có lớp trung gian passthrough rỗng nào bị đẻ thừa không?
6. [ ] Khi giản lược component (Level 1 / CLI / Worker), trách nhiệm tương ứng có được chuyển giao đầy đủ không?

---

## 6. Dependency Rules & Model Boundary Management

### 6.1. Hướng Phụ Thuộc Hướng Tâm (Inward DIP) & 5 Hướng BỊ CẤM

*(Xem sơ đồ 3 góc nhìn tại [Mục 3.2](#32-mô-hình-4-tầng-logic-nội-bộ--ba-góc-nhìn-sơ-đồ-chuẩn).)*
* **Bản chất `Infrastructure -> Core`:** Hạ tầng phụ thuộc vào **Interface (Port)** do Domain/Application định nghĩa (Compile-time Dependency hướng vào trong), trong khi lúc chạy (Runtime Call Flow) Use Case gọi qua Interface ra Infrastructure.
* **Cách ly Hạ tầng Cắt ngang (Cross-Cutting Infra):** Logger, Metrics, Tracing, Health Check, Generic Mailer chỉ làm việc với metadata/text thuần — **không được và không cần** import Domain Entity.
* **Quy tắc Composition Root (Vùng Wiring Duy Nhất Hợp Pháp):** **Composition Root** (điểm khởi chạy ứng dụng / DI Container) là **nơi duy nhất** được phép import đồng thời cả 4 tầng (`Presentation`, `Application`, `Domain`, `Infrastructure`) để khởi tạo Concrete Implementations và tiêm (inject) vào Interfaces. Cấm tuyệt đối dùng Service Locator ẩn trong Core hoặc tự ý `new ConcreteAdapter()` trong Controller / Use Case / Domain.

| Hướng Phụ Thuộc BỊ CẤM | Hậu Quả Kỹ Thuật | Cách Khắc Phục Chuẩn |
| :--- | :--- | :--- |
| ❌ **Domain → Presentation** | Trói chặt nghiệp vụ vào HTTP/UI; không tái sử dụng được ở CLI/Worker/Test. | Domain trả kết quả thuần; Presentation tự map Response. |
| ❌ **Domain → Infra / ORM / SDK** | Ô nhiễm nghiệp vụ; đổi ORM/DB làm vỡ toàn bộ Domain. | Core sở hữu Port Interface; Infra cài đặt Adapter. |
| ❌ **Application → Concrete Infra** | Mất khả năng Unit Test độc lập; cứng hóa công nghệ lưu trữ. | Tiêm (Inject) Interface Port qua Constructor. |
| ❌ **Tự `new` Infra trong Core** | Phá vỡ DI, khó quản lý Connection Pool & Transaction. | Toàn bộ wiring do Composition Root / DI Container đảm nhận. |
| ❌ **Presentation → DB / Repo** | Bypass nghiệp vụ, Authorization và Transaction Boundary. | Bắt buộc đi qua Application Use Case (trừ Level 1 đã Tailor). |

### 6.2. Kiểm Soát Đồ Thị Phụ Thuộc & 4 Chiến Lược Bẻ Gãy Cycle

* **Phân cấp mức độ nghiêm trọng:** Class Cycle (nhẹ) $<$ Package Cycle (trung bình) $<$ **Module Cycle (tử huyệt — cấm tuyệt đối)** $<$ Service Cycle (thảm họa phân tán).
* **4 Chiến lược bẻ gãy chu trình chuẩn:**
  1. *Responsibility Realignment:* Chuyển phần logic chung về đúng chủ thể sở hữu.
  2. *Consumer-Driven Port (DIP):* Module gọi định nghĩa Port Interface; module kia cài đặt Adapter.
  3. *Shared Contract DTO:* Tách kiểu dữ liệu thuần giao tiếp ra `contracts/` hoặc `shared/kernel/` (chỉ Value Object/DTO, không logic).
  4. *Event-Driven Decoupling:* Chuyển lời gọi ngược đồng bộ thành Domain Event bất đồng bộ.

### 6.3. Tiêu Chuẩn Trừu Tượng, Seam Discipline & Chống Leaky Abstraction

* **Chống bệnh "Cuồng Interface 1-1" & Seam Discipline:** Chỉ mở Port/Seam khi thực sự có $\ge 2$ adapter (vd: *Production + Test/In-memory*, hoặc các biến thể hoán đổi *Repository, External Adapter, Module Public Port*). **Không** tạo Interface vô nghĩa cho Domain Entity, Value Object, Controller, Pure Utility hay Use Case nội bộ đơn giản; giữ *internal seam* (nếu tách để test nội bộ) ở private, không lộ ra public interface.
* **Chống Leaky Abstraction:** Interface ở Domain/Application **tuyệt đối không** để lọt kiểu dữ liệu, annotation hoặc exception đặc thù của ORM, DB Driver hay SDK bên thứ ba.

### 6.4. Bộ Ba Mô Hình Dữ Liệu (Data Model Trinity) & Chiến Lược May Đo

| Tiêu chí | Domain Entity | Persistence Model (ORM/DB) | Data Transfer Object (DTO) |
| :--- | :--- | :--- | :--- |
| **Mục đích** | Mô hình hóa quy tắc & bảo vệ Invariant. | Lưu trữ/truy xuất vật lý (Index, FK, Migration). | Truyền tin tối thiểu qua ranh giới mạng/module. |
| **Hành vi** | **BẮT BUỘC CÓ** (Domain Methods). | Không chứa logic nghiệp vụ. | **0% hành vi** (Pure Data Bag). |
| **Chủ sở hữu Mapping** | *(Trung tâm — không biết 2 mô hình kia)* | **Infrastructure** map `Persistence <-> Entity`. | **Presentation / Adapter** map `DTO <-> App Input/Output`. |

* **Triển khai tinh gọn:** Không bắt buộc đẻ class `*Mapper` riêng cho mọi entity; có thể dùng static factory (`Entity.reconstitute(...)`) hoặc pure functions miễn đặt đúng tầng sở hữu.
* **May đo tách biệt theo Level:**
  * *Level 1 (Shared Model / Active Record):* Cho phép `Entity = Persistence Model` cho CRUD đơn giản, nhưng vẫn tách `Response DTO` ở API có trường nhạy cảm.
  * *Level 2 (Pragmatic Separation):* Tách `Entity != Persistence Model`; cho phép tái sử dụng DTO nội bộ nếu không rò rỉ.
  * *Level 3–4 (Full Separation):* Tách tuyệt đối `DTO != Entity != Persistence Model` để bảo vệ tối đa trước thay đổi DB và API.

### 6.5. Thực Thi Tự Động & Cơ Chế Chốt Chặn Không Lùi (Ratchet Mechanism)

*(Danh mục công cụ Architecture Linter cụ thể theo từng ngôn ngữ — như ArchUnit, dependency-cruiser, import-linter, NetArchTest — được ánh xạ tại `02-TECHNOLOGY_PROFILE.md` và `docs/profiles/<stack>.md`.)*

Khi áp dụng quy tắc phụ thuộc vào **dự án Legacy** đã có sẵn nhiều vi phạm, **cấm bật chặn 100% ngay lập tức**; áp dụng **Cơ chế Ratchet 4 bước**:
1. **Freeze Baseline:** Chạy linter xuất toàn bộ vi phạm cũ vào file baseline ngoại lệ tạm thời.
2. **The Ratchet Gate:** Cấu hình CI fail ngay nếu Pull Request phát sinh **bất kỳ vi phạm MỚI nào** (số vi phạm chỉ được giảm hoặc giữ nguyên).
3. **Risk-First Cleanup:** Ưu tiên dọn dần Module-level Cycle và Domain-polluted imports theo từng sprint.
4. **Tighten the Net:** Xóa dần ngoại lệ khỏi baseline mỗi khi refactor xong cho tới khi về `0`.

### 6.6. Khung Quy Chuẩn RFC 2119 & Checklist Kiểm Toán Phụ Thuộc

* **`REQ-DEP-01` (MUST):** Mọi phụ thuộc mã nguồn hướng vào trong; Domain không import hạ tầng, framework hay giao thức hiển thị.
* **`REQ-DEP-02` (MUST):** Cấm tuyệt đối Module-level Dependency Cycle; xử lý bằng 1 trong 4 chiến lược tại Mục 6.2.
* **`REQ-DEP-03` (MUST):** Interface thuộc Domain/Application không rò rỉ kiểu dữ liệu ORM, DB Driver hay SDK ngoài (No Leaky Abstraction).
* **`REQ-DEP-04` (MUST):** API công khai sử dụng DTO; cấm trả trực tiếp Persistence Model ra giao diện mạng.
* **`REQ-DEP-05` (SHOULD):** Dự án từ Level 3 trở lên tích hợp Architecture Testing / Linter tự động trên CI/CD (dùng Ratchet cho Legacy).
* **`REQ-DEP-06` (MUST):** Mọi thao tác khởi tạo Concrete Infrastructure và ráp nối Dependency Injection phải tập trung tại Composition Root; cấm Service Locator ẩn hoặc `new` trực tiếp trong Core.

**Checklist Kiểm Toán Phụ Thuộc (6 Tiêu chí):**
1. [ ] Thư mục `domain/` có sạch bóng import ORM, Web Framework và DB Driver không?
2. [ ] Đồ thị phụ thuộc liên module có hoàn toàn không chu trình (DAG) không?
3. [ ] Interface của Repository và External Gateway có thuộc về Core và không rò rỉ kiểu ORM/SDK không?
4. [ ] Có tự ý `new` Infrastructure implementation bên trong Domain/Use Case không?
5. [ ] Mapping có đặt đúng nơi sở hữu (Infra map DB ↔ Entity; Presentation map DTO) và khớp cấp độ may đo không?
6. [ ] Các ranh giới cấm cốt tử đã được tự động hóa kiểm tra trên CI pipeline chưa (Level 3–4)?

---

## 7. Request / Response, Transaction Scope & Centralized Error Flow

### 7.1. Ngữ Nghĩa Luồng & Tách Biệt 4 Loại Sơ Đồ (Flow Semantics)

Cấm vẽ "sơ đồ hỗn hợp" không định nghĩa rõ ý nghĩa mũi tên. Phải tách rạch ròi 4 loại luồng:
* **Call Flow (Ai gọi ai? → Sequence Diagram):** Trình tự lời gọi hàm và trả kết quả giữa các thành phần theo thời gian.
* **Data Flow (Dữ liệu biến đổi ra sao? → DFD):** Hành trình chuyển dạng dữ liệu từ `Raw Payload` → `Input DTO` → `Domain Entity` → `DB Record` → `Output DTO`.
* **Execution Flow (Các bước rẽ nhánh? → Activity Diagram):** Chuỗi điều kiện, vòng lặp và nhánh xử lý của một quy trình.
* **Event Flow (Sự kiện bất đồng bộ? → EDA Diagram):** Producer phát sự kiện qua Broker tới các Consumer độc lập (không chờ phản hồi tức thì).

### 7.2. Chu Trình Request Đồng Bộ & Điều Phối Use Case

```
[Client] ──> [Request Pipeline (Mục 10)] ──> [Router (Mục 8)] ──> [Controller]
                                                                       │ Input Command/Query
                                                                       ▼
[Storage] <── [Infra Adapter] <──(Port)── [Application Use Case (Orchestrator)] ──> [Domain Entity / Policy]
```
*(Chi tiết cơ chế Pipeline, AuthN/AuthZ, Logging và Error Envelope xem tại [Mục 10](#10-middleware--interceptor--filter-rules-quy-tắc-xử-lý-mối-quan-tâm-xuyên-suốt).)*

**6 Nguyên Tắc Vàng của Application Use Case Orchestration:**
1. **Không có pipeline cố định cho mọi Use Case:** Mỗi Use Case chỉ gọi đúng thành phần nó cần (cấm ép mọi Use Case đều phải đi qua `Domain Service -> Rule Engine -> Repository`).
2. **Use Case là nhạc trưởng, không chứa thuật toán lõi:** Nạp dữ liệu → kiểm tra quyền tài nguyên (IDOR) → kích hoạt Domain Method → chốt Transaction → phát Event.
3. **Domain Service chỉ dùng khi logic trải trên nhiều Entity:** Nếu hành vi thuộc tự nhiên về 1 Entity (`order.addItem()`), gọi thẳng Entity; cấm tạo Domain Service rỗng chỉ để forward.
4. **Rule Engine không thay thế Domain Invariants:** Entity vẫn phải tự bảo vệ tính bất biến dù có dùng Rule Engine hay không.
5. **Direct Read Port cho truy vấn đọc đơn giản:** Tác vụ đọc thuần túy có thể gọi Read Port trả thẳng Read DTO thay vì dựng đủ chuỗi Domain phức tạp.
6. **Phân định thẩm quyền:** Controller chỉ chuyển đổi giao thức; Use Case điều phối & sở hữu Transaction Scope; Domain sở hữu Invariants; Infrastructure thực thi I/O.

**Vòng Đời Hủy Luồng & Tắt Tiến Trình An Toàn (Cancellation Propagation & Graceful Shutdown):**
* **Lan truyền tín hiệu hủy (Cancellation Propagation):** Request Context có timeout/cancellation phải truyền xuyên suốt xuống DB Query và External API call để dừng sớm khi client ngắt kết nối hoặc quá hạn (chống *zombie queries*); **cấm dùng blocking sleep vô điều kiện** trong handler (bắt buộc dùng context-aware wait).
* **Trình tự Graceful Shutdown 4 bước (Server/Worker):** (1) Bắt tín hiệu tắt (`SIGTERM`/`SIGINT`) → (2) **Chuyển Health/Readiness Check sang `503` trước** và chờ 1 khoảng ngắn để Load Balancer ngừng đẩy traffic mới → (3) Ngừng nhận kết nối mới và chờ các in-flight requests/transactions hoàn tất trong giới hạn timeout → (4) Hủy Cancellation Context để đóng tài nguyên sạch sẽ trước khi thoát.

### 7.3. Quản Trị Giao Dịch & Mẫu Unit of Work (Transaction Management)

* **Mâu thuẫn kiến trúc cần hóa giải:** Use Case cần gộp nhiều thao tác ghi (vd: *Lưu Order + Trừ Stock*) vào chung **1 ACID Transaction**, nhưng Use Case **cấm phụ thuộc ORM/DB Driver**, còn từng Repository **cấm tự mở và commit Transaction riêng lẻ** (vì nếu bước 2 lỗi, bước 1 đã commit sẽ gây lệch dữ liệu).
* **Phân quyền 2 chiều qua DIP:**
  * **Application Layer** sở hữu Abstraction `UnitOfWork` và quyết định *khi nào mở, phạm vi nghiệp vụ gồm những bước nào*.
  * **Infrastructure Layer** triển khai `UnitOfWorkAdapter` bằng công nghệ CSDL thực tế để mở, commit và rollback Transaction.
  ```text
  interface UnitOfWork {
    execute<T>(work: (txContext) => Promise<T>): Promise<T>
  }
  // Use Case: uow.execute(async (tx) => { repoA.save(a, tx); repoB.update(b, tx); })
  ```
* **May đo:** Level 1 (Transaction Script) được phép gọi transaction trực tiếp từ DB client mà không cần tách Port `UnitOfWork`; Level 2–4 bắt buộc tách qua Port.
* **Chính sách Savepoint:** Chỉ dùng Nested Transaction / Savepoint khi có nghiệp vụ phục hồi cục bộ rõ ràng; mặc định ưu tiên Transaction phẳng, ngắn gọn, **cấm giữ DB Transaction mở trong lúc gọi External HTTP API** (tránh khóa kết nối DB).
* *(Chi tiết cơ chế kiểm soát tranh chấp đồng thời — Atomic Conditional Update, Optimistic/Pessimistic Locking, Isolation Levels — nằm tại Nhà chính **Mục 17**.)*

### 7.4. Xử Lý Lỗi Tập Trung (Centralized Error Flow)

* **Cấm lặp `try/catch` xử lý HTTP ở từng Controller:** Controller không tự bắt lỗi để format response (trừ trường hợp có logic phục hồi đặc thù); mọi ngoại lệ chưa xử lý tự nổi lên **Global Error Handler** (lớp vỏ bao quanh ngoài cùng — Surrounding Envelope).
* **Tách biệt Domain Exception ≠ Giao thức:** Domain/Application chỉ ném Exception mang mã lỗi nghiệp vụ thuần túy (vd: `InsufficientStockException`), tuyệt đối không gắn HTTP Status Code vào Domain Exception.
* **Security Masking:** Ở môi trường Production, Global Error Handler bắt buộc che giấu 100% stack trace, câu lệnh SQL và chi tiết nội bộ khỏi phản hồi gửi ra client.
* *(Bảng Error Taxonomy đầy đủ, cấu trúc chuẩn hóa RFC 7807 và ánh xạ mã lỗi chi tiết nằm tại Nhà chính **Mục 21**.)*

### 7.5. Mối Quan Hệ Sống Còn: Transaction Rollback & Global Error Handler

> ⛔ **VETO RULE — ROLLBACK HAPPENS FIRST:**
> **Global Error Handler TUYỆT ĐỐI KHÔNG ĐƯỢC thực hiện rollback Database Transaction.**
> Transaction bắt buộc phải được `UnitOfWork` rollback hoàn tất **bên trong ranh giới Application** ngay khi ngoại lệ phát sinh, **TRƯỚC KHI** ngoại lệ thoát ra Presentation để Global Error Handler ánh xạ thành Error Response.

```
[Domain/Infra throws Exception] ──> [UnitOfWork catches & ROLLBACK DB immediately] ──> rethrow
                                                                                          │
                                    [Client] <── [Global Error Handler maps Response] <───┘
```

### 7.6. Luồng Bất Đồng Bộ & Độ Tin Cậy Trong EDA *(Conditional Capability)*

* **VETO RULE:** Tuyệt đối không đưa Message Broker vào hệ thống CRUD đơn giản chưa có nhu cầu tách tải, mở rộng độc lập hoặc xử lý nền bền vững.
* **Phân biệt `Event` vs `Command`:** *Event* là sự kiện đã xảy ra trong quá khứ (`OrderPlaced` — nhiều consumer có thể lắng nghe); *Command* là mệnh lệnh yêu cầu 1 đích cụ thể thực thi (`ChargePayment`).
* **5 Cơ chế Phòng vệ Bắt buộc khi áp dụng EDA:**
  1. **Transactional Outbox Pattern:** Khi cần vừa ghi DB vừa phát Event (chống lỗi Dual-write), ghi Event vào bảng `outbox_events` trong **cùng ACID Transaction** với dữ liệu nghiệp vụ; Relay Worker đọc Outbox và đẩy lên Broker.
  2. **Idempotent Consumer:** Consumer bắt buộc xử lý an toàn khi nhận trùng cùng một tin nhắn (At-Least-Once Delivery) bằng cách lưu `processed_event_id` hoặc thiết kế thao tác lũy đẳng. Khi replay sự kiện quá khứ, sự kiện phải mang trạng thái kết quả/phép gán lũy đẳng thay vì chạy lại business logic tính toán gây side-effect.
  3. **Retry Policy (Exponential Backoff + Jitter):** Chỉ retry lỗi tạm thời (network/timeout), giãn cách tăng dần theo hàm mũ có nhiễu ngẫu nhiên để chống bão truy cập (Thundering Herd); cấm retry lỗi dữ liệu sai vĩnh viễn.
  4. **Dead-Letter Queue (DLQ):** Tin nhắn vượt quá số lần retry (Poison Pill) phải được chuyển sang DLQ kèm cảnh báo để kiểm tra/xử lý lại, không làm tắc toàn bộ hàng đợi.
  5. **Eventual Consistency:** Giao diện và nghiệp vụ phải chấp nhận trạng thái nhất quán sau cùng thay vì giả định dữ liệu cập nhật tức thì giữa các tiến trình bất đồng bộ.
  6. **Event Ordering & Out-of-Order Safety:** Trong hệ thống phân tán, **wall-clock timestamp không đáng tin cậy** để sắp xếp thứ tự sự kiện (do lệch đồng hồ máy). Bắt buộc dùng **Event Version / Sequence Number** tăng đơn điệu theo Aggregate (phía Write bảo vệ Optimistic Locking; phía Consumer/Read Projection xử lý an toàn sự kiện đến sai thứ tự hoặc bỏ qua sự kiện cũ hơn).

### 7.7. Khung Quy Chuẩn RFC 2119 & Checklist Kiểm Toán Luồng & Giao Dịch

* **`REQ-FLO-01` (MUST):** Sơ đồ luồng phải ghi rõ góc nhìn (Call / Data / Execution / Event); cấm gộp lẫn lộn.
* **`REQ-FLO-02` (MUST):** Use Case điều phối linh hoạt theo nhu cầu thực tế; không ép pipeline cứng hay tạo Domain Service rỗng.
* **`REQ-FLO-03` (MUST — Server/Worker Level 2–4):** Bắt buộc triển khai Graceful Shutdown 4 bước (fail health check trước khi đóng kết nối) và lan truyền Cancellation Context xuống DB/External API; cấm blocking sleep vô điều kiện.
* **`REQ-TX-01` (MUST):** Nhiều thao tác ghi cần nguyên tử phải nằm trong 1 Transaction do Application xác định phạm vi qua `UnitOfWork` (Level 2–4); Repository không tự commit riêng lẻ.
* **`REQ-TX-02` (MUST):** Không giữ Database Transaction mở trong khi chờ phản hồi từ External Network/HTTP API.
* **`REQ-ERR-01` (MUST):** Xử lý lỗi tập trung qua Global Error Handler; Domain Exception độc lập với mã trạng thái giao thức; Production ẩn 100% stack trace/SQL.
* **`REQ-ERR-02` (MUST):** Rollback Transaction luôn hoàn tất tại Application/UnitOfWork trước khi ngoại lệ tới Global Error Handler.
* **`REQ-EDA-01` (MUST — Conditional):** Khi có Dual-write giữa DB và Broker bắt buộc áp dụng Transactional Outbox; mọi Consumer phải Idempotent (replay an toàn), kiểm soát thứ tự bằng Event Version/Sequence (không tin wall-clock timestamp) và có DLQ.

**Checklist Kiểm Toán Luồng & Giao Dịch (7 Tiêu chí):**
1. [ ] Có Use Case nào gọi `Domain Service` / `Rule Engine` hình thức dù không cần thiết không?
2. [ ] Các thao tác ghi nhiều bảng có nằm chung 1 `UnitOfWork` do Application kiểm soát không?
3. [ ] Có lời gọi External HTTP/SDK nào bị kẹt bên trong DB Transaction không?
4. [ ] Controller có viết lặp `try/catch` thủ công hay Domain Exception có bị gắn cứng HTTP Status Code không?
5. [ ] Global Error Handler có bị viết nhầm logic rollback DB và có che giấu stack trace trên Production không?
6. [ ] *(Nếu dùng EDA)* Hệ thống có chống Dual-write (Outbox), chống nhận trùng (Idempotency) và có DLQ không?
7. [ ] Sơ đồ thiết kế có tách rõ Call Flow (Sequence) với Data Flow (DFD) không?

---

## 8. Routing & Request Dispatching Rules (Quy Tắc Định Tuyến & Điều Phối)

### 8.1. Bản Chất & Phân Biệt Bộ Tứ: Router, Controller, Request Handler, Middleware

* **Bản chất:** Routing chỉ làm đúng một việc là ánh xạ yêu cầu đầu vào (HTTP Method + Path, RPC Method, hoặc Command Name) tới đúng Handler tiếp nhận. Router chỉ biết *"chuyển đi đâu"*, hoàn toàn vô tri về nghiệp vụ và cơ sở dữ liệu.
* **Phân biệt Bộ tứ:**
  * **Router:** Khớp định tuyến & nối chuỗi pipeline/handler cho endpoint.
  * **Controller:** Thành phần Presentation chuyển đổi giao thức mạng sang Command/Query cho Use Case.
  * **Request Handler:** Khái niệm tổng quát bao trùm (HTTP Controller, CLI Command Handler, Message Event Handler).
  * **Middleware / Pipeline:** Cơ chế xử lý mối quan tâm xuyên suốt trước/sau Handler (xem [Mục 10](#10-middleware--interceptor--filter-rules-quy-tắc-xử-lý-mối-quan-tâm-xuyên-suốt)). Thứ tự chạy giữa Router và Middleware phụ thuộc từng framework.

### 8.2. Thẩm Quyền Của Router & Phạm Vi Áp Dụng

| Nhóm Hoạt động | Thẩm quyền | Ví dụ Cụ thể |
| :--- | :---: | :--- |
| Khớp Method + URL Path, gắn chuỗi Middleware/Guard, trỏ tới Handler | ✅ **ĐƯỢC PHÉP** | Khai báo route `POST /orders` đi qua `[AuthGuard, SchemaGuard]` → `OrderController.create` |
| Trích xuất tham số đường dẫn cơ bản (`:id`) truyền vào Handler | ✅ **ĐƯỢC PHÉP** | Ánh xạ `:orderId` sang đối tượng request |
| Viết `if/else` nghiệp vụ, tính tiền/chiết khấu, query DB, gọi Repository | ❌ **BỊ CẤM** | Cấm viết logic trực tiếp bên trong file/hàm khai báo route |

* **Phân biệt Khai báo (Composition) vs Thực thi (Execution):** Router được phép *khai báo gắn* Middleware/Guard vào route, nhưng không tự *thực thi* logic xác thực hay kiểm tra dữ liệu.
* **Phạm vi Áp dụng (Capability-Scoped):** HTTP Router chỉ tồn tại ở ứng dụng Web/API. Các ứng dụng **CLI** (Command Dispatcher), **Cron Job** (Job Dispatcher), **Message Consumer** (Event Dispatcher) hay **Embedded** không bắt buộc có khái niệm HTTP Router.

### 8.3. Ba Phong Cách Triển Khai Hợp Lệ

*Nguyên tắc: Phân biệt trách nhiệm kiến trúc không đồng nghĩa ép buộc tách file vật lý riêng.*
1. **Tách file Routes riêng:** Phù hợp dự án vừa/lớn cần nhìn toàn cảnh bảng endpoint tập trung.
2. **Declarative Metadata / Decorator trên Controller:** Khai báo route ngay trên class/method Controller theo chuẩn framework.
3. **Flat Route Handler (Level 1):** Cho phép gộp gọn route + handler cho ứng dụng CRUD cực nhỏ/MVP miễn không trộn lẫn DB query phức tạp với nghiệp vụ.

### 8.4. Khung Quy Chuẩn RFC 2119 & Checklist Kiểm Toán Định Tuyến

* **`REQ-ROU-01` (MUST):** Router chỉ ánh xạ yêu cầu tới Handler và khai báo liên kết pipeline; cấm chứa business logic hoặc truy vấn DB.
* **`REQ-ROU-02` (MUST):** Không đánh đồng Router với Controller hay Middleware; không áp đặt thứ tự chạy Router/Middleware cứng nhắc trái với cơ chế framework.
* **`REQ-ROU-03` (MUST):** Quy tắc HTTP Routing chỉ áp dụng cho hệ thống có Network API; ứng dụng Non-Web dùng cơ chế Dispatcher tương ứng.
* **`REQ-ROU-04` (SHOULD):** Gom nhóm định tuyến theo Module nghiệp vụ thay vì dồn toàn bộ hàng trăm route vào một file duy nhất.

**Checklist Kiểm Toán Định Tuyến (4 Tiêu chí):**
1. [ ] File khai báo route có hoàn toàn sạch bóng logic nghiệp vụ và truy vấn DB không?
2. [ ] Route có được gom nhóm theo từng module nghiệp vụ không?
3. [ ] Việc gắn Auth/Validation Guard trên route có chỉ dừng ở mức khai báo pipeline không?
4. [ ] Với ứng dụng Non-Web (CLI/Worker), có tránh được việc giả lập HTTP Router thừa thãi không?

---

## 9. Validation Rules, Categorization & Placement Methodology

### 9.1. Phân Loại Theo Bản Chất (4 Nhóm) & Business Rule vs Domain Invariant

Thay vì chia giáo điều theo tên thư mục, phân loại Validation theo **bản chất điều kiện**:

| Bản chất Validation | Câu hỏi Kiểm tra | Vị trí Chịu Trách nhiệm Chính |
| :--- | :--- | :--- |
| **1. Input Validation** | Dữ liệu có đúng định dạng, kiểu, độ dài, trường bắt buộc không? | Presentation / API Boundary (Fail-fast) |
| **2. Business Validation** | Chính sách, quy chế vận hành có cho phép hành động này ở ngữ cảnh hiện tại không? | Application Service / Domain Policy / Rule Engine |
| **3. Domain Validation (Invariant)** | Điều kiện bất biến nào phải **luôn đúng** để trạng thái Entity/Aggregate hợp lệ? | **Domain Entity / Value Object** (tự bảo vệ) |
| **4. Data Integrity Validation** | Dữ liệu có vi phạm toàn vẹn vật lý, tham chiếu hoặc tính duy nhất trong lưu trữ không? | **Database Engine** (`UNIQUE`, `CHECK`, `FK`) |

* **Phân biệt Business Rule vs Domain Invariant:** *Business Rule* là chính sách kinh doanh có thể thay đổi theo thời điểm/ngữ cảnh (vd: *"Sinh viên chỉ được đăng ký môn trong tuần mở cổng"* → kiểm tra ở Application/Policy); *Domain Invariant* là luật sống còn để bản thân Entity không rơi vào trạng thái phi lý (vd: *"Tổng tín chỉ của một bản đăng ký không được âm hoặc vượt trần quy định"* → bắt buộc bảo vệ bên trong Entity `StudentEnrollment`).

### 9.2. Phòng Thủ Đa Lớp (Defense in Depth) & Chống Race Condition

* **Purposeful Revalidation (Bắt buộc) ≠ Harmful Duplication (Bị cấm):**
  * *Hợp lệ:* Kiểm tra lặp cùng 1 điều kiện (vd: `quantity > 0`) ở **3 ranh giới độc lập** — API Boundary (chặn rác sớm) → Domain Entity (bảo vệ mọi nguồn vào kể cả Worker/Job) → Database `CHECK` (chốt chặn vật lý).
  * *Bị cấm:* Copy-paste cùng 1 câu `if` qua Controller → Use Case → Helper nằm trong cùng 1 luồng in-process mà không tạo thêm ranh giới bảo vệ nào.
* **Database Constraint chống Race Condition:** Kiểm tra ở Application (vd: *"kiểm tra sinh viên chưa đăng ký môn này rồi mới INSERT"*) **luôn thất bại** khi có 2 request song song. Bắt buộc đặt ràng buộc **`UNIQUE`** hoặc **Atomic Conditional Update** ở Database làm chốt chặn cuối cùng, sau đó tầng Application bắt lỗi xung đột và chuyển thành mã lỗi nghiệp vụ thân thiện.
* **Client-side vs Server-side:** Client-side Validation **chỉ phục vụ UX** (phản hồi nhanh), có **0% giá trị bảo mật** (Zero-Trust). Server/Domain luôn là thẩm quyền phán quyết cuối cùng.
* **Chống Mass Assignment (CWE-915) & Excessive Data Exposure (BOPLA):**
  * *Chiều đầu vào (Input):* **Cấm tuyệt đối** auto-bind payload thô trực tiếp vào Domain Entity hoặc Persistence Model. Bắt buộc dùng Input DTO chuyên biệt theo cơ chế **Strict Allow-list** (chỉ khai báo các trường client được phép sửa và **strip/reject toàn bộ trường lạ** như `role`, `isAdmin`, `isPaid`). Cấm chỉ dựa vào Block-list vì trường nhạy cảm thêm sau này sẽ tự động bị hở.
  * *Chiều đầu ra (Output):* Cấm dùng generic serializer (`to_json()`) đổ toàn bộ thuộc tính của object ra ngoài; bắt buộc cherry-pick tối thiểu qua Response DTO / Response Schema.
* **Giới Hạn Tài Nguyên Đầu Vào (Resource Consumption Guard):** Mọi Input Boundary bắt buộc áp đặt trần kích thước cứng (*max request body size, max string length, max array elements, max upload file size, max pagination limit*) để chống DoS cạn kiệt RAM/CPU trước khi vào Use Case.

### 9.3. Quy Trình 6 Bước Định Vị Validation Thực Chiến

Khi đối mặt với bất kỳ điều kiện kiểm tra mới nào, đi qua 6 bước để đặt đúng chỗ ngay lần đầu:
1. **Phát biểu điều kiện rõ ràng** (cần chặn sai lệch gì?).
2. **Xác định bản chất:** Định dạng thô (Input) → Chính sách ngữ cảnh (Business) → Bất biến thực thể (Invariant) → Toàn vẹn lưu trữ (Data Integrity).
3. **Kiểm tra ngữ cảnh cần thiết:** Chỉ cần payload (Boundary) hay cần dữ liệu DB/nhiều thực thể (Application/Domain)?
4. **Chỉ định chủ sở hữu cuối cùng (Primary Authority):** Ai chịu trách nhiệm chính bảo đảm điều kiện này không bao giờ bị phá vỡ?
5. **Bổ sung chốt chặn vật lý (nếu có rủi ro đồng thời):** Có cần `UNIQUE`, `CHECK` hay Atomic Update ở DB không?
6. **Cân nhắc kiểm tra sớm cho UX / Fail-fast:** Có nên nhân bản thêm ở Client hoặc Input Boundary để tiết kiệm tài nguyên không?

### 9.4. Khung Quy Chuẩn RFC 2119 & Checklist Kiểm Toán Validation

* **`REQ-VAL-01` (MUST):** Toàn bộ dữ liệu từ nguồn ngoài (HTTP, Message, File, CLI) phải qua Input Validation tại cửa ngõ trước khi vào Use Case.
* **`REQ-VAL-02` (MUST):** Client-side Validation không bao giờ thay thế Server-side Validation.
* **`REQ-VAL-03` (MUST):** Domain Entity/Aggregate tự bảo vệ Invariants trong Constructor và Mutation Methods, không ỷ lại vào Controller.
* **`REQ-VAL-04` (MUST):** Các điều kiện duy nhất và giới hạn tài nguyên trong môi trường đồng thời phải được bảo vệ bằng Database Constraints (`UNIQUE`, `CHECK`) hoặc Atomic Update, không chỉ dựa vào pre-check ở Application.
* **`REQ-VAL-05` (SHOULD):** Triệt tiêu trùng lặp kiểm tra vô nghĩa (Harmful Duplication) giữa các thành phần in-process cùng một ranh giới.
* **`REQ-VAL-06` (MUST):** Áp dụng Strict Allow-list Input DTO (strip/reject trường lạ chống Mass Assignment), Response DTO tối thiểu (chống Excessive Data Exposure) và giới hạn cứng kích thước payload/mảng/file tại Input Boundary.

**Checklist Kiểm Toán Validation (6 Tiêu chí):**
1. [ ] Có điều kiện nào chỉ kiểm tra ở Frontend mà bỏ trống ở Backend không?
2. [ ] Entity có tự từ chối trạng thái phi lý khi được khởi tạo từ Background Job / Test không?
3. [ ] Có lỗi copy-paste cùng 1 phép check qua nhiều lớp in-process vô nghĩa không?
4. [ ] Các kiểm tra cần dữ liệu DB (IDOR, trạng thái tồn tại) có đặt ở Application/Domain thay vì nhồi vào Input Schema không?
5. [ ] Ràng buộc duy nhất và trừ tài nguyên hữu hạn có được chốt chặn bằng `UNIQUE` / Atomic Update ở DB không?
6. [ ] Lỗi validation biên ngoài có trả về Error Contract chuẩn (không lộ lỗi thô của thư viện) không?

---

## 10. Middleware / Interceptor / Filter Rules (Quy Tắc Xử Lý Xuyên Suốt)

> [!IMPORTANT]
> **4 Nguyên tắc Gốc:** (1) *Cross-cutting Concern* là loại trách nhiệm, không phải component đơn nhất; (2) *Middleware, Filter, Interceptor, AOP, Gateway* chỉ là cơ chế triển khai — không đồng nhất và không bắt buộc ở mọi hệ thống; (3) Không gom mọi mối quan tâm vào chung một HTTP pipeline; (4) **CẤM tuyệt đối** đặt logic nghiệp vụ chính trong các cơ chế xuyên suốt.

### 10.1. Phân Biệt Bộ Ba Cơ Chế: Middleware vs Filter vs Interceptor

| Tiêu chí | Middleware | Filter | Interceptor |
| :--- | :--- | :--- | :--- |
| **Bản chất** | Thành phần trung gian trong chuỗi pipeline dạng củ hành (Onion model). | Cơ chế lọc request/response tại điểm biên của web container/servlet. | Cơ chế can thiệp sâu vào vòng đời gọi Handler / Controller / Method cụ thể. |
| **Thời điểm** | Chạy trước `next()` và hậu xử lý khi response quay ngược ra. | Bao quanh lời gọi downstream (`chain.doFilter()`). | Theo callback vòng đời (`preHandle` → Action → `postHandle` → `afterCompletion`). |
| **Short-circuit** | Dừng pipeline bằng cách không gọi `next()`. | Dừng chuỗi bằng cách không gọi tiếp chain. | Dừng thực thi bằng cách trả về `false` hoặc ném ngoại lệ ở `preHandle`. |

* ⚠️ **Nguyên tắc Thứ tự:** Không có quy luật phổ quát *"Middleware luôn chạy trước Filter hay Interceptor"*; thứ tự và tên gọi phụ thuộc hoàn toàn vào vòng đời thực thi của từng framework cụ thể.

### 10.2. Phân Định Ranh Giới 7 Mối Quan Tâm Cắt Ngang Thường Gặp

| Mối quan tâm (Concern) | Phân định Ranh giới & Vị trí Đặt Chuẩn | Sai lầm Phổ biến BỊ CẤM |
| :--- | :--- | :--- |
| **1. Authentication** | Trả lời *"Ai đang gọi?"*: xác thực chữ ký/hạn token và gắn `Identity` vào Request Context tại **Security Middleware / Filter**. | Đánh đồng đã đăng nhập (AuthN) với có quyền thực thi (AuthZ). |
| **2. Authorization** | • **Endpoint RBAC** (vd: `/admin/*`): đặt tại **Route Guard / Middleware** theo nguyên tắc **Deny-by-Default** (mặc định từ chối nếu không có grant tường minh).<br>• **Resource ABAC / IDOR** (sở hữu bản ghi) & **Business Policy**: **BẮT BUỘC đặt tại Application Use Case / Domain** (vì phải nạp Entity từ DB). | Nhồi kiểm tra quyền sở hữu bản ghi (IDOR) vào HTTP Middleware rồi query DB trong Middleware; hoặc quên deny-by-default. |
| **3. Request / Trace ID** | Sinh hoặc tiếp nhận ID tại biên ngoài, gắn vào Context và lan truyền xuyên suốt mọi log và response header. | Sinh mới ở từng Controller hoặc không truyền vào tầng sâu. |
| **4. Logging (3 Cấp độ)** | • **Request Log** (method, status, latency): *Middleware*.<br>• **Application Log** (luồng Use Case): *Application Service*.<br>• **Audit Log** (ai đổi dữ liệu gì, delta thế nào): **Application / Domain Event Listener**. | **CẤM** dùng HTTP Middleware để ghi Audit Log nghiệp vụ (Middleware không biết data delta thực sự trong DB). |
| **5. Monitoring & Tracing** | Metrics cục bộ (RPS, latency) thu ở Middleware/Instrumentation; **Distributed Tracing** liên dịch vụ cần lan truyền **Trace Context** (chuẩn W3C `traceparent`). | Tưởng ghi log thời gian ở 1 Middleware là đủ thay thế Distributed Tracing. |
| **6. Rate Limiting** | Single-instance: in-memory Middleware. Multi-instance / Cluster: **Bắt buộc** dùng **API Gateway / Reverse Proxy** hoặc **Distributed Store**. Áp dụng **Operation-level Throttling** riêng cho tác vụ nhạy cảm (xác thực OTP, quên mật khẩu). | Dùng bộ đếm in-memory cục bộ khi chạy nhiều replica; hoặc áp chung 1 ngưỡng lỏng cho cả endpoint nhạy cảm. |
| **7. CORS & Global Error** | • **CORS:** Chính sách bảo mật của *trình duyệt* (cấu hình ở Web Server/Gateway/Middleware).<br>• **Global Error:** Vỏ bọc chuẩn hóa lỗi và che stack trace (xem Veto Rule Rollback tại [Mục 7.5](#75-mối-quan-hệ-sống-còn-transaction-rollback--global-error-handler)). | Coi CORS là cơ chế bảo mật thay cho Backend Auth; hoặc để Global Error Handler tự rollback DB Transaction. |

* **Thứ tự An toàn bên trong 1 HTTP Pipeline (Security-First Ordering):** Dù không áp đặt thứ tự giữa *Middleware vs Filter vs Interceptor*, nhưng bên trong cùng một pipeline xử lý request, thứ tự chạy bắt buộc ưu tiên bảo vệ tài nguyên từ ngoài vào trong: `Global Error Envelope → Request ID / Logging → Rate Limit, Payload Size Limit & CORS → Authentication → Endpoint Authorization (Deny-by-Default) → Body Parse & Schema Validation → Controller`. *(Đặt Body Parser trước Rate/Size Limit sẽ tạo lỗ hổng DoS tràn RAM.)*

### 10.3. Năm Phạm Vi Xử Lý Xuyên Suốt (The 5 Scope Levels)

Tránh tư duy "cái gì xuyên suốt cũng nhét vào 1 HTTP Middleware", phân bổ đúng theo 5 phạm vi:
1. **Infrastructure / Edge Level:** TLS termination, Reverse Proxy, WAF, Global Rate Limiting, CORS pre-flight.
2. **Request Pipeline Level:** Request ID, Request Logging, Authentication, Endpoint RBAC, Request Metrics, Global Error Envelope.
3. **Application Level:** Resource Authorization (IDOR), Application Logging, Use Case Timing, Audit Events, Transaction Scope (`UnitOfWork`).
4. **Domain Level:** Domain Invariants, Business State Transitions, Domain Events.
5. **Observability Infrastructure:** Log Aggregation, Metrics Collection, Distributed Tracing Collector, Alerting.

### 10.4. Tính Trung Lập Framework & Hệ Thống Non-Web

* **Không quy định cứng:** Không ép mọi dự án phải có thư mục tên `middleware/`; không ép mỗi concern phải tách thành 1 file/class riêng (Level 1–2 được gộp gọn); không ép AuthN và AuthZ nằm chung một nơi.
* **Hỗ trợ Non-Web Runtimes:** Ứng dụng CLI, Cron Job, Message Consumer, Desktop hay Embedded không có HTTP Middleware Pipeline → xử lý Cross-cutting Concerns bằng **Decorator Pattern, Pipeline Behavior, AOP hoặc Event Listeners**.

### 10.5. Khung Quy Chuẩn RFC 2119 & Checklist Kiểm Toán Xử Lý Xuyên Suốt

* **`REQ-MID-01` (MUST):** Cấm tuyệt đối triển khai business logic, tính toán nghiệp vụ hoặc thay đổi trạng thái Entity trong Middleware, Filter hay Interceptor.
* **`REQ-MID-02` (MUST):** Tách biệt Endpoint RBAC (Pipeline/Guard) với Resource-level Authorization / IDOR (Application Use Case).
* **`REQ-MID-03` (MUST):** Mọi request vào hệ thống phải có Request/Trace ID lan truyền đồng nhất xuyên suốt tới toàn bộ log.
* **`REQ-MID-04` (MUST):** Cấm dùng HTTP Middleware ghi Audit Log nghiệp vụ; Audit Log phải xuất phát từ Application Layer hoặc Domain Event.
* **`REQ-MID-05` (MUST):** Global Error Handler chỉ định dạng và che giấu lỗi nội bộ; tuyệt đối không quản lý hay rollback Database Transaction.
* **`REQ-MID-06` (MUST — Network API):** Bảo đảm Security-First Pipeline Ordering (Error Envelope ngoài cùng, Rate/Size Limit trước Body Parser), Deny-by-Default cho Endpoint AuthZ và Operation-level Throttling cho các tác vụ nhạy cảm.

**Checklist Kiểm Toán Xử Lý Xuyên Suốt (6 Tiêu chí):**
1. [ ] Middleware/Interceptor có hoàn toàn sạch bóng logic nghiệp vụ và truy vấn bảng Domain không?
2. [ ] Kiểm tra quyền sở hữu bản ghi (IDOR) có đặt đúng tại Application Use Case không?
3. [ ] Toàn bộ câu log trong cùng 1 request có gắn đồng nhất `requestId` / `traceId` không?
4. [ ] Audit Log nghiệp vụ có được sinh từ Application/Domain thay vì HTTP Middleware không?
5. [ ] Hệ thống chạy nhiều instance có chuyển Rate Limiting sang Gateway/Distributed Store thay vì in-memory không?
6. [ ] Với Worker/Cron/CLI, các tác vụ cắt ngang có dùng cơ chế phù hợp (Decorator/Pipeline Behavior) thay vì giả lập HTTP Middleware không?

---

## 11. Controller Rules & Protocol Adaptation *(Capability-Scoped: Network/UI Entrypoints)*

*(Ranh giới tổng thể giữa Router, Controller và Use Case xem tại [Mục 5.2](#52-quyền-sở-hữu-quyết-định-decision-ownership--bài-toán-post-orders) và [Mục 8.1](#81-bản-chất--phân-biệt-bộ-tứ-router-controller-request-handler-middleware). Mục này quy chuẩn hóa kỷ luật chuyển đổi giao thức và hợp đồng đầu vào/đầu ra tại Controller.)*

### 11.1. Vai Trò "Thin Controller" & Ranh Giới Chuyển Đổi Dữ Liệu
* **Luồng chuẩn:** `Raw Request → Extract & Validate Input DTO → Build Command/Query → Call Use Case → Map Output to Response DTO`.
* **Phân biệt 3 đối tượng tại biên Controller:**
  * **Request/Response DTO:** Gắn với giao thức ngoài (JSON/GraphQL/gRPC payload), chỉ chứa đúng trường client được phép gửi/nhận theo Strict Allow-list ([Mục 9.2](#92-phòng-thủ-đa-lớp-defense-in-depth--chống-race-condition)).
  * **Command / Query:** Biểu diễn ý định hành động nghiệp vụ thuần túy truyền vào Application Layer (không chứa `req`, `res`, headers thô hay cookie).
  * **Domain Entity:** Đối tượng nghiệp vụ lõi — **cấm tuyệt đối** nhận trực tiếp từ Request hay trả trực tiếp ra Response.
* **Nơi kiểm tra Input Validation:** Controller gọi Validator hoặc tiếp nhận dữ liệu đã qua Schema Guard ở Pipeline; bắt buộc bảo đảm mọi dữ liệu đi vào Use Case đã tuân thủ Input Contract.
* **Chuyển tiếp Metadata giao thức (Idempotency-Key):** Với các lệnh ghi trọng yếu (`POST /orders`, `POST /payments`), Controller trích xuất `Idempotency-Key` từ Header và đóng gói vào Command truyền xuống Use Case (để Use Case không phải tự đọc HTTP Header).

### 11.2. Ranh Giới Phân Trang, Sắp Xếp & Lọc (Pagination, Sorting & Filtering)
* **Trung lập giao thức:** Controller (hoặc Entrypoint tương ứng ở Mobile/Desktop/RPC) trích xuất tham số phân trang, sắp xếp và lọc từ giao thức ngoài và đóng gói thành đối tượng truy vấn chuẩn (vd: `PageQuery` gồm `limit`, `cursor/page`, `sortBy`, `filters`) trước khi truyền xuống Use Case/Read Port.
* **Chống OOM & Chống Injection:**
  * Bắt buộc áp đặt trần `maxLimit` cứng ngay tại Controller/Input Boundary để chống cạn kiệt bộ nhớ (OOM) khi client truyền `limit=999999`.
  * Tham số `sortBy` và `filter` bắt buộc đối chiếu qua **Allow-list các trường hợp lệ** (cấm truyền thẳng tên cột từ client xuống tầng truy vấn DB).
  * Tầng Domain tuyệt đối không chứa logic phân trang gắn với Query String. *(Chi tiết tối ưu Offset vs Cursor/Keyset cho bảng lớn nằm tại Mục 16.)*

### 11.3. Khung Quy Chuẩn RFC 2119 & Checklist Kiểm Toán Controller
* **`REQ-CTL-01` (MUST):** Controller chỉ đóng vai trò Adapter chuyển đổi giao thức; cấm chứa quy tắc nghiệp vụ, tính toán giá trị, truy vấn DB trực tiếp hoặc quản lý Transaction.
* **`REQ-CTL-02` (MUST):** Cấm truyền trực tiếp raw request object (`body`, `params`, `headers`) vào Use Case; bắt buộc ánh xạ qua Input DTO / Command sạch.
* **`REQ-CTL-03` (MUST):** Mọi endpoint trả danh sách phải áp đặt trần `maxLimit` và kiểm soát `sortBy`/`filter` bằng Allow-list ngay tại biên tiếp nhận.
* **`REQ-CTL-04` (MUST):** Controller không tự viết lặp `try/catch` định dạng lỗi giao thức; để ngoại lệ nổi lên Global Error Handler ([Mục 7.4](#74-xử-lý-lỗi-tập-trung-centralized-error-flow)).

**Checklist Kiểm Toán Controller (5 Tiêu chí):**
1. [ ] Controller có hoàn toàn sạch bóng logic nghiệp vụ, gọi Repository và quản lý Transaction không?
2. [ ] Mọi đầu vào từ client có được chuyển qua Input DTO / Command thay vì truyền raw request xuống Use Case không?
3. [ ] Đầu ra có đi qua Response DTO tối thiểu thay vì serialize thẳng Domain Entity / Persistence Model không?
4. [ ] Các API danh sách có khóa trần `maxLimit` và allow-list cho `sortBy`/`filter` không?
5. [ ] Controller có giữ đúng nguyên tắc không nuốt lỗi hoặc lặp `try/catch` thủ công không?

---

## 12. Application / Use Case Rules (Quy Tắc Điều Phối Ứng Dụng)

*(6 Nguyên tắc Use Case Orchestration xem tại [Mục 7.2](#72-chu-trình-request-đồng-bộ--điều-phối-use-case); mô hình CQRS-Lite xem tại [Mục 5.4](#54-ranh-giới-chuyên-sâu-application-vs-domain--liên-kết-nhà-chính).)*

### 12.1. Thiết Kế Use Case Chuẩn: 1 Use Case = 1 Hành Động Nghiệp Vụ
* **Định danh theo ý định (Intent-driven):** Mỗi Use Case / Handler đại diện cho đúng một hành động rõ ràng của hệ thống (vd: `CreateOrder`, `CancelReservation`, `GetOrderSummary`).
* **Phân biệt Lỗi nghiệp vụ dự kiến vs Ngoại lệ kỹ thuật:** Không dùng `try/catch` làm luồng điều khiển (Control Flow) cho các nhánh nghiệp vụ bình thường; phân định rõ Expected Business Failure (có thể trả về `Result` tường minh hoặc Domain Exception có kiểm soát) với lỗi hạ tầng bất thường.
* **Không ép pipeline cố định & Chống Passthrough rỗng:**
  * Use Case **không bắt buộc** phải gọi Domain Service hay Rule Engine nếu hành động đó không cần (vd: đổi mật khẩu, cập nhật hồ sơ cơ bản).
  * Tránh biến Use Case thành lớp trung gian rỗng chỉ chuyển tiếp 1-1 xuống Repository mà không có giá trị điều phối, kiểm tra quyền hay quản trị giao dịch (ở Level 1 được phép giản lược).

### 12.2. Trình Tự Điều Phối Chuẩn Của Write Use Case (Command) vs Read Use Case (Query)
* **Write Use Case (Command — có thay đổi trạng thái):**
  1. Nạp Aggregate / ngữ cảnh cần thiết qua Output Port.
  2. Kiểm tra **Resource-level Authorization (IDOR / Ownership)** và điều kiện ngữ cảnh ứng dụng.
  3. Kích hoạt hành vi trên **Domain Entity / Domain Service** (hoặc Rule Engine nếu có) để bảo vệ Invariants.
  4. Lưu thay đổi nguyên tử trong phạm vi **`UnitOfWork` (ACID Transaction)**.
  5. **Post-Commit Side Effects:** Các tác vụ ngoài DB (gửi email, gọi webhook, bắn thông báo) chỉ được thực thi **sau khi Transaction đã commit thành công** (hoặc ghi vào Outbox Table trong cùng Transaction theo [Mục 7.6](#76-luồng-bất-đồng-bộ--độ-tin-cậy-trong-eda-conditional-capability)) — tuyệt đối tránh gửi thông báo cho giao dịch sau đó bị rollback.
* **Read Use Case (Query — chỉ đọc):** Không tạo side-effect, không mở Write Transaction; được phép gọi **Read Port** trả thẳng Read DTO phẳng.

### 12.3. Khung Quy Chuẩn RFC 2119 & Checklist Kiểm Toán Application
* **`REQ-UC-01` (MUST):** Mỗi Use Case thể hiện một hành động nghiệp vụ tường minh, nhận Command/Query độc lập giao thức và trả Output DTO/Result thuần (không phụ thuộc HTTP/UI).
* **`REQ-UC-02` (MUST):** Write Use Case chịu trách nhiệm kiểm tra Resource-level Authorization (IDOR) trước khi biến đổi trạng thái Aggregate.
* **`REQ-UC-03` (MUST):** Các side-effect ngoài cơ sở dữ liệu (email, push notification, external API) không được thực thi bên trong DB Transaction hoặc trước khi commit thành công (trừ cơ chế Outbox).
* **`REQ-UC-04` (SHOULD):** Tách bạch Command (Write) và Query (Read); không tạo Use Case passthrough rỗng không mang lại giá trị kiến trúc.

**Checklist Kiểm Toán Application (5 Tiêu chí):**
1. [ ] Use Case có hoàn toàn độc lập với giao thức HTTP/UI (có thể gọi lại từ CLI, Worker hoặc Unit Test) không?
2. [ ] Có kiểm tra quyền sở hữu tài nguyên (IDOR) trong Write Use Case trước khi ghi dữ liệu không?
3. [ ] Use Case có bị ép gọi Rule Engine/Domain Service hình thức hoặc bị biến thành passthrough rỗng không?
4. [ ] Có tác vụ gửi mail / gọi External API nào bị đặt bên trong DB Transaction trước lúc commit không?
5. [ ] Read Use Case có bảo đảm 100% không gây thay đổi trạng thái (side-effect-free) không?

---

## 13. Domain / Business Logic Rules (Quy Tắc Mô Hình Hóa Miền Nghiệp Vụ)

### 13.1. Hiểu Đúng "Độc Lập Hạ Tầng" (Framework-Agnostic ≠ Ép Hàm Thuần Tuyệt Đối)
* **Ý nghĩa chính xác:** Tầng Domain không được phụ thuộc vào Web Framework, ORM, Database Driver, HTTP Client hay bất kỳ thư viện hạ tầng nào.
* **Không đánh đồng với Functional Purity cực đoan:** Domain Entity **được phép** quản lý và thay đổi trạng thái nội tại thông qua các Domain Methods có kiểm soát (mutable state có bảo vệ Invariant) và ghi nhận Domain Events.
* **Tính Tất Định (Deterministic Testability):** Mọi logic Domain phụ thuộc vào **thời gian hiện tại** (`Clock`) hoặc **sinh mã ngẫu nhiên** (`IdGenerator`) phải được truyền vào qua tham số hoặc Port trừu tượng để Unit Test chạy 100% trong bộ nhớ (in-memory) với kết quả lặp lại ổn định.

### 13.2. Bốn Khối Xây Dựng Cốt Lõi Của Domain Model (Tactical Building Blocks)

| Khối Xây Dựng | Bản chất & Kỷ luật Bắt buộc | Khi nào sử dụng |
| :--- | :--- | :--- |
| **Entity** | Có **Identity** duy nhất và vòng đời trạng thái; tự bảo vệ Invariants trong Constructor & Domain Methods (cấm setter mở toang). Với Entity có $\ge 3$ trạng thái, bắt buộc dùng **Explicit Transition Map** (bảng chuyển trạng thái tường minh) thay vì `if/else` rải rác để chống nhảy cóc trạng thái. | Đối tượng nghiệp vụ cần theo dõi danh tính xuyên suốt thời gian (vd: `Order`, `Account`). |
| **Value Object** | **Bất biến (Immutable)**, không có ID, so sánh theo giá trị, tự validate khi khởi tạo. | Thay thế kiểu nguyên thủy (chống *Primitive Obsession*) cho `Money`, `Email`, `DateRange`, `Quantity`. |
| **Aggregate & Root** | Cụm Entity/VO gắn kết thành 1 ranh giới nhất quán; mọi thao tác ghi từ bên ngoài **bắt buộc đi qua Aggregate Root**; tham chiếu Aggregate khác **chỉ bằng ID** (không nhúng object). | Nghiệp vụ có nhiều thực thể con cùng chia sẻ 1 Invariant (vd: `Order` + `OrderItems`). Giữ Aggregate nhỏ gọn; ưu tiên **1 Transaction = 1 Aggregate**. |
| **Domain Service** | Logic nghiệp vụ in-memory không thuộc tự nhiên về 1 Entity đơn lẻ; **cấm gọi DB/I/O**. | Tính toán/chính sách trải trên nhiều Entity cùng lúc (vd: `PricingPolicy`, `TransferService`). |

### 13.3. May Đo Domain Model Theo Cấp Độ (Chống Over-Engineering)
* **Level 1 (CRUD đơn giản, ít luật):** Không bắt buộc dựng Rich Domain Model, Aggregate hay Value Object phức tạp; cho phép dùng Transaction Script gọn nhẹ.
* **Level 2–4 (Nghiệp vụ có State Machine, tính toán tiền tệ/điểm, nhiều Invariants):** Bắt buộc áp dụng Rich Domain Model để cô lập quy tắc, chống Anemic Domain Model và bảo đảm nhất quán đa kênh.

### 13.4. Khung Quy Chuẩn RFC 2119 & Checklist Kiểm Toán Domain
* **`REQ-DOM-01` (MUST):** Tầng Domain hoàn toàn độc lập với Framework, ORM, DB Driver và giao thức truyền tin; chạy Unit Test in-memory không cần DB/Network.
* **`REQ-DOM-02` (MUST — Level 2–4):** Entity/Aggregate Root tự bảo vệ toàn bộ Invariants và State Transitions qua Domain Methods; cấm để trạng thái bất hợp lệ tồn tại trong bộ nhớ.
* **`REQ-DOM-03` (MUST):** Mọi thay đổi lên thực thể con bên trong một Aggregate phải đi qua Aggregate Root; các Aggregate khác nhau chỉ tham chiếu nhau bằng ID.
* **`REQ-DOM-04` (SHOULD):** Sử dụng Value Objects bất biến cho các khái niệm miền có quy tắc/đơn vị (tiền tệ, khoảng thời gian, email) để chống *Primitive Obsession*.
* **`REQ-DOM-05` (MUST):** Trừu tượng hóa nguồn không tất định (`Clock`, `IdGenerator`) khi Domain logic phụ thuộc thời gian hoặc định danh sinh mới.

**Checklist Kiểm Toán Domain (5 Tiêu chí):**
1. [ ] Toàn bộ mã trong `domain/` có chạy Unit Test thành công mà không cần khởi chạy DB hay Server không?
2. [ ] Có Entity nào bị biến thành Anemic Model (chỉ có getter/setter mở toang, logic nằm ngoài Service) ở dự án Level 2–4 không?
3. [ ] Thao tác sửa thực thể con có bị gọi tắt bỏ qua Aggregate Root hoặc nhúng chéo 2 Aggregate vào nhau không?
4. [ ] Các khái niệm như tiền tệ, đơn vị, khoảng thời gian có bị truyền bằng số/chuỗi thô rải rác (Primitive Obsession) không?
5. [ ] Domain có gọi trực tiếp `Date.now()` / `random()` cứng gây test chập chờn (flaky tests) không?

---

## 16. Repository & Data Access Rules *(Capability-Scoped: Persistence)*

*(Nguyên tắc DIP và vị trí Interface xem tại [Mục 5.4](#54-ranh-giới-chuyên-sâu-application-vs-domain--liên-kết-nhà-chính) và [Mục 6.4](#64-bộ-ba-mô-hình-dữ-liệu-data-model-trinity--chiến-lược-may-đo). Mục này quy chuẩn hóa thiết kế Repository và tối ưu hóa truy vấn.)*

### 16.1. Thiết Kế Repository Theo Nghiệp Vụ (Chống CRUD Rập Khuôn)
* **Không ép bộ hàm CRUD rập khuôn:** Tuyệt đối không mặc định mọi Repository đều phải phơi đủ `find/create/update/delete/query`. Thiết kế phương thức bám sát ngôn ngữ miền của Aggregate Root (vd: `findPendingByCustomer`, `save`) hoặc Read Port chuyên biệt (CQRS-Lite).
* **Tách rạch ròi Port vs Data Mapper / Implementation:**
  * *Port (Core):* Nhận/trả Domain Entity (Write) hoặc Read DTO phẳng (Read); không để lọt kiểu dữ liệu ORM/SQL.
  * *Implementation (Infrastructure):* Thực hiện truy vấn kỹ thuật (`WHERE`, `ORDER BY`, `LIMIT`, `JOIN` nội bộ module) và ánh xạ `Persistence Model ↔ Domain Entity`; **cấm** tự mở Transaction độc lập khi nhiều Repository tham gia cùng 1 Use Case ([Mục 7.3](#73-quản-trị-giao-dịch--mẫu-unit-of-work-transaction-management)).

### 16.2. Tiêu Chuẩn Truy Vấn Hiệu Năng Cao (Pagination & N+1 Prevention)
* **Chống N+1 Query:** Khi nạp danh sách có quan hệ con trong cùng module, bắt buộc dùng Batch Loading (`WHERE id IN (...)`) hoặc Join hợp lệ thay vì chạy câu query lặp bên trong vòng `for`.
* **Offset vs Cursor (Keyset) Pagination:**
  * Bảng nhỏ/trung bình hoặc cần nhảy trang tùy ý: Cho phép Offset-based Pagination (vẫn phải áp `maxLimit` từ Mục 11.2).
  * **System Scale Trigger (`> 100.000` bản ghi hoặc feed vô hạn):** Bắt buộc ưu tiên **Cursor-based (Keyset) Pagination** (kèm Index phù hợp trên cột sắp xếp) để tránh suy giảm I/O tuyến tính và lệch trang khi có dữ liệu mới chèn vào.
* **Query Object / Specification:** Khi tiêu chí lọc trở nên phức tạp (> 4 tham số tùy chọn), đóng gói điều kiện thành Query Object / Specification thay vì đẻ hàng chục hàm `findByAAndBOrC(...)`.

### 16.3. Khung Quy Chuẩn RFC 2119 & Checklist Kiểm Toán Repository
* **`REQ-REP-01` (MUST — Level 2–4):** Domain và Use Case truy xuất dữ liệu qua Repository/Read Port Interface; không gọi trực tiếp DB Driver/ORM; Interface không rò rỉ kiểu ORM.
* **`REQ-REP-02` (MUST):** Thiết kế phương thức Repository theo nhu cầu Aggregate/Use Case; không phơi hàm ghi/xóa thừa thãi không cần thiết.
* **`REQ-REP-03` (MUST):** Triệt tiêu N+1 Query trên mọi truy vấn danh sách bằng Batch Loading hoặc Join nội bộ module; cấm JOIN xuyên bảng module khác (`REQ-MOD-03`).
* **`REQ-REP-04` (SHOULD — Scale Trigger):** Áp dụng Cursor/Keyset Pagination cho các tập dữ liệu lớn (`> 100.000` bản ghi) và dùng Query Object cho bộ lọc đa điều kiện.

**Checklist Kiểm Toán Repository (4 Tiêu chí):**
1. [ ] Repository Interface có sạch bóng kiểu ORM/SQL và chỉ cung cấp đúng thao tác miền cần thiết không?
2. [ ] Có vòng lặp nào đang gọi query DB bên trong gây lỗi N+1 không?
3. [ ] Danh sách bảng lớn (`> 100K` dòng) đã chuyển sang Cursor/Keyset Pagination kèm Index chưa?
4. [ ] Repository có tự ý mở/commit Transaction riêng lẻ hoặc chứa logic tính toán chính sách kinh doanh không?

---

## 17. Database Interaction, Concurrency & Transaction Scope *(Capability-Scoped: Persistence)*

*(Quản trị phạm vi Transaction bằng `UnitOfWork` và quy tắc Rollback Happens First xem tại [Mục 7.3](#73-quản-trị-giao-dịch--mẫu-unit-of-work-transaction-management) & [Mục 7.5](#75-mối-quan-hệ-sống-còn-transaction-rollback--global-error-handler). Mục này quy chuẩn hóa toàn vẹn lưu trữ, Isolation Levels, Locking, Idempotency và Distributed Saga.)*

### 17.1. Toàn Vẹn Dữ Liệu, Isolation Levels & Connection Pooling
* **Ràng buộc vật lý (Schema Integrity):** Toàn bộ tính toàn vẹn cơ bản (`PRIMARY KEY`, `FOREIGN KEY`, `UNIQUE`, `CHECK`, `NOT NULL`) bắt buộc được khai báo và quản lý qua Migration có phiên bản, không chỉ tin vào code tầng trên.
* **Cảnh báo Isolation Levels (Không suy đoán theo tên chuẩn SQL):**
  * Tên gọi Isolation Level khác nhau đáng kể giữa các hệ quản trị CSDL: *Read Committed* (mặc định phổ biến) **không chặn được Lost Update hay Write Skew**; *Repeatable Read* (Snapshot Isolation) **vẫn không chặn được Write Skew** (2 giao dịch cùng đọc điều kiện rồi ghi vào 2 dòng khác nhau làm vỡ bất biến đa dòng).
  * Với bất biến đa dòng/tài chính nhạy cảm, bắt buộc xác minh hành vi thực tế của DB đang dùng và áp dụng **Serializable Isolation** hoặc **Explicit Row Locking** (cộng thêm chiến lược retry khi gặp serialization failure).
* **Connection Pooling (`CCU >= 500`):** Bắt buộc cấu hình giới hạn kích thước Connection Pool, acquire timeout và idle timeout phù hợp năng lực DB để chống sập CSDL do cạn kiệt kết nối.

### 17.2. Ma Trận 3 Chiến Lược Kiểm Soát Đồng Thời (Concurrency Control)
Không áp đặt máy móc Optimistic Locking (`version`) cho mọi Entity. Chọn đúng chiến lược theo bản chất xung đột:

| Chiến lược | Cơ chế | Khi nào sử dụng | Kỷ luật An toàn Bắt buộc |
| :--- | :--- | :--- | :--- |
| **1. Atomic Conditional Update** *(Ưu tiên số 1)* | Cập nhật trực tiếp có điều kiện nguyên tử (`SET stock = stock - qty WHERE id = :id AND stock >= qty`). | Trừ tồn kho, trừ số dư, giới hạn slot/quota trên 1 dòng. | Kiểm tra `rowsAffected === 1`; nếu bằng 0 → trả lỗi nghiệp vụ hết tài nguyên. |
| **2. Optimistic Locking** | Thêm cột `version` (hoặc timestamp/etag), kiểm tra `WHERE id = :id AND version = :oldVersion`. | Thực thể có trạng thái chia sẻ với mức tranh chấp **thấp–trung bình**. | Khi xung đột (`rowsAffected === 0`): **Cấm auto-retry mù quáng!** Phải **nạp lại dữ liệu mới nhất và đánh giá lại điều kiện nghiệp vụ** trước khi thử lại (hoặc trả lỗi `409 Conflict`). |
| **3. Pessimistic Locking** | Khóa dòng độc quyền (`SELECT ... FOR UPDATE`) trong phạm vi Transaction. | Tranh chấp **cực cao** hoặc giao dịch tài chính cần khóa chặt nhiều dòng. | **Chống Deadlock:** Khi khóa nhiều bản ghi, bắt buộc khóa theo **thứ tự ID tăng dần cố định**; giữ Transaction ngắn tối đa và đặt Lock Timeout. |

### 17.3. Idempotency Key Chuẩn Production & Distributed Lock Cho Job Nền
* **Idempotency Key (Lệnh ghi trọng yếu & Webhook):**
  1. **Primary/Master DB Only:** Bắt buộc đọc và ghi bảng Idempotency Key trên **Primary/Master DB** — cấm đọc từ Read Replica vì replication lag sẽ làm request retry lọt qua và chạy trùng.
  2. **Persist & Replay Result:** Lưu khóa kèm trạng thái (`IN_PROGRESS` / `COMPLETED`) và kết quả (hoặc ID kết quả) để khi retry trả về đúng kết quả ban đầu mà không chạy lại side-effect.
  3. **Retention & Batch Purge:** Bắt buộc có chính sách dọn dẹp theo lô (batch purge) các bản ghi Idempotency quá hạn để chống phình DB vô hạn.
* **Distributed Lock cho Scheduled Jobs (Multi-instance):** Khi Cron/Job nền chạy trên nhiều replica, dùng cơ chế khóa phân tán (skip-on-locked) để bảo đảm tối đa 1 instance thực thi cùng lúc; bắt buộc đặt trần **`lockAtMostFor`** (chống kẹt khóa vĩnh viễn khi node giữ khóa crash) và xác nhận đang giữ khóa (`assertLocked`). *Lưu ý: Distributed Lock chỉ tránh chạy trùng lịch, **không thay thế** ACID Transaction hay Idempotency.*

### 17.4. Distributed Saga & Sub-Transaction Barrier *(Conditional — Chỉ Level 4 / Multi-DB)*
* **Tách rạch ròi với Local ACID:** Hệ thống dùng 1 cơ sở dữ liệu đơn nhất **không mặc nhiên cần Saga** (dùng Local ACID Transaction). Chỉ kích hoạt Saga / Durable Workflow khi một quy trình bắt buộc vượt ranh giới **nhiều cơ sở dữ liệu hoặc dịch vụ độc lập**.
* **Compensating Action & Barrier:** Mọi bước tiến (Forward Action) phải có hành động bù trừ (**Compensating Action**) mang tính lũy đẳng (idempotent) và cơ chế **Sub-Transaction Barrier** để chặn 3 dị thường phân tán: *(1) Empty Compensation* (lệnh hủy đến trước lệnh tạo), *(2) Hanging / Late Forward* (lệnh tạo đến muộn sau khi đã hủy), *(3) Duplicate Retry*.

### 17.5. Khung Quy Chuẩn RFC 2119 & Checklist Kiểm Toán Database & Concurrency
* **`REQ-DB-01` (MUST):** Toàn vẹn cấu trúc quản lý qua Migration (`PK/FK/UNIQUE/CHECK`); xác minh hành vi Isolation Level thực tế của DB (không đoán theo tên); cấu hình Connection Pool khi `CCU >= 500`.
* **`REQ-DB-02` (MUST — Shared State):** Chọn đúng cơ chế Concurrency Control (Atomic Update / Optimistic Locking / Pessimistic Locking); khi xung đột Optimistic bắt buộc reload & re-evaluate trước khi retry; khóa nhiều dòng theo thứ tự ID cố định để chống Deadlock.
* **`REQ-DB-03` (MUST — Financial/Webhook):** Bảng Idempotency Key bắt buộc đọc/ghi trên Primary DB (tránh replication lag), trả lại kết quả cũ khi retry và có chính sách Retention/Batch Purge.
* **`REQ-DB-04` (MUST — Multi-instance Jobs):** Scheduled Job chạy đa replica phải có Distributed Lock kèm trần `lockAtMostFor` và kiểm tra giữ khóa.
* **`REQ-DB-05` (MUST — Conditional Multi-DB):** Chỉ áp dụng Saga khi vượt ranh giới 1 ACID DB; mọi bước phải có Compensating Action lũy đẳng và Sub-Transaction Barrier chống Empty Compensation / Hanging.

**Checklist Kiểm Toán Database & Concurrency (6 Tiêu chí):**
1. [ ] Các ràng buộc `UNIQUE`, `CHECK`, `FK` đã được chốt ở tầng Migration DB chưa?
2. [ ] Có thao tác tài chính / bất biến đa dòng nào đang chạy mặc định ở `Read Committed` mà dễ bị Lost Update hoặc Write Skew không?
3. [ ] Khi gặp xung đột Optimistic Locking, code có reload & re-evaluate nghiệp vụ trước khi retry (thay vì retry mù quáng) không?
4. [ ] Thao tác khóa nhiều dòng (`FOR UPDATE`) có sắp xếp khóa theo thứ tự ID cố định và đặt Lock Timeout không?
5. [ ] Idempotency Key có đọc/ghi trên Primary DB và có lịch dọn dẹp (Retention Purge) chưa?
6. [ ] *(Nếu đa DB/Saga)* Compensating Actions có lũy đẳng và chặn được Empty Compensation / Late Forward chưa?

---

## 21. Error Handling & Exception Mapping *(Universal — Error Taxonomy & Contract)*

*(Cơ chế vỏ bọc Global Error Handler và Veto Rule Rollback Happens First xem tại [Mục 7.4](#74-xử-lý-lỗi-tập-trung-centralized-error-flow) & [Mục 7.5](#75-mối-quan-hệ-sống-còn-transaction-rollback--global-error-handler). Mục này chuẩn hóa phân loại lỗi độc lập công nghệ và hợp đồng phản hồi lỗi.)*

### 21.1. Phân Loại 5 Nhóm Lỗi Chuẩn (Protocol-Agnostic Error Taxonomy)
Tầng Core chỉ ném Exception thuộc 5 nhóm trừu tượng; tầng Presentation ánh xạ sang mã trạng thái giao thức (HTTP/gRPC/CLI exit code) tương ứng:

| Nhóm Lỗi | Bản chất | Ánh xạ HTTP tham chiếu *(khi dùng HTTP API)* | Ghi chú Bảo mật & Nghiệp vụ |
| :--- | :--- | :---: | :--- |
| **1. Input / Validation Error** | Dữ liệu sai định dạng, thiếu trường, vượt trần kích thước. | `400 Bad Request` | Chuẩn hóa mọi lỗi của thư viện validator về 1 dạng duy nhất (không rò rỉ lỗi thô của thư viện). |
| **2. AuthN / AuthZ Error** | Chưa xác thực / token hết hạn / không đủ quyền. | `401` / `403` | Không tiết lộ thông tin giúp dò tài khoản tồn tại hay cấu trúc quyền nội bộ. |
| **3. Business / Domain Error** | Không tìm thấy tài nguyên, xung đột trạng thái, vi phạm Invariant hoặc Rule. | `404` / `409` / `422` | Chọn mã nhất quán theo hợp đồng API (không ép cứng `422` cho mọi từ chối nghiệp vụ). |
| **4. External / Infra Error** | Dịch vụ ngoài timeout, lỗi mạng, quá tải tạm thời. | `502` / `503` / `504` | Có thể kèm gợi ý retry (`Retry-After`) nếu thao tác an toàn để thử lại. |
| **5. Unexpected System Error** | Lỗi lập trình ngoài dự kiến, lỗi DB nội bộ. | `500 Internal Server Error` | **Bắt buộc Security Masking:** ẩn 100% stack trace, SQL, tên bảng trên Production; chỉ trả mã `requestId` để tra log. |

### 21.2. Hợp Đồng Lỗi Chuẩn Hóa (Standard Error Contract)
Mọi phản hồi lỗi qua API phải tuân theo một cấu trúc thống nhất (khuyến nghị chuẩn **RFC 7807 — Problem Details** hoặc cấu trúc tương đương gồm tối thiểu: `code` định danh ổn định bằng máy đọc được như `INSUFFICIENT_STOCK`, `message` thân thiện, `details` chi tiết theo trường khi lỗi validation, và `requestId` / `traceId` để truy vết).

### 21.3. Khung Quy Chuẩn RFC 2119 & Checklist Kiểm Toán Lỗi
* **`REQ-ERR-03` (MUST):** Chuẩn hóa toàn bộ lỗi về 5 nhóm Error Taxonomy và trả về Error Contract nhất quán mang mã lỗi định danh (`code`) + `requestId`; cấm trả chuỗi text tự do hoặc exception thô của thư viện.
* **`REQ-ERR-04` (MUST):** Tách biệt mã lỗi Domain khỏi mã trạng thái giao thức (HTTP/gRPC/CLI); ánh xạ lỗi tập trung tại Presentation Boundary.

**Checklist Kiểm Toán Lỗi (3 Tiêu chí):**
1. [ ] Mọi lỗi từ thư viện validation/ORM có được ánh xạ sang Error Contract thống nhất (không lộ tên thư viện hay schema DB) không?
2. [ ] Phản hồi lỗi `500` trên Production có ẩn hoàn toàn stack trace và luôn đính kèm `requestId` không?
3. [ ] Mã lỗi nghiệp vụ (`code`) có nhất quán, ổn định để client xử lý theo mã thay vì parse chuỗi `message` không?

---

## 24. API Contract Rules *(Capability-Scoped: Network API & Webhooks)*

*(Phân định 3 loại Contract: **API Contract (§24)** trả lời "Giao tiếp qua mạng tuân theo giao thức/endpoint nào?"; **Module Contract (§25)** trả lời "Module công bố interface nội bộ nào?"; **Data Contract (§26)** trả lời "Dữ liệu trao đổi có cấu trúc, ngữ nghĩa và SLA chất lượng gì?".)*

### 24.1. Contract-First, Automated Linting & Breaking-Change CI Gate
* **Contract-First:** Mọi API công khai hoặc liên dịch vụ phải có đặc tả hợp đồng tường minh (Endpoint/RPC Method, Auth/Headers, Input Schema, Output Schema, Error Codes) **trước khi bắt đầu triển khai mã nguồn**.
* **Automated Linting & Breaking-Change Detection:** Ở Level 2–4, đặc tả API phải được kiểm tra tự động trên CI để phát hiện sai chuẩn thiết kế (naming, error schema) và **chặn mọi Breaking Change ngoài ý muốn** (so sánh bản hiện tại với nhánh chính; phân biệt *Wire/JSON Compatibility* — phá vỡ dữ liệu truyền tải — với *Source Compatibility* — phá vỡ code sinh tự động).
* **Webhook Contract & HMAC Verification (Gateway §0.2):** Mọi Webhook đầu vào từ đối tác trọng yếu bắt buộc xác thực chữ ký mật mã **HMAC Signature** kèm kiểm tra cửa sổ thời gian (**Timestamp**) chống tấn công phát lại (Replay Attack) trước khi đi vào xử lý nghiệp vụ.

### 24.2. Versioning, Deprecation & Consumer-Driven Contract Testing
* **Quản trị Tiến hóa:** Thay đổi tương thích ngược (thêm trường optional, thêm endpoint) giữ nguyên phiên bản; thay đổi phá vỡ bắt buộc **tăng Version** hoặc duy trì **chu kỳ Deprecation / Sunset** minh bạch cho các bên tiêu thụ nâng cấp.
* **Consumer-Driven Contract Testing (Level 3–4):** Khi một API có nhiều Consumer độc lập, áp dụng kiểm thử hợp đồng hướng Consumer (Consumer định nghĩa kỳ vọng tối thiểu, Provider tự động xác minh trên CI) để phát hiện sớm vỡ hợp đồng mà không cần dựng toàn bộ môi trường E2E nặng nề.

### 24.3. Khung Quy Chuẩn RFC 2119 & Checklist Kiểm Toán API Contract
* **`REQ-API-01` (MUST):** Mọi API công khai/liên dịch vụ phải có đặc tả hợp đồng tường minh (Input, Output, Error Contract) trước khi triển khai; Webhook trọng yếu bắt buộc xác thực HMAC Signature + Timestamp.
* **`REQ-API-02` (MUST — Level 2–4):** Tích hợp Contract Linting và Automated Breaking-Change Detection trên CI; mọi Breaking Change phải tăng Version hoặc tuân thủ chu kỳ Sunset.
* **`REQ-API-03` (SHOULD — Level 3–4):** Áp dụng Consumer-Driven Contract Testing cho các API phục vụ nhiều dịch vụ/đội ngũ độc lập.

**Checklist Kiểm Toán API Contract (4 Tiêu chí):**
1. [ ] Đặc tả API có định nghĩa đầy đủ Input, Output, Error Codes và Auth trước khi viết code không?
2. [ ] CI có tự động chặn Breaking Change (xóa trường bắt buộc, đổi kiểu/ngữ nghĩa) so với nhánh chính không?
3. [ ] Mọi Webhook đầu vào trọng yếu đã xác thực chữ ký HMAC + Timestamp trước khi parse/xử lý chưa?
4. [ ] Các thay đổi phá vỡ có tăng phiên bản hoặc thông báo Deprecation/Sunset đúng hạn không?

---

## 25. Module Contract Rules *(Capability-Scoped: Modular Monolith / Multi-Module)*

*(Cơ chế đóng gói thư mục `contracts/` và cấm import nội bộ xem tại [Mục 4.2](#42-ranh-giới-đóng-gói-public-contracts-vs-private-internal). Mục này quy định phạm vi công khai tối thiểu của Module Contract.)*

### 25.1. Phạm Vi Công Khai Tối Thiểu (Minimal Public Surface)
* **Chống phình to `contracts/`:** Thư mục/package `contracts/` của mỗi module chỉ được phép công bố đúng 4 thành phần tối thiểu mà module khác thực sự cần:
  1. **Public Service Ports / Commands & Queries:** Giao diện năng lực module cung cấp cho bên ngoài.
  2. **Contract DTOs:** Kiểu dữ liệu truyền tin tối giản cho giao tiếp liên module.
  3. **Integration / Public Domain Events:** Sự kiện nghiệp vụ phát ra cho các module khác lắng nghe.
  4. **Public Error Codes:** Danh mục mã lỗi định danh mà bên gọi cần xử lý.
* **Cấm phơi bày nội bộ:** Không đưa DTO nội bộ, Helper, Repository Interface nội bộ hay Implementation vào `contracts/`.
* **Không ép cứng Mock Provider:** Bỏ quy định máy móc *"mọi module đều phải có Mock Provider riêng"*; Test Doubles (Mock/Stub/Fake) chỉ tạo khi có nhu cầu phát triển song song hoặc kiểm thử cô lập thực sự (chi tiết tại Mục 30).

### 25.2. Khung Quy Chuẩn RFC 2119 & Checklist Kiểm Toán Module Contract
* **`REQ-MCT-01` (MUST — Level 2–4):** Mỗi module chỉ công bố bề mặt tối thiểu (Public Ports, Contract DTOs, Public Events, Error Codes) trong `contracts/`; cấm phơi bày thành phần nội bộ.
* **`REQ-MCT-02` (SHOULD — Level 3–4):** Ranh giới Module Contract phải được kiểm chứng tự động bằng Architecture Test trên CI (liên kết [Mục 6.5](#65-thực-thi-tự-động--cơ-chế-chốt-chặn-không-lùi-ratchet-mechanism)).

**Checklist Kiểm Toán Module Contract (3 Tiêu chí):**
1. [ ] `contracts/` có chỉ chứa đúng các kiểu/giao diện mà module khác thực sự đang sử dụng không?
2. [ ] Có Implementation hoặc DTO chỉ dùng nội bộ nào bị bỏ nhầm vào `contracts/` không?
3. [ ] Architecture Test trên CI có chặn được import trái phép vượt qua Module Contract không?

---

## 26. Data Contract Rules *(Universal — Boundary Data & Schema Evolution)*

### 26.1. Bốn Trụ Cột Của Data Contract (Vượt Xa Schema Kỹ Thuật Thuần Túy)
Một Data Contract trao đổi dữ liệu qua ranh giới (liên module, Event Broker, hoặc kho dữ liệu phân tích) phải làm rõ 4 yếu tố:
1. **Schema & Types:** Tên trường, kiểu dữ liệu, nullability, định dạng chuẩn (ISO-8601, ISO-4217).
2. **Semantic Meaning & Units:** Ý nghĩa nghiệp vụ và đơn vị đo tường minh (tránh lệch nghĩa ngầm giữa `employeeId` và `userId`, hoặc giữa tiền đơn vị *đồng* vs *cent*, giá *trước thuế* vs *sau thuế*).
3. **Data Quality Constraints:** Ràng buộc miền giá trị, tập enum cho phép, tính duy nhất.
4. **Ownership & SLA (Level 3–4):** Chủ sở hữu dữ liệu và cam kết độ tươi mới (Freshness) đối với luồng sự kiện/báo cáo dùng chung.

### 26.2. Schema Evolution & Chế Độ Tương Thích (Compatibility Modes)
* **Cấm rò rỉ mô hình nội bộ:** Tuyệt đối cấm truyền trực tiếp Domain Entity hoặc Persistence Model xuyên qua Data Contract của module/dịch vụ khác.
* **Schema Compatibility Modes (cho Event Stream / Shared Data — Level 3–4):** Quản lý phiên bản schema qua cơ chế đăng ký & kiểm tra tương thích tường minh:
  * **`BACKWARD`** *(Mặc định tối thiểu)*: Consumer mới đọc được dữ liệu do Producer cũ phát ra (cho phép xóa trường hoặc thêm trường optional có giá trị mặc định).
  * **`FORWARD`**: Consumer cũ vẫn đọc được dữ liệu do Producer mới phát ra.
  * **`FULL`** *(Bắt buộc cho Zero-Downtime Rolling Deploy)*: Tương thích hai chiều (`BACKWARD + FORWARD`), cho phép nâng cấp Producer và Consumer theo bất kỳ thứ tự nào.

### 26.3. Khung Quy Chuẩn RFC 2119 & Checklist Kiểm Toán Data Contract
* **`REQ-DCT-01` (MUST):** Mọi dữ liệu trao đổi qua ranh giới module/dịch vụ phải tuân theo Data Contract tường minh cả về kiểu dữ liệu lẫn **ngữ nghĩa và đơn vị**; cấm truyền Domain Entity/Persistence Model trực tiếp.
* **`REQ-DCT-02` (MUST — Level 3–4 Event/Data Stream):** Áp dụng kiểm tra Schema Compatibility tự động (tối thiểu `BACKWARD`; `FULL` khi triển khai rolling update không downtime).
* **`REQ-DCT-03` (MUST):** Cấm thay đổi ngữ nghĩa hoặc đơn vị của một trường dữ liệu hiện có mà giữ nguyên tên trường (Semantic Breaking Change).

**Checklist Kiểm Toán Data Contract (3 Tiêu chí):**
1. [ ] Các trường tiền tệ, thời gian, định danh trong Data Contract có ghi rõ đơn vị và ngữ nghĩa thống nhất không?
2. [ ] Có nơi nào đang truyền thẳng Persistence Model hoặc Domain Entity qua ranh giới module/Event không?
3. [ ] Luồng sự kiện bất đồng bộ đã khóa chế độ tương thích Schema (`BACKWARD`/`FULL`) trước khi phát hành thay đổi chưa?

---

## 27. State Management Rules *(Universal — Source of Truth & Guarded State Machines)*

### 27.1. Phân Định 4 Loại State (Là Phân Loại Trách Nhiệm ≠ 4 Tầng Kiến Trúc)
| Loại State | Phạm vi & Chủ thể Sở hữu (Source of Truth) | Quy tắc Kỷ luật Bắt buộc |
| :--- | :--- | :--- |
| **1. UI / Client State** *(N/A cho CLI/Worker)* | Trạng thái giao diện cục bộ (modal, form nháp, filter đang chọn). | **Tách bạch Server Cache State** (dữ liệu fetch từ API) khỏi **Client UI State**; ưu tiên **Unidirectional Data Flow** & **Immutable Updates**. |
| **2. Application / Workflow State** | Trạng thái tạm thời của tiến trình Use Case đang chạy. | Không lưu trữ dài hạn trong bộ nhớ process (giữ stateless để dễ scale ngang). |
| **3. Domain State** | Trạng thái nghiệp vụ của Entity/Aggregate (`DRAFT`, `PAID`, `SHIPPED`). | **Chỉ Domain Model mới có quyền thay đổi** thông qua Domain Methods có kiểm tra Invariant. |
| **4. Persistent State** | Dữ liệu bền vững trong Database/Storage. | Là **Single Source of Truth bền vững**; mọi trạng thái phái sinh (**Derived State**) phải được tính từ Source of Truth thay vì lưu trùng lặp gây lệch. |

### 27.2. Guarded Finite State Machines (Làm Cho Trạng Thái Phi Lý Không Thể Biểu Diễn)
* **Explicit State Machine ($\ge 3$ trạng thái nghiệp vụ):** Mô hình hóa vòng đời thực thể bằng máy trạng thái hữu hạn tường minh gồm: *States (tập trạng thái hữu hạn)*, *Triggers/Events*, *Allowed Transitions*, *Guard Clauses (điều kiện chuyển)* và *Entry/Exit Actions* (liên kết Explicit Transition Map tại [Mục 13.2](#132-bốn-khối-xây-dựng-cốt-lõi-của-domain-model-tactical-building-blocks)).
* **Externalized State Storage:** Tách biệt nơi lưu trữ giá trị trạng thái (Persistence/ORM property) khỏi logic điều phối chuyển trạng thái của State Machine để dễ persist, khôi phục và kiểm thử độc lập.
* **Chống lệch Derived State:** Không lưu tay các cờ trạng thái dư thừa có thể suy ra từ trạng thái gốc (vd: vừa lưu `status = 'PAID'` vừa lưu thêm cờ rời `isPaid = true` dễ bị cập nhật thiếu).

### 27.3. Khung Quy Chuẩn RFC 2119 & Checklist Kiểm Toán State Management
* **`REQ-STA-01` (MUST):** Xác định rõ Single Source of Truth cho mọi trạng thái; trạng thái phái sinh (Derived State) phải tính toán từ nguồn gốc, không lưu trùng lặp gây mâu thuẫn.
* **`REQ-STA-02` (MUST — UI/Frontend):** Tách biệt Server Cache State khỏi Client UI State; áp dụng Unidirectional Data Flow và Immutable State Updates.
* **`REQ-STA-03` (MUST — Stateful Domain):** Quy trình/thực thể có $\ge 3$ trạng thái bắt buộc dùng State Machine tường minh có Guard Clauses; chỉ Domain có quyền kích hoạt chuyển trạng thái hợp lệ.

**Checklist Kiểm Toán State Management (4 Tiêu chí):**
1. [ ] Có trường trạng thái phái sinh nào đang bị lưu lặp ở 2 nơi khác nhau gây nguy cơ lệch dữ liệu không?
2. [ ] Ở Frontend, dữ liệu đồng bộ từ Server (Server Cache) có bị trộn lẫn vào Global Client UI Store một cách thủ công không?
3. [ ] Mọi chuyển đổi trạng thái nghiệp vụ có đi qua State Machine / Transition Map kèm Guard Clauses thay vì gán trực tiếp `entity.status = ...` không?
4. [ ] Ứng dụng Backend có giữ Application State cục bộ trong RAM giữa các request làm hỏng khả năng scale nhiều instance không?
