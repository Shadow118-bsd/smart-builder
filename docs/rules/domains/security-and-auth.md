# DOMAIN PACK: SECURITY, AUTHENTICATION, AUTHORIZATION & SECRETS

> **Base Constitution:** [00-CORE_PRINCIPLES.md](../00-CORE_PRINCIPLES.md)  
> **Scope:** AuthN/Session, AuthZ (RBAC/ABAC/ReBAC), Security Hard Floor, Audit Logging & Secrets (Mục 18–20, 22–23)

---

## 18. Authentication & Session Lifecycle Rules *(Capability-Scoped: Multi-User / Network Systems)*

*(Vị trí thực thi Authentication trong Request Pipeline xem tại [Mục 10.2](#102-phân-định-ranh-giới-7-mối-quan-tâm-cắt-ngang-thường-gặp). Ứng dụng single-user offline, CLI nội bộ hoặc hệ thống nhúng áp dụng thao tác Adapt/Exclude theo Mục 1.3.)*

### 18.1. Chuẩn Mực Xác Thực & Bảo Vệ Session ID / Cookie
* **Bản chất:** Authentication trả lời *"Chủ thể đang gọi là ai?"* theo luồng `Credential → Verify → Principal Identity → Session / Token`. Cơ chế cụ thể (Session, OAuth2/OIDC, Passkey, mTLS) được ánh xạ tại `02-TECHNOLOGY_PROFILE.md` / `docs/profiles/<stack>.md`.
* **Session ID Properties:** Session ID bắt buộc sinh từ CSPRNG có độ entropy cao ($\ge 64\text{ bit}$, độ dài $\ge 128\text{ bit}$), mang tính **opaque** (không chứa dữ liệu nhạy cảm hay ý nghĩa nghiệp vụ) và không dùng tên cookie mặc định làm lộ framework (chống fingerprinting).
* **Lưu trữ an toàn trên Browser:** Session ID hoặc Refresh Token dài hạn bắt buộc lưu trong **Cookie bảo mật (`HttpOnly`, `Secure`, `SameSite=Lax/Strict`, khóa `Domain`/`Path` hẹp)**; **cấm lưu session/refresh token dài hạn trong `localStorage`** (dễ bị đánh cắp toàn bộ khi xảy ra XSS).

### 18.2. Vòng Đời Phiên, Chống Session Fixation & Refresh Token Rotation
* **Chống Session Fixation:** Bắt buộc **tái tạo (Regenerate) Session ID mới** và vô hiệu hóa ID cũ ngay sau khi đăng nhập thành công hoặc khi có bất kỳ thay đổi cấp độ quyền (Privilege Change) nào.
* **Step-Up Re-authentication:** Bắt buộc yêu cầu xác thực lại (mật khẩu/MFA) trước các thao tác rủi ro cao (đổi mật khẩu, đổi email/MFA, liên kết tài khoản nhận tiền, xóa tài khoản).
* **Expiration & Server-Side Revocation:** Áp đặt đồng thời **Idle Timeout** (hết hạn khi nhàn rỗi) và **Absolute Timeout** (trần sống tối đa). Khi đăng xuất (Logout) hoặc đổi mật khẩu, bắt buộc **thu hồi phiên ở phía Server-side** (không chỉ xóa token ở Client).
* **Refresh Token Rotation & Theft Detection (Kiến trúc Token):** Access Token phải ngắn hạn; Refresh Token bắt buộc **xoay vòng 1 lần dùng (Single-use Rotation)** kèm cơ chế **phát hiện tái sử dụng (Reuse Detection)** — nếu phát hiện một Refresh Token đã xoay bị gửi lại, **thu hồi ngay toàn bộ chuỗi phiên (Token Family)** và buộc đăng nhập lại.

### 18.3. Khung Quy Chuẩn RFC 2119 & Checklist Kiểm Toán Authentication
* **`REQ-AUT-01` (MUST):** Session ID phải opaque, sinh bằng CSPRNG đủ entropy; trên Web Browser bắt buộc dùng Cookie `HttpOnly + Secure + SameSite`, cấm lưu token dài hạn ở `localStorage`.
* **`REQ-AUT-02` (MUST):** Tái tạo Session ID ngay khi đăng nhập/đổi quyền (chống Session Fixation) và yêu cầu Re-authentication trước thao tác nhạy cảm.
* **`REQ-AUT-03` (MUST):** Áp dụng đồng thời Idle Timeout & Absolute Timeout; Logout/đổi mật khẩu phải thu hồi phiên phía Server-side.
* **`REQ-AUT-04` (MUST — Token Auth):** Access Token ngắn hạn; Refresh Token áp dụng Rotation 1 lần dùng kèm Reuse/Theft Detection (hủy cả Token Family khi phát hiện dùng lại).

**Checklist Kiểm Toán Authentication (4 Tiêu chí):**
1. [ ] Session/Refresh Token trên trình duyệt có nằm trong Cookie `HttpOnly + Secure + SameSite` thay vì `localStorage` không?
2. [ ] Hệ thống có tự động sinh lại Session ID sau login và yêu cầu xác thực lại khi đổi mật khẩu/MFA không?
3. [ ] Đã cấu hình đủ cả Idle Timeout, Absolute Timeout và thu hồi Server-side khi logout chưa?
4. [ ] *(Nếu dùng JWT/OAuth2)* Refresh Token có cơ chế Rotation + hủy toàn bộ Token Family khi phát hiện tái sử dụng không?

---

## 19. Authorization Rules *(Capability-Scoped: Access Control)*

*(Ranh giới đặt Endpoint RBAC tại Guard vs Resource ABAC/IDOR tại Application Use Case xem tại [Mục 10.2](#102-phân-định-ranh-giới-7-mối-quan-tâm-cắt-ngang-thường-gặp) và [Mục 12.2](#122-trình-tự-điều-phối-chuẩn-của-write-use-case-command-vs-read-use-case-query).)*

### 19.1. Ba Nguyên Tắc Bất Biến Về Kiểm Soát Truy Cập
1. **Deny-by-Default & Explicit-Forbid Wins:** Mọi cơ chế phân quyền bắt buộc mặc định **từ chối tất cả** nếu không có quyền cấp tường minh. Khi nhiều chính sách cùng khớp và xảy ra xung đột giữa `Permit` và `Forbid/Deny`, **Explicit Forbid luôn thắng**.
2. **Least Privilege & BOLA/BFLA Defense:** Luôn cấp quyền tối thiểu cần thiết; kiểm tra quyền phía Server ở cả **Function Level (BFLA)** lẫn **Object/Resource Level (BOLA/IDOR)** cho mọi thao tác đọc/ghi theo ID. Ưu tiên dùng **ID ngẫu nhiên không đoán được (UUID/ULID)** thay cho số nguyên tự tăng trên tài nguyên công khai.
3. **Automated AuthZ Regression Tests:** Mọi chính sách phân quyền trọng yếu phải có test tự động xác minh cả trường hợp được phép và bị từ chối (`403 Forbidden`); cấm phát hành nếu test phân quyền thất bại.

### 19.2. Ma Trận Lựa Chọn Mô Hình Phân Quyền (RBAC vs ABAC/PBAC vs ReBAC)

| Mô hình | Bản chất Quyết định | Khi nào Nên dùng | Mức độ Áp dụng |
| :--- | :--- | :--- | :--- |
| **RBAC** *(Role-Based)* | Gán quyền theo vai trò tĩnh (`Admin`, `Staff`, `Customer`). | Phân quyền rõ theo chức danh, ít điều kiện ngữ cảnh. | **Level 1–2** |
| **ABAC / PBAC** *(Attribute / Policy-Based)* | Đánh giá quyền dựa trên thuộc tính chủ thể, tài nguyên, hành động và ngữ cảnh (vd: *chủ sở hữu, hạn mức, phòng ban, khung giờ*). | Có luật sở hữu bản ghi (IDOR) hoặc chính sách động; tách Policy-as-Code khỏi nghiệp vụ khi phức tạp. | **Level 2–3** *(Bắt buộc khi chạm Gateway Financial/PII)* |
| **ReBAC** *(Relationship-Based)* | Suy diễn quyền qua đồ thị quan hệ lồng nhau (`User → Team → Folder → Document`). | Hệ thống chia sẻ tài nguyên phân cấp sâu, đa tổ chức (multi-tenant collaboration). | **Conditional (Level 3–4)** |

### 19.3. Khung Quy Chuẩn RFC 2119 & Checklist Kiểm Toán Authorization
* **`REQ-ATZ-01` (MUST):** Thực thi kiểm soát truy cập phía Server theo nguyên tắc Deny-by-Default; Explicit Forbid luôn ghi đè Permit khi xung đột.
* **`REQ-ATZ-02` (MUST):** Kiểm tra đủ cả Function-level (BFLA) và Resource-level Ownership (BOLA/IDOR); ưu tiên UUID/ULID cho ID tài nguyên công khai.
* **`REQ-ATZ-03` (MUST):** Chọn đúng mô hình phân quyền (RBAC / ABAC / ReBAC) theo bài toán và bảo vệ bằng Automated AuthZ Regression Tests.

**Checklist Kiểm Toán Authorization (4 Tiêu chí):**
1. [ ] Endpoint mới quên khai báo quyền có tự động bị từ chối (Deny-by-Default) không?
2. [ ] Mọi thao tác đọc/sửa/xóa theo ID tài nguyên có kiểm tra quyền sở hữu (BOLA/IDOR) tại Application Layer không?
3. [ ] Chính sách phân quyền động phức tạp có được tách thành Policy rõ ràng (Explicit-Forbid thắng Permit) thay vì `if/else` rải rác không?
4. [ ] Có bộ test tự động kiểm tra kịch bản user thường gọi nhầm API admin hoặc truy cập bản ghi của user khác không?

---

## 20. Security Rules *(Universal — Hard Floor Baseline)*

*Bảo mật là thuộc tính xuyên suốt hệ thống, không phải một bước gắn thêm ở cuối. Frontend ẩn nút tuyệt đối không phải là bảo mật.*

### 20.1. Bốn Trụ Cột Sàn Cứng An Ninh (Hard Floor Security Baseline)
1. **Bảo vệ Dữ liệu Truyền & Lưu trữ:**
   * Bắt buộc mã hóa đường truyền (**TLS**) cho **cả giao tiếp công khai lẫn giao tiếp nội bộ** giữa các dịch vụ.
   * Mã hóa dữ liệu nhạy cảm/PII khi lưu trữ (**Encryption at Rest**); mật khẩu bắt buộc băm bằng thuật toán băm mật khẩu chuyên dụng có salt và hệ số chi phí phù hợp (**cấm** plaintext, MD5, SHA-1 hoặc SHA-256 trần không salt).
2. **Thu Hẹp Bề Mặt Tấn Công (Attack Surface Hardening):**
   * Chỉ bật đúng các **HTTP Verbs** và **Content-Types** mà nghiệp vụ yêu cầu (vô hiệu hóa các verb thừa); áp dụng đầy đủ **Security Headers** cho ứng dụng Web.
   * **Chống SSRF (Server-Side Request Forgery):** Khi hệ thống tải tài nguyên từ URL do người dùng cung cấp, bắt buộc dùng **Allow-list** cho origin/scheme/port, chặn tuyệt đối dải IP nội bộ/loopback/cloud metadata, và **tắt tự động follow HTTP redirect** (hoặc chỉ follow theo allow-list).
3. **Bảo vệ Luồng Nghiệp vụ Nhạy cảm (Sensitive Business Flows):** Nhận diện các luồng dễ bị bot lạm dụng (đăng ký hàng loạt, săn mã giảm giá, thử OTP, thanh toán, gửi SMS) để áp đặt throttling theo hành vi và xác minh con người khi cần.
4. **Chuỗi Cung Ứng & Vệ Sinh Bí Mật (Supply Chain & Secrets):** Quét lỗ hổng thư viện phụ thuộc (SCA) và quét mã tĩnh bảo mật (SAST) tự động trên CI; **cấm tuyệt đối** hardcode secret/API key trong source code hoặc commit lên Git (quản trị tập trung tại [Mục 23](#23-configuration--secrets-management-rules-universal)).

### 20.2. Khung Quy Chuẩn RFC 2119 & Checklist Kiểm Toán Bảo Mật
* **`REQ-SEC-01` (MUST):** Bắt buộc TLS cho mọi kênh truyền (công khai và nội bộ); Encryption at Rest cho PII/dữ liệu tài chính; băm mật khẩu bằng thuật toán chuyên dụng có salt.
* **`REQ-SEC-02` (MUST):** Áp Allow-list cho HTTP Verb/Content-Type; mọi tính năng fetch URL từ người dùng phải có cơ chế chống SSRF (Allow-list + chặn IP nội bộ + tắt blind redirect).
* **`REQ-SEC-03` (MUST):** Bảo vệ các luồng nghiệp vụ nhạy cảm trước lạm dụng tự động (bot/credential stuffing/voucher farming).
* **`REQ-SEC-04` (MUST):** Quét lỗ hổng dependency (SCA) và chống rò rỉ secret tự động trên CI; cấm tuyệt đối lưu secret trong mã nguồn.

**Checklist Kiểm Toán Bảo Mật (5 Tiêu chí):**
1. [ ] Mọi giao tiếp nội bộ lẫn công khai đều chạy qua TLS và dữ liệu nhạy cảm có Encryption at Rest chưa?
2. [ ] Có endpoint nào cho phép user truyền URL để server fetch mà chưa chặn IP nội bộ/metadata và blind redirect (SSRF) không?
3. [ ] Các luồng nhạy cảm (OTP, reset password, tạo đơn/voucher) đã có throttling chống bot chưa?
4. [ ] Pipeline CI đã bật quét lỗ hổng dependency (SCA) và secret-scanning chưa?
5. [ ] Có logic phân quyền hoặc kiểm tra an toàn nào đang chỉ nằm ở Frontend không?

---

## 22. Logging & Monitoring Rules *(Universal — Observability & Audit Integrity)*

*(Phân tầng 3 cấp độ Logging và 5 Scope Levels Observability xem tại [Mục 10.2](#102-phân-định-ranh-giới-7-mối-quan-tâm-cắt-ngang-thường-gặp) & [Mục 10.3](#103-năm-phạm-vi-xử-lý-xuyên-suốt-the-5-scope-levels).)*

### 22.1. Phân Tách 4 Loại Nhật Ký & Chính Sách Lưu Trữ
| Loại Log | Mục đích & Nội dung | Chính sách Bảo toàn & Lưu trữ |
| :--- | :--- | :--- |
| **Application Log** | Luồng thực thi Use Case, rẽ nhánh quan trọng, cảnh báo kỹ thuật. | Structured JSON kèm `requestId`/`traceId`; lưu ngắn–trung hạn (Retention theo chi phí). |
| **Error Log** | Ngoại lệ hệ thống, stack trace nội bộ, ngữ cảnh gây lỗi. | Gắn mức `ERROR`/`FATAL`, kết nối Alerting khi tỷ lệ lỗi vượt ngưỡng. |
| **Security Log** | Đăng nhập thất bại bất thường, từ chối quyền `403`, phát hiện Reuse Token, chặn Rate Limit/SSRF. | Tách kênh giám sát an ninh, hỗ trợ phát hiện tấn công sớm. |
| **Audit Log** *(Immutable)* | Bằng chứng giải trình thay đổi nghiệp vụ trọng yếu — bắt buộc đủ **6 trường**: `Actor`, `Action`, `Resource`, `Timestamp`, `Result`, `Context` (kèm data delta). | **Chỉ ghi nối tiếp (Append-only / Immutable)**, phân quyền truy cập tách biệt, thời gian lưu trữ dài theo yêu cầu pháp lý/kiểm toán. |

### 22.2. Vệ Sinh Nhật Ký & Bảo Vệ Dữ Liệu Nhạy Cảm (Log Redaction)
* ⛔ **CẤM GHI LOG:** Mật khẩu, Session ID, Access/Refresh Token, API Key, Secret, số thẻ thanh toán (PAN/CVV), và dữ liệu cá nhân nhạy cảm (PII) ở dạng thô.
* **Redaction & Access Control:** Cấu hình bộ lọc **tự động che/loại bỏ (Auto-Redaction)** trên logger cho các trường nhạy cảm (`password`, `authorization`, `cookie`, `token`, `secret`); với hệ thống xử lý văn bản tự do hoặc kho sự kiện bất biến (Audit/Event Store), bổ sung **Content-Aware PII Detection & Anonymization** (phát hiện email, SĐT, CCCD, số thẻ ẩn trong chuỗi tự do) và áp dụng **Crypto-Shredding** khi cần tuân thủ quyền xóa dữ liệu ([event-sourcing-cqrs.md §E5](./event-sourcing-cqrs.md)); giới hạn quyền xem kho log theo nguyên tắc Least Privilege.

### 22.3. Khung Quy Chuẩn RFC 2119 & Checklist Kiểm Toán Logging
* **`REQ-LOG-01` (MUST):** Sử dụng Structured Logging gắn đồng nhất `requestId`/`traceId`; phân tách rõ Application/Error/Security Log với Audit Log.
* **`REQ-LOG-02` (MUST):** Cấm ghi mật khẩu, token, secret, thẻ thanh toán, PII thô vào log; bắt buộc cấu hình Auto-Redaction và kiểm soát quyền truy cập kho log.
* **`REQ-LOG-03` (MUST — Gateway Financial/PII & Level 3–4):** Audit Log phải bất biến (append-only), sinh từ Application/Domain Event và ghi đủ 6 trường (`Actor`, `Action`, `Resource`, `Timestamp`, `Result`, `Context`).

**Checklist Kiểm Toán Logging (4 Tiêu chí):**
1. [ ] Logger có xuất định dạng có cấu trúc (Structured) kèm `requestId`/`traceId` đồng nhất không?
2. [ ] Đã bật cơ chế Auto-Redaction chặn `Authorization` header, `Cookie`, `password`, `token` trước khi ghi log chưa?
3. [ ] Audit Log nghiệp vụ có đủ 6 trường, được bảo vệ append-only và tách biệt quyền xóa/sửa không?
4. [ ] Các tín hiệu lỗi 5xx và Security Log bất thường đã có ngưỡng cảnh báo (Alerting) chưa?

---

## 23. Configuration & Secrets Management Rules *(Universal)*

### 23.1. Phân Tách 3 Loại Cấu Hình (Không Quản Lý Chung 1 Cơ Chế)
*Nguyên tắc cốt lõi: `Configuration ≠ Source Code` — cùng một gói build phải chạy được qua Dev / Staging / Production mà không cần sửa mã nguồn.*

| Loại Cấu hình | Ví dụ | Cơ chế Quản lý Bắt buộc |
| :--- | :--- | :--- |
| **1. Non-Sensitive Config** | Port, log level, timeout, URL dịch vụ công khai, pool size. | Environment Variables / Config file theo môi trường; có thể đặt giá trị mặc định an toàn nếu hợp lý. |
| **2. Secrets & Credentials** | DB password, API keys, JWT/HMAC signing keys, TLS private key. | **Centralized Secret Manager** (hoặc file cấu hình mã hóa đầu cuối); **cấm plaintext trong Git**; hỗ trợ **Secret Rotation** không downtime và ghi Audit truy cập; tách biệt kho quản trị secret khỏi mã runtime. |
| **3. Dynamic Feature Flags** | Bật/tắt tính năng thử nghiệm, canary rollout, kill-switch. | Kho cấu hình động đọc được lúc runtime mà không cần deploy lại; bắt buộc có trạng thái mặc định an toàn (fail-safe) khi mất kết nối. |

### 23.2. Kỷ Luật Fail-Fast Configuration Validation Khi Khởi Động
* **Validate tại Boot Time:** Ứng dụng bắt buộc kiểm tra toàn bộ cấu hình và secret bắt buộc (sự tồn tại, kiểu dữ liệu, định dạng URL/port, độ dài tối thiểu của signing key) **ngay khi khởi động tiến trình**, trước khi mở cổng nhận traffic.
* ⛔ **Cấm Silent Unsafe Fallback:** Khi thiếu một cấu hình/secret bắt buộc (đặc biệt trên Staging/Production), ứng dụng **phải dừng khởi động ngay (Fail-Fast)** kèm thông báo tên biến bị thiếu (không in giá trị secret!) — **tuyệt đối cấm âm thầm fallback về giá trị mặc định yếu** (như `signing_key = "dev-secret"` hoặc `db = localhost`).

### 23.3. Khung Quy Chuẩn RFC 2119 & Checklist Kiểm Toán Cấu Hình
* **`REQ-CFG-01` (MUST):** Tách hoàn toàn Configuration & Secrets khỏi Source Code; cấm commit plaintext secret vào kho mã nguồn.
* **`REQ-CFG-02` (MUST):** Phân tách cơ chế quản lý giữa Non-sensitive Config, Secrets (Secret Manager / mã hóa, hỗ trợ Rotation & Audit) và Dynamic Feature Flags.
* **`REQ-CFG-03` (MUST):** Thực hiện Fail-Fast Schema Validation cho mọi cấu hình bắt buộc lúc khởi động; cấm âm thầm fallback về giá trị mặc định không an toàn.

**Checklist Kiểm Toán Cấu Hình (4 Tiêu chí):**
1. [ ] Cùng một artifact/build có chạy được trên Dev/Staging/Prod chỉ bằng thay đổi cấu hình ngoài mã nguồn không?
2. [ ] Có bất kỳ secret, API key hoặc chuỗi kết nối DB nào nằm cứng trong source code hay file `.env` đẩy lên Git không?
3. [ ] Khi cố tình xóa 1 biến secret bắt buộc và khởi động app, hệ thống có lập tức Fail-Fast và báo đúng tên biến thiếu không?
4. [ ] Secret Manager đã hỗ trợ xoay vòng khóa (Rotation) và tách quyền truy cập giữa các môi trường chưa?
