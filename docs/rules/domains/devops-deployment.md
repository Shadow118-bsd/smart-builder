# DOMAIN PACK: DEVOPS, CI/CD & PRODUCTION OPERATIONS

> **Status:** Active Domain Pack (V3.0.0 — Tech-Agnostic Operations & Delivery Rules)  
> **Scope:** Áp dụng cho mọi hệ thống có quy trình đóng gói, triển khai tự động (CI/CD), vận hành hạ tầng (IaC), quan sát hệ thống (Observability) và sao lưu khôi phục (Backup/DR).  
> **Base Constitution:** [00-CORE_PRINCIPLES.md](../00-CORE_PRINCIPLES.md) + [backend-architecture.md](./backend-architecture.md) + [security-and-auth.md](./security-and-auth.md)

---

## D1. Immutable Artifacts, Minimal Runtime & Digest Pinning (`REQ-OPS-01`)

* **Build Once, Deploy Everywhere:** Tạo duy nhất một gói thực thi bất biến (Immutable Artifact / Image) từ mã nguồn đã kiểm thử và quảng bá (promote) qua các môi trường (`Staging → Production`) bằng cấu hình ngoài; **cấm** build lại artifact riêng cho Production hoặc SSH vào máy chủ sửa mã trực tiếp.
* **Minimal / Shell-less Runtime & Non-Root Execution:** Tách biệt tầng build (chứa compiler, package manager) khỏi tầng runtime (Multi-stage Build). Ảnh runtime production **chỉ chứa nhị phân/runtime tối thiểu** (ưu tiên ảnh không có shell/package manager để giảm bề mặt tấn công) và **bắt buộc chạy dưới tài khoản Non-Root** với hệ thống tệp gốc chỉ đọc (*read-only root filesystem*) khi có thể.
* **Cấm Mutable Tags (`:latest`):** Mọi ảnh nền (base image) và artifact triển khai ở môi trường Production bắt buộc neo cứng theo **mã băm bất biến (immutable cryptographic digest)** hoặc phiên bản bất biến đã khóa, tuyệt đối không dùng thẻ động (`:latest`, `:stable`).

---

## D2. CI/CD Supply-Chain Security Gates (`REQ-OPS-02`)

*(Mở rộng từ kiểm tra phụ thuộc SCA cơ bản trong [security-and-auth.md](./security-and-auth.md))*

* **Cổng Chặn Tự Động Trước Phát Hành (Shift-Left Gates):** Mọi artifact trước khi xuất xưởng phải vượt qua chuỗi cổng kiểm duyệt tự động trong CI:
  1. **Artifact & Image Linting:** Chặn vi phạm thực hành đóng gói (chạy quyền `root`, lộ secret trong layer, dùng thẻ `:latest`, thiếu healthcheck).
  2. **Vulnerability Scanning (CVE/OSV Gate):** Quét lỗ hổng cả hệ điều hành nền lẫn thư viện ứng dụng; **chặn merge/deploy** nếu phát hiện lỗ hổng mức `CRITICAL` hoặc `HIGH` đã có bản vá (trừ khi có ngoại lệ ghi nhận ngày hết hạn).
  3. **SBOM Generation (Software Bill of Materials):** Tự động sinh bảng kê khai đầy đủ thành phần phần mềm đi kèm mỗi bản phát hành để phục vụ truy vết sự cố lỗ hổng chuỗi cung ứng (zero-day).
* **Ký Số & Kiểm Chứng Trước Khi Chạy (Artifact Signing & Admission Control):** Từ **Level 3+**, mọi artifact sản xuất phải được **ký mật mã (ưu tiên Keyless Signing gắn danh tính OIDC của CI)** và kèm chứng thực nguồn gốc (Provenance). Cụm vận hành (Cluster/Runtime) phải áp đặt chính sách **Admission Control**: từ chối khởi chạy bất kỳ artifact nào chưa có chữ ký hợp lệ hoặc vi phạm chuẩn bảo mật nền tảng.

---

## D3. Zero-Downtime Progressive Delivery & Feature Flags (`REQ-OPS-03`)

* **Tách Biệt Deploy và Release (`Deploy ≠ Release`):** Đưa mã mới lên hạ tầng (*Deploy*) không đồng nghĩa với việc bật tính năng cho toàn bộ người dùng (*Release*). Sử dụng **cờ tính năng (Feature Flags)** qua một **giao diện trừu tượng độc lập nhà cung cấp (Vendor-Agnostic Evaluation Interface)** để bật dần theo tỷ lệ/phân khúc và có **Kill-Switch tức thì** không cần redeploy. Mọi cờ tạm thời phải có ngày thu dọn (*Flag Expiry*) để tránh nợ kỹ thuật.
* **Triển Khai Lũy Tiến & Tự Động Hoàn Tác (Progressive Delivery & Auto-Rollback):** Với hệ thống từ **Level 3+**, thay thế cập nhật đồng loạt bằng **Blue-Green** hoặc **Canary** (chuyển lưu lượng theo bậc, vd: `5% → 25% → 50% → 100%`) kết hợp **phân tích chỉ số tự động** (tỷ lệ lỗi 5xx, độ trễ P99). Nếu vượt ngưỡng SLO, hệ thống phải **tự động Rollback** về phiên bản ổn định trước đó.
* **Phối Hợp Health Probes & Graceful Termination:** Tách biệt **Startup Probe**, **Liveness Probe** (chỉ kiểm tra tiến trình còn sống — không gọi phụ thuộc ngoài để tránh khởi động lại dây chuyền) và **Readiness Probe** (quyết định nhận traffic). Khi thu hồi phiên bản cũ, hạ tầng phải đánh dấu ngừng nhận traffic trước khi gửi tín hiệu kết thúc và chờ hoàn tất quy trình **Graceful Shutdown 4 bước** (định nghĩa tại [backend-architecture.md](./backend-architecture.md)).

---

## D4. Zero-Downtime Database Migrations & Lock Safety (`REQ-OPS-04`)

Mọi thay đổi lược đồ cơ sở dữ liệu (Schema Migration) chạy trên Production phải tuân thủ kỷ luật **Expand-and-Contract** để phiên bản ứng dụng cũ (`N-1`) và mới (`N`) luôn chạy song song an toàn trong suốt thời gian triển khai và rollback:

```text
[1. EXPAND]          [2. MIGRATE / BACKFILL]     [3. SWITCH & VERIFY]        [4. CONTRACT]
Thêm cột/bảng mới    Ghi song song (Dual-Write)   Chuyển ứng dụng đọc từ      Ngừng ghi cột cũ;
(nullable/default    & Backfill dữ liệu cũ        cấu trúc mới; giữ nguyên    xóa cột/bảng cũ ở
không rewrite bảng)  theo lô nhỏ (batched)        cấu trúc cũ để rollback     bản phát hành SAU
```

* **Cấm Thao Tác Gây Khóa Bảng Dài (Lock-Safe DDL):** Cấm chạy trực tiếp trên bảng lớn các thao tác chiếm khóa độc quyền kéo dài hoặc viết lại toàn bộ bảng (xóa cột đang được app cũ dùng, đổi kiểu dữ liệu ép rewrite, thêm cột có giá trị mặc định biến động, tạo chỉ mục chặn ghi).
* **Quy Tắc An Toàn Bắt Buộc Khi Đổi Lược Đồ:**
  1. **Tạo chỉ mục không chặn ghi** (Non-Blocking / Concurrent Index Creation).
  2. **Thêm ràng buộc 2 pha:** Thêm ràng buộc ở trạng thái chỉ áp dụng cho bản ghi mới (*Not Valid / Deferred Validation*), sau đó mới xác thực dữ liệu cũ ở bước tách biệt để không khóa toàn bảng.
  3. **Khóa thời gian chờ (`Lock Timeout` & `Statement Timeout`):** Mọi tập lệnh migration bắt buộc đặt giới hạn chờ khóa ngắn (vd: vài giây) và có cơ chế thử lại an toàn; thà thất bại nhanh để thử lại còn hơn xếp hàng gây tắc nghẽn toàn bộ truy vấn ứng dụng.
  4. **Kiểm Tra Tĩnh Migration Trong CI (SQL/Migration Linter):** Tích hợp bộ kiểm tra tự động trong CI để chặn mọi tệp migration chứa DDL nguy hiểm trước khi được phép merge.
  5. **Backfill Theo Lô Nhỏ:** Không cập nhật hàng triệu dòng trong một giao dịch duy nhất; luôn chia lô nhỏ kèm khoảng nghỉ (throttling) để tránh phình nhật ký giao dịch và nghẽn I/O.

---

## D5. Infrastructure-as-Code (IaC), Drift Control & Runtime Secrets (`REQ-OPS-05`)

*(Mở rộng từ kiểm tra Secrets khi khởi động trong [security-and-auth.md](./security-and-auth.md))*

* **Mọi Hạ Tầng Là Mã Nguồn (GitOps / IaC Only):** Cấm thay đổi cấu hình hạ tầng Production thủ công qua giao diện web (*ClickOps*). Mọi thay đổi phải được khai báo bằng mã, đi qua Pull Request có **bản xem trước thay đổi (Plan)** được review và áp dụng tự động sau khi merge.
* **Kiểm Định Bảo Mật IaC & Policy-as-Code:** Mọi tệp khai báo hạ tầng và cấu hình triển khai phải qua cổng quét cấu hình sai (Misconfiguration Scanning) và quy tắc **Policy-as-Code** trong CI (chặn mở cổng công khai không cần thiết, chặn bucket công khai, chặn cấp quyền quá mức, bắt buộc mã hóa đĩa/truyền tải).
* **Phát Hiện Trôi Cấu Hình (Drift Detection):** Từ **Level 3+**, chạy kiểm tra định kỳ để phát hiện sai lệch giữa trạng thái khai báo trong Git và hạ tầng đang chạy thực tế, cảnh báo và đồng bộ lại ngay.
* **Cung Cấp Bí Mật Lúc Chạy (Zero Static Secrets):** Không lưu mật khẩu/khóa tĩnh trong Git hay nhúng vào Artifact. Ưu tiên **danh tính ngắn hạn (Short-lived Workload Identity / OIDC)** giữa CI ↔ Cloud và Workload ↔ Cloud; nếu cần secret động, đồng bộ trực tiếp từ kho quản lý bí mật tập trung vào bộ nhớ runtime lúc khởi chạy và hỗ trợ xoay vòng (rotation) không downtime.

---

## D6. 4-Pillar Observability, Open Standards & SLO Alerting (`REQ-OPS-06`)

* **4 Trụ Cột Quan Sát Gắn Kết (Correlated Telemetry):** Hệ thống Production phải thu thập dữ liệu quan sát theo **chuẩn ngữ nghĩa mở (Vendor-Neutral Semantic Conventions)** và định tuyến qua **bộ thu thập trung gian (Telemetry Collector)** để tách biệt ứng dụng khỏi nhà cung cấp lưu trữ:
  1. **Structured Logs:** Nhật ký JSON có cấu trúc, gắn `trace_id`, `span_id`, `correlation_id`, đã qua bước ẩn dữ liệu nhạy cảm (Auto-Redaction theo [security-and-auth.md](./security-and-auth.md)).
  2. **Metrics (RED & USE):** Thu thập tối thiểu **RED** cho dịch vụ (*Rate, Errors, Duration — đặc biệt P95/P99*) và **USE** cho tài nguyên (*Utilization, Saturation, Errors*). Cấm nhét nhãn có độ phân tán cao (*high-cardinality labels* như `user_id`, `request_id`) vào chỉ số metrics gây nổ bộ nhớ.
  3. **Distributed Traces:** Lan truyền ngữ cảnh truy vết (Context Propagation) xuyên suốt HTTP/RPC/Queue/Database để định vị chính xác nút thắt cổ chai.
  4. **Continuous Profiling *(Level 3+)*:** Thu thập hồ sơ CPU/Memory liên tục với chi phí thấp trên Production để phát hiện rò rỉ bộ nhớ và điểm nóng hiệu năng mà logs/metrics không thấy.
* **Cảnh Báo Dựa Trên Triệu Chứng & SLO (SLO & Error Budget Alerting):** Cảnh báo đánh thức kỹ sư trực (*Paging Alerts*) chỉ kích hoạt trên **triệu chứng ảnh hưởng người dùng** (tỷ lệ cháy ngân sách lỗi — *Error Budget Burn-Rate* vượt ngưỡng SLO), **không** paging vì các chỉ số nguyên nhân thoáng qua (như CPU nhích lên 80% trong 2 phút). Mọi cảnh báo bắt buộc đính kèm liên kết **Runbook** xử lý.

---

## D7. Backup, Point-in-Time Recovery (PITR) & Mandatory Restore Drills (`REQ-OPS-07`)

* **Định Nghĩa Tường Minh RPO & RTO:** Mọi kho dữ liệu bền vững và cụm hạ tầng phải khai báo rõ mục tiêu **RPO** (*Recovery Point Objective* — mức mất dữ liệu tối đa chấp nhận được) và **RTO** (*Recovery Time Objective* — thời gian khôi phục tối đa) tương ứng với Level hệ thống.
* **Sao Lưu 2 Tầng (Cluster State + Database PITR):**
  * **Tầng Hạ tầng / Cấu hình & Volumes:** Sao lưu định kỳ trạng thái cụm, tài nguyên khai báo và snapshot ổ đĩa (kèm Pre/Post hooks đảm bảo nhất quán).
  * **Tầng Cơ sở dữ liệu (Database PITR):** Với dữ liệu giao dịch quan trọng, không chỉ dựa vào snapshot đĩa theo ngày; bắt buộc bật **lưu trữ nhật ký giao dịch liên tục (Continuous WAL / Binlog Archiving)** cho phép khôi phục chính xác đến từng giây (**Point-in-Time Recovery**).
* **Quy Tắc 3-2-1, Mã Hóa & Bất Biến (Immutable Backups):** Bản sao lưu phải được **mã hóa**, lưu tách biệt sang vùng địa lý/tài khoản độc lập (khác khu vực Production), và bật chế độ chống xóa sớm (*Object Lock / Immutability*) để phòng chống mã độc tống tiền (Ransomware) hoặc lỗi thao tác xóa nhầm.
* **Diễn Tập Khôi Phục Bắt Buộc (Mandatory Restore Drills):** **Một bản sao lưu chưa từng được khôi phục thử coi như KHÔNG tồn tại.** Định kỳ tự động hoặc thủ công khôi phục bản sao lưu ra môi trường cách ly, kiểm tra tính toàn vẹn dữ liệu và đo thời gian thực tế so với cam kết RTO.

---

## 📊 Ma Trận Áp Dụng Theo Complexity Level (Đồng Bộ `00-CORE §0.4`)

| Mã Quy Tắc | Level 1 (Low / MVP) | Level 2 (Moderate) | Level 3 (High) | Level 4 (Very High / Critical) |
| :--- | :--- | :--- | :--- | :--- |
| **`REQ-OPS-01` Artifacts** | Multi-stage + Non-root | + Pin digest/immutable tag + Minimal/Distroless | + Read-only root FS + Automated base rebuild | + Multi-arch hardened runtime + Air-gapped mirror |
| **`REQ-OPS-02` Supply Chain** | CI CVE Scan (High/Crit) | + Image Lint + SBOM generation | + Keyless Artifact Signing + Admission Control | + Strict Provenance (SLSA) + Repo Security Gate |
| **`REQ-OPS-03` Delivery** | Rolling update + Probes | + Feature Flags (Kill-Switch) + Graceful Term | + Blue-Green / Canary + Automated Metric Rollback | + Multi-region Progressive Delivery + Chaos Drills |
| **`REQ-OPS-04` DB Migration** | Expand-and-Contract cơ bản | + CI SQL Migration Linter + `lock_timeout` | + Online Schema Change / Dual-Schema Views | + Automated Zero-Downtime Verification Pipeline |
| **`REQ-OPS-05` IaC & Secrets** | IaC cơ bản + Secrets ngoài Git | + PR Plan/Apply + IaC Misconfig Scan | + Policy-as-Code + OIDC Short-lived + Drift Check | + Automated Drift Remediation + Dynamic Secrets |
| **`REQ-OPS-06` Observability** | Structured Logs + Health | + RED Metrics + Distributed Tracing (OTel) | + Telemetry Collector + SLO Burn-Rate + Profiling | + Full-stack Telemetry Correlation + Cost/Sampling |
| **`REQ-OPS-07` Backup & DR** | Daily Automated Backup | + DB PITR (WAL/Binlog) + Cross-region Copy | + Mandatory Periodic Restore Drill + Immutable Lock | + Active-Passive / Multi-Region DR GameDays |

---

## ✅ Checklist Nghiệm Thu Nhanh (DevOps & Production Readiness)

- [ ] **`REQ-OPS-01`:** Artifact xây dựng 1 lần (Multi-stage), chạy Non-root trên runtime tối thiểu, không dùng thẻ `:latest` ở Production?
- [ ] **`REQ-OPS-02`:** CI chặn CVE nghiêm trọng, sinh SBOM, và (Level 3+) ký số artifact + chặn ảnh chưa ký tại Admission Control?
- [ ] **`REQ-OPS-03`:** Tách biệt Deploy và Release bằng Feature Flag; Readiness/Liveness tách bạch; có Rollback tự động khi Canary vượt ngưỡng lỗi?
- [ ] **`REQ-OPS-04`:** Mọi DB migration tuân thủ Expand-and-Contract, có CI SQL linter, tạo index không chặn ghi và đặt `lock_timeout` ngắn?
- [ ] **`REQ-OPS-05`:** 100% thay đổi hạ tầng qua PR IaC (không ClickOps), có quét misconfig/Policy-as-Code, và không có static secrets trong Git/Image?
- [ ] **`REQ-OPS-06`:** Logs/Metrics/Traces liên kết qua `trace_id`, không gắn high-cardinality label vào metrics, và Paging Alert chỉ bắn theo SLO kèm Runbook?
- [ ] **`REQ-OPS-07`:** Đã xác định RPO/RTO, bật DB PITR + bản sao lưu mã hóa khác vùng, và có biên bản/lịch chạy **Restore Drill** định kỳ?
