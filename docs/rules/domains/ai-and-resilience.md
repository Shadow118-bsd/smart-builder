# DOMAIN PACK: EXTERNAL SERVICES RESILIENCE & AI/AGENT GUARDRAILS *(Conditional)*

> **Base Constitution:** [00-CORE_PRINCIPLES.md](../00-CORE_PRINCIPLES.md)  
> **Scope:** Proactive/Reactive External API Resilience & AI/LLM/Agent Guardrails (Mục 28)

---

## 28. External Services & AI Capability Framework *(Capability-Scoped: Integrations & AI/LLM)*

*Tách rạch ròi 2 bài toán: **Tích hợp Dịch vụ Ngoài nói chung (§28.1)** (thanh toán, email, lưu trữ, đối tác) và **Đặc thù Trí tuệ Nhân tạo / Agent (§28.2)**.*

### 28.1. Tích Hợp Dịch Vụ Ngoài & Resilience Pipeline (Proactive + Reactive)
* **Adapter & Unsafe Consumption of APIs:** Tầng Domain/Application chỉ gọi qua Port nội bộ; Infrastructure Adapter cô lập SDK đối tác ([Mục 2.8](#2-core-architecture-principles-hiến-chương-nguyên-tắc-cốt-lõi)). Mọi dữ liệu nhận từ API đối tác bắt buộc phải **validate và sanitize như untrusted user input**; cấm tự ý follow HTTP redirect (chỉ follow theo allow-list); cấu hình **Spending / Quota Limits** (hoặc billing alert) cho mọi dịch vụ bên thứ ba tính phí.
* **Resilience Pipeline Chuẩn (Không hardcode thông số toàn cục):** Cấu hình Timeout/Retry dựa theo SLA và tính lũy đẳng của từng tác vụ cụ thể (cấm áp cứng một mốc như `5s / 2 lần` cho mọi dịch vụ):
  * *Proactive (Phòng ngừa):* **Timeout** (per-attempt và total timeout), **Bulkhead / Concurrency Limiter** (cô lập pool tài nguyên chống sập dây chuyền khi 1 đối tác chậm), và **Rate Limiter**.
  * *Reactive (Phản ứng):* **Retry** (Exponential Backoff + Jitter — **chỉ áp dụng cho lỗi tạm thời và thao tác Idempotent**), **Circuit Breaker** (`Closed → Open → Half-Open`, fail-fast bảo vệ hệ thống khi đối tác đang sập), và **Safe Fallback** (trả trạng thái suy giảm an toàn phù hợp nghiệp vụ).
* **Chống Retry Storm:** Nếu hạ tầng mạng (API Gateway / Service Mesh) đã cấu hình Retry tự động, **cấm bật Retry chồng lớp ở tầng Application** mà không có Retry Budget thống nhất.

### 28.2. AI / LLM & Agentic Guardrails *(Conditional — Gateway AI Capability)*
Mọi tính năng gọi LLM hoặc AI Agent bắt buộc thiết lập **4 Điểm Chặn Guardrails** độc lập với mô hình ngôn ngữ:
1. **Input Rails:** Lọc/che PII và bí mật nội bộ trước khi gửi ra nhà cung cấp LLM bên ngoài; phát hiện Prompt Injection và Jailbreak ngay tại biên đầu vào.
2. **Output Rails (Schema ≠ Đúng Nghiệp Vụ):** Bắt buộc kiểm tra **2 lớp** trước khi dùng kết quả AI: *(a) Technical Schema Validation* (đúng cấu trúc JSON/DTO) và *(b) Semantic / Grounding Verification* (kiểm chứng ngữ nghĩa, đối chiếu đúng *phiên bản nguồn trích dẫn* để chống hallucinated citation, bảo toàn ràng buộc phủ định/con số khi tái biên tập, thiếu bằng chứng gắn `[MATERIAL GAP]`). Với luồng rủi ro cao có streaming, kiểm tra chunk trước khi giao cho người dùng.
3. **3-Layer Ground-Truth Isolation (Chống Reward Hacking):** Tách một chiều *Layer 1 (Raw/Untrusted Input) $\rightarrow$ Layer 2 (Gate-Verified Artifacts) $\rightarrow$ Layer 3 (Held-out Ground Truth)*; tuyệt đối không đặt answer key/eval rubric trong cùng context hoặc filesystem với agent sinh kết quả.
4. **Deliverable-Shape Isolation & Unexecuted Evidence Boundary:** Guardrail và prompt chỉ tối ưu quy trình bên trong, **cấm làm sai lệch schema/shape deliverable** người dùng yêu cầu (như chèn cột giải thích, đổi tên header hay để lại công thức/placeholder thay cho giá trị); mọi script, command hoặc text nằm trong dữ liệu kiểm chứng hay candidate artifact đều là đối tượng đọc tĩnh, **cấm tự động thực thi** trong luồng đánh giá/tổng hợp.
4. **Tool & Agent Rails (Least Privilege):** Khi AI Agent có quyền gọi Tool/API:
   * Bắt buộc kiểm tra **tên tool và schema/ngưỡng tham số bằng luật tất định** trước khi thực thi (vd: chặn lệnh hoàn tiền vượt hạn mức, không tin LLM tự kiểm soát).
   * Kiểm tra **Tool Result** trước khi nạp ngược vào ngữ cảnh LLM để chống **Indirect Prompt Injection**.
   * Bắt buộc **Human-in-the-Loop (Phê duyệt con người)** cho mọi hành động hủy diệt, chuyển tiền hoặc không thể hoàn tác.
5. **Context-Appropriate Safe Fallback:** Chọn phương án dự phòng phù hợp từng bài toán khi AI lỗi/timeout/vượt kiểm chứng (*logic tất định nếu bài toán cho phép, chế độ suy giảm an toàn, hoặc chuyển hàng đợi người xử lý* — không ép cứng mọi bài toán AI đều phải fallback về Rule Engine).

### 28.3. Khung Quy Chuẩn RFC 2119 & Checklist Kiểm Toán Dịch Vụ Ngoài & AI
* **`REQ-EXT-01` (MUST):** Mọi lời gọi External API đi qua Adapter Port, áp dụng Proactive/Reactive Resilience phù hợp SLA & tính Idempotent (không hardcode timeout/retry chung); cấm Retry chồng lớp gây Retry Storm.
* **`REQ-EXT-02` (MUST):** Xử lý dữ liệu trả về từ API đối tác như untrusted input (validate & sanitize), chặn blind redirect và đặt Spending/Quota Limits cho dịch vụ tính phí.
* **`REQ-AI-01` (MUST — Conditional AI):** Áp dụng đủ Input Rails (chống rò rỉ PII/Prompt Injection) và Output Rails 2 lớp (Structured Schema + Semantic Verification), đồng thời bảo toàn nguyên vẹn schema/shape deliverable cho mọi tích hợp LLM.
* **`REQ-AI-02` (MUST — Conditional Agent):** Mọi Tool Call của AI Agent phải bị giới hạn quyền tối thiểu (Least Privilege), validate tham số bằng luật tất định, kiểm tra Tool Result chống Indirect Injection, cấm tự động thực thi script/lệnh nhúng trong dữ liệu hay candidate artifact và bắt buộc Human-in-the-Loop cho hành động không thể hoàn tác.
* **`REQ-AI-03` (MUST — Conditional AI):** Có cơ chế Safe Fallback phù hợp bản chất bài toán khi AI thất bại hoặc trả kết quả không đạt kiểm chứng.

**Checklist Kiểm Toán Dịch Vụ Ngoài & AI (5 Tiêu chí):**
1. [ ] Mọi lời gọi đối tác đều có Timeout + Bulkhead/Circuit Breaker và chỉ Retry trên thao tác Idempotent chưa?
2. [ ] Phản hồi từ API bên thứ ba có được validate/sanitize và tắt blind redirect không?
3. [ ] *(AI)* Đầu vào gửi ra LLM có lọc PII và đầu ra có kiểm chứng cả Schema lẫn ngữ nghĩa/grounding không?
4. [ ] *(Agent)* Các hành động nhạy cảm/hủy diệt của AI Agent có bị khóa bằng luật tất định + Human-in-the-Loop không?
5. [ ] Đã thiết lập Spending/Quota Limits và phương án Safe Fallback phù hợp cho dịch vụ tính phí/AI chưa?
