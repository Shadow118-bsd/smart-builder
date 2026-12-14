# DOMAIN PACK: TESTING, TEST DOUBLES, OWNERSHIP & INTEGRATION

> **Base Constitution:** [00-CORE_PRINCIPLES.md](../00-CORE_PRINCIPLES.md)  
> **Scope:** Risk-Based Testing, Fault-Injection, AI Eval/Red-Teaming, Mock/Stub/Fake, Ownership & CI (Mục 29–32)

---

## 29. Testing Rules *(Universal — Risk-Based Testing & Quality)*

### 29.1. Chiến Lược Kiểm Thử Hướng Rủi Ro (Risk-Based Testing — Bỏ Ngưỡng Cứng Toàn Cục)
* **Không ép cứng 5 tầng test & con số 85% cho mọi dự án:** Phạm vi kiểm thử (*Unit, Integration, Contract, E2E*) và mục tiêu độ bao phủ được quyết định dựa trên **mức độ rủi ro và độ phức tạp** (vd: logic tính tiền, phân quyền, State Machine và Rule Engine yêu cầu kiểm thử biên nghiêm ngặt hơn nhiều so với màn hình hiển thị tĩnh).
* **Test Quality > Coverage %:** Một bài test đạt chuẩn bắt buộc đáp ứng 4 tiêu chí: *(1) Kiểm tra hành vi & kết quả đầu ra qua public interface* (cấm *Tautological Test* tự tính lại `expected` bằng chính logic code, cấm verify qua side-channel DB thay cho interface, và áp dụng *Replace, don't layer* — xóa unit test shallow cũ khi đã có test tại interface deep module), *(2) Bao phủ giá trị biên (Boundary Value Analysis), phân hoạch tương đương và dữ liệu thiếu/lỗi*, *(3) Test Isolation* (độc lập thứ tự chạy, không rò rỉ trạng thái giữa các test), *(4) Deterministic* (lặp lại ổn định, không flaky).
* **Disciplined Diagnosis Loop (Khi xử lý bug khó / hồi quy):** Bắt buộc dựng *tight red-capable loop* (tất định, bắt đúng triệu chứng) $\rightarrow$ thu gọn tối thiểu (*minimise*) $\rightarrow$ liệt kê 3–5 giả thuyết kiểm chứng được (*measure-first* với lỗi hiệu năng) $\rightarrow$ gắn prefix `[DEBUG-xxxx]` cho mọi log tạm và grep xóa sạch trước commit.

### 29.2. Kiểm Thử Chuyên Sâu Theo Năng Lực (Resilience & AI Evaluation)
* **Fault-Injection / Resilience Testing (Level 3–4):** Chủ động bơm lỗi mạng (latency, timeout, connection reset) trong Integration Test để kiểm chứng Circuit Breaker, Timeout và Fallback thực sự kích hoạt đúng như thiết kế.
* **AI Regression Eval & Automated Red-Teaming (Conditional AI):** Mọi thay đổi Prompt, Model hoặc Guardrail bắt buộc chạy tự động bộ **Evaluation Suite** (chống tụt chất lượng) và **Automated Red-Teaming** (kiểm thử prompt injection, jailbreak, rò rỉ dữ liệu) trên CI trước khi phát hành. Bảo đảm **Evidence-Ceiling Honesty**: phân định rõ kết quả chạy trên *synthetic fixture / stub judge* với *live verification*, không nâng ngưỡng tin cậy vượt quá bằng chứng thật. Khi đánh giá/chọn phương án AI (**Judge Accounting & Blind Selection**), phải tách lỗi hạ tầng judge (`None` — loại khỏi mẫu số) khỏi thất bại nghiệp vụ (`0` điểm), tráo ID ẩn danh (kể cả baseline gốc) và chấm theo artifact đầu ra cuối (`Coverage → Correctness → Fidelity`) thay vì độ dài hay độ cầu kỳ.
* **Frontend Testing Trophy, A11y & Visual Regression (Conditional UI):** Ưu tiên kiểm thử Component/Integration theo hành vi người dùng nhìn thấy kèm **Network-Level Mocking** (chặn HTTP thật thay vì mock hook nội bộ), kết hợp **Automated Accessibility Audit (WCAG 2.1 AA)** và **Visual Regression Testing** cho Design System / luồng giao diện trọng yếu.
* **Pure Behavioral / Specification Testing (`Given-When-Then`):** Với luật miền phức tạp, State Machines hoặc Event-Sourced Aggregates, ưu tiên kiểm thử đặc tả thuần túy `Given [trạng thái/sự kiện đầu vào] → When [lệnh] → Then [kết quả/sự kiện đầu ra]` không phụ thuộc DB/mạng — chạy ở tốc độ mili-giây và không bị vỡ khi refactor cấu trúc trạng thái nội bộ.

### 29.3. Khung Quy Chuẩn RFC 2119 & Checklist Kiểm Toán Kiểm Thử
* **`REQ-TST-01` (MUST):** Thiết kế phạm vi kiểm thử theo mức độ rủi ro; mọi logic nghiệp vụ cốt lõi, phân quyền và trường hợp biên (Pass/Fail/Boundary/Missing Data) bắt buộc có test tự động cô lập và tất định.
* **`REQ-TST-02` (SHOULD — Level 3–4):** Thực hiện Fault-Injection Testing để kiểm chứng cơ chế Resilience (Timeout, Circuit Breaker, Fallback) với dịch vụ phụ thuộc trọng yếu.
* **`REQ-TST-03` (MUST — Conditional AI):** Mọi thay đổi Prompt/Model/Agent phải vượt qua Automated Eval & Red-Teaming trên CI trước khi phát hành.

**Checklist Kiểm Toán Kiểm Thử (4 Tiêu chí):**
1. [ ] Các bài test có độc lập, lặp lại ổn định (không flaky) và kiểm tra đúng kết quả/trường hợp biên không?
2. [ ] Logic tài chính, phân quyền (BOLA/BFLA) và State Transition đã có bài test từ chối (negative cases) chưa?
3. [ ] *(Level 3–4)* Cơ chế Timeout/Circuit Breaker/Fallback đã từng được kiểm chứng bằng Fault-Injection chưa?
4. [ ] *(AI)* Thay đổi prompt/model có chạy bộ Eval và kiểm thử Prompt Injection tự động trên CI không?

---

## 30. Mock / Stub / Fake Rules *(Test Doubles Discipline)*

* **Phân biệt rạch ròi 3 loại Test Doubles:**
  * **Stub:** Trả về dữ liệu/kết quả cố định đã định trước để dẫn luồng kiểm thử.
  * **Mock:** Xác minh tương tác kỳ vọng (hàm có được gọi đúng số lần/tham số không).
  * **Fake:** Bản triển khai gọn nhưng **hoạt động thật** ở mức giới hạn (vd: In-memory Repository, Sandbox/Emulator) — ưu tiên cho Unit/Component Test của Use Case.
* **Kỷ luật sử dụng:** Bỏ quy định cứng *"mọi module đều phải tạo Mock Provider"*; chỉ tạo Test Double khi cần cô lập I/O/dịch vụ ngoài hoặc phát triển song song thực sự. **Cấm lạm dụng Mock** (Over-mocking) làm bài test chỉ kiểm tra chi tiết cài đặt nội bộ thay vì hành vi thật. Ưu tiên thiết kế **SDK-style Port** (tách method theo từng operation thay vì generic fetcher) để Test Double không chứa logic rẽ nhánh.
* **`REQ-TST-04` (SHOULD):** Ưu tiên dùng Fake/In-memory Implementation cho ranh giới lưu trữ và chỉ dùng Mock khi thực sự cần xác minh tương tác bên ngoài; không biến Mock thành rào cản refactor.

---

## 31. Module Ownership Rules *(Team-Scoped Governance)*

*(Áp dụng cho dự án làm việc nhóm từ Level 2–4; N/A cho dự án cá nhân hoặc nhóm siêu nhỏ.)*
* **Module Owner ≠ Độc quyền chỉnh sửa code:** Mỗi module có 1 **Owner** chịu trách nhiệm chính về sức khỏe kiến trúc, chất lượng tài liệu và phê duyệt thay đổi trên **Public Contract (`contracts/`)** — nhưng các thành viên khác vẫn được quyền gửi Pull Request đóng góp vào module thông qua quy trình Code Review minh bạch (không tạo nút thắt cổ chai hợp tác).
* **`REQ-OWN-01` (MUST — Team Level 2–4):** Mỗi module có Owner chịu trách nhiệm phê duyệt thay đổi Public Contract và ranh giới dữ liệu; cấu hình định tuyến review tự động (như tệp `CODEOWNERS`) cho thư mục `contracts/`.

---

## 32. Integration Rules *(Continuous & Real Integration)*

* **Không ép trình tự tuyến tính cứng nhắc:** Tích hợp diễn ra liên tục (**Continuous Integration**) ngay trong quá trình phát triển nhằm phát hiện lệch hợp đồng sớm nhất có thể, không dồn tích hợp vào cuối chu kỳ.
* **Mock Integration ≠ Real Integration:** Kiểm thử với Mock/Stub chỉ xác minh giả định nội bộ; trước khi phát hành, mọi ranh giới trọng yếu (Database thật, Message Broker, External Sandbox/Emulator) **bắt buộc phải vượt qua Real Integration Test** để xác minh hành vi thực tế.
* **`REQ-INT-01` (MUST):** Duy trì Continuous Integration tự động trên mọi Pull Request; không dùng Mock Integration để thay thế Real Integration Test đối với Database và các tích hợp trọng yếu.
