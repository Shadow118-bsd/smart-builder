# SPC HARDWARE STUDIO (SMART PC BUILDER V2) — SYSTEM RULES & GOVERNANCE FRAMEWORK

> **Status:** Synced System Architecture Rules (Gate 1 + Gate 2 Aligned)  
> **Framework Standard:** Rule Engine Master Architecture V2.8 (3-Tier Catalog, iGPU, Two-Phase Solver & Hybrid Chat Governance)  
> **Architecture Pattern:** 4-Layer Clean Headless Architecture with Goal-Oriented Agent Orchestration  
> **Compliance Level:** Standard Level (3-Member Feature Module System)

---

## 1. Executive Summary & Architecture Overview

Hệ thống kết hợp mô hình **MVC (Model-View-Controller)** và **Clean Architecture (Robert C. Martin)** thành mô hình kiến trúc lai **4-Layer Clean Headless Architecture**:
* **Presentation Layer (Layer 1):** Web UI, Chat Widget, Express.js REST Controllers.
* **AI Orchestration Layer (Layer 2):** Agent Orchestrator lập kế hoạch động (Dynamic Planning Loop), chọn chuỗi công cụ từ allowlist 7 tools. **Lớp AI KHÔNG chứa nghiệp vụ, KHÔNG tự phán đoán tính tương thích hay tự tính lại điểm số.**
* **Business Capability Layer (Layer 3 - Cốt lõi Nghiệp vụ):** Catalog, CompatibilityEngine, ScoringEngine, OptimizationSolver, BuildHistoryService. **Hoạt động độc lập 100%, có thể chạy headless không cần AI.**
* **Data & Infrastructure Layer (Layer 4):** PostgreSQL, Prisma ORM, Gemini/OpenAI SDK.

---

## 2. Deterministic Compatibility Rules (`R1–R10`), Nhánh `iGPU` & Cảnh báo Ngoại vi

### 2.1. Phân định Trạng thái Xác minh (`verificationStatus`)
Khái niệm `verificationStatus` phản ánh **mức độ đầy đủ của dữ liệu kiểm tra**, độc lập với kết quả tương thích (`isCompatible`):

| Trường hợp thực tế | `isCompatible` | `verificationStatus` | Ý nghĩa nghiệp vụ & Xử lý |
| :--- | :---: | :---: | :--- |
| **Đã kiểm tra đầy đủ, không có xung đột** | `true` | `VERIFIED` | Đã xác minh theo các luật `R1–R10` (bao gồm kiểm tra `useIgpu` nếu áp dụng) với dữ liệu đầy đủ. Đủ điều kiện đưa vào Solver & cho phép Lưu/Xuất giỏ trên Workbench. |
| **Đã kiểm tra đầy đủ, phát hiện xung đột cứng** | `false` | `VERIFIED` | Cấu hình vi phạm ít nhất 1 luật cứng `R1–R10` (hoặc thiếu `hasIntegratedGpu` khi bật `useIgpu`). Chắc chắn bị loại khỏi Solver và bị chặn Lưu/Xuất giỏ trên Workbench. |
| **Thiếu dữ liệu nên chưa xác minh được một số luật** | `true` | `PARTIAL` | Tạm thời chưa phát hiện xung đột, nhưng còn rủi ro chưa kiểm chứng. Solver **KHÔNG** đưa vào kết quả tư vấn chính thức. |
| **Phát hiện xung đột cứng, đồng thời còn luật chưa xác minh** | `false` | `PARTIAL` | **Chắc chắn bị loại** vì đã có vi phạm cứng (dù các luật khác còn thiếu dữ liệu). |

> **Quy tắc `checkedRules`:** Chỉ liệt kê danh sách các luật trong `R1–R10` **thực sự đã đủ dữ liệu để đánh giá**.

### 2.2. Danh sách 10 Luật Tương thích Cứng (`R1–R10`) & Nhánh `iGPU`:
1. **R1 (CPU ↔ Mainboard Socket & Support):**
   $$\text{CPU.socket} == \text{Mainboard.socket}$$
2. **R2 (RAM ↔ Mainboard Generation & Capacity):**
   $$\text{RAM.generation} == \text{Mainboard.ram\_type} \quad \land \quad \text{RAM.sticks} \le \text{Mainboard.ram\_slots}$$
3. **R3 (Mainboard ↔ Case Form Factor):**
   $$\text{Case.supported\_form\_factors} \, \text{CONTAINS} \, \text{Mainboard.form\_factor}$$
4. **R4 (PSU ↔ Công suất tải hệ thống — Có nhánh `iGPU`):**
   * Khi có GPU rời: $\text{PSU.wattage} \ge (\text{CPU.tdp} + \text{GPU.tdp} + 70\text{W System Base})$.
   * Khi bật **`useIgpu == true`** *(không lắp GPU rời)*: Bắt buộc $\text{CPU.hasIntegratedGpu} == \text{true}$ (nếu `false` $\to$ vi phạm `ERR_NO_IGPU`), và công suất tải rút gọn thành $\text{PSU.wattage} \ge (\text{CPU.tdp} + 70\text{W})$.
   *(Nếu thiếu TDP CPU/GPU $\to$ R4 không thể xác minh, gắn `WARN_UNKNOWN_TDP` và loại tiêu chí tải nguồn khỏi mẫu số $S_{\text{Fit}}$).*
5. **R5 (PSU ↔ Đầu cắm nguồn PCIe/EPS):**
   Kiểm tra số lượng và chủng loại đầu cắm (CPU EPS 8-pin; PCIe 8-pin / 12VHPWR chỉ kiểm tra khi không bật `useIgpu`).
6. **R6 (GPU ↔ Case Physical Clearance):**
   $$\text{GPU.length\_mm} \le \text{Case.max\_gpu\_length\_mm}$$
   *(Miễn trừ khi bật `useIgpu == true` và không gắn GPU rời).*
7. **R7 (Tản nhiệt ↔ CPU Socket & Case Height/Radiator Clearance):**
   Khả năng hỗ trợ socket của CPU và chiều cao tản khí (hoặc kích thước radiator của AIO) phù hợp với case.
8. **R8 (Mở rộng Tầng 2 — Ổ cứng HDD 3.5" ↔ Khay chứa Case):**
   $$\text{Count}(\text{HDD}_{3.5"}) \le \text{Case.drive\_bays\_35}$$
9. **R9 (Mở rộng Tầng 2 — Quạt thùng máy ↔ Slot Quạt Case):**
   $$\text{Count}(\text{CASE\_FAN}_{120\text{mm}}) \le \text{Case.max\_fans\_120mm}$$
10. **R10 (Mở rộng Tầng 2 — Card mở rộng ↔ Khe PCIe trống Mainboard):**
    $$\text{Count}(\text{EXPANSION\_CARD}) \le \text{Mainboard.available\_pcie\_slots}$$
    *(Nếu chọn Card Wi-Fi trên Mainboard đã có `hasIntegratedWifi == true`, hệ thống gắn cảnh báo mềm dư thừa tính năng và vẫn kiểm tra khe PCIe khả dụng).*

### 2.3. Cảnh báo Mềm Ngoại vi (Tầng 3: `MONITOR`, `KEYBOARD`, `MOUSE`, `AUDIO`)
* Ngoại vi Tầng 3 **không** làm fail các luật cứng `R1–R10`, nhưng phát cảnh báo mềm tư vấn:
  * **`WARN_MONITOR_RES_GPU_MISMATCH`:** Cảnh báo khi Màn hình `2K/4K` hoặc tần số quét cao `>= 144Hz` ghép với cấu hình `useIgpu == true` hoặc GPU phân khúc thấp.

### 2.4. Ranh giới Mô hình hóa Phần cứng (Explicit MVP Limitations)
* **BIOS Compatibility:** Hệ thống giả định mainboard trong catalog xuất xưởng đã có phiên bản BIOS hỗ trợ thế hệ CPU cùng socket.
* **Độ dày GPU (Slot thickness):** Chưa mô hình hóa việc card dày 3.5-slot che lấp vật lý các khe PCIe phụ bên dưới.
* **RAM XMP/EXPO Stability:** Chỉ kiểm tra bus JEDEC tiêu chuẩn và dung lượng tối đa, chưa mô phỏng độ ổn định ép xung bộ nhớ.
* **Điều khiển ARGB Hub:** Đã kiểm tra số lượng khay 3.5" (`R8`), slot quạt 120mm (`R9`) và khe PCIe mở rộng (`R10`); chưa mô hình hóa chia nhánh header ARGB 5V/12V riêng.

---

## 3. Scoring Engine & Chính sách Dữ liệu (Member 3 Owner)

Tất cả các điểm số thành phần và tổng thể đều được chuẩn hóa nằm trong đoạn $[0, 100]$.

### 3.1. Điểm Hiệu năng ($S_{\text{Perf}}$), iGPU, Partial Benchmark & Chính sách Dữ liệu
* **Ý nghĩa:** Điểm hiệu năng tương đối so với cấu hình chuẩn Baseline (i5-12400F + RTX 3060). Baseline đạt **50 điểm**.
* **Công thức chuẩn (Full Build):**
  $$S_{\text{Perf}} = \min\left(100, \, 50 \cdot \left[ \alpha \frac{\text{CPU\_Bench}}{12000} + (1 - \alpha) \frac{\text{Effective\_GPU\_Bench}}{8800} \right]\right)$$
  * Trong đó: nếu `useIgpu == true` (không dùng GPU rời), $\text{Effective\_GPU\_Bench} = \text{CPU.igpuBenchmarkScore}$; ngược lại dùng `GPU_Bench`.
* **Chế độ Partial Live Benchmark (Custom Workbench):**
  * Khi người dùng đang lắp dở trên bàn Tự lắp (mới có CPU, GPU hoặc RAM), `ScoringEngine.evaluatePartial()` nội suy trực tiếp từ các thành phần đã chọn (`benchmarkStatus: "PARTIAL_LIVE"`) thay vì trả `0` hoặc lỗi, giúp người dùng thấy ngay FPS/Render/Watt dự kiến thay đổi theo từng món vừa chọn.
* **Bảng trọng số $\alpha$ chính thức:**
  * `gaming_1080p`: $\alpha = 0.35$ (CPU 35%, GPU 65%)
  * `gaming_2k_aaa`: $\alpha = 0.25$ (CPU 25%, GPU 75% - dồn trọng số tối đa cho card đồ họa)
  * `video_editing_4k`: $\alpha = 0.50$ (CPU 50%, GPU 50%)
  * `web_dev_docker`: $\alpha = 0.80$ (CPU 80%, GPU 20%)
  * `office_igpu` *(Văn phòng / Học tập iGPU)*: $\alpha = 0.85$ (CPU 85%, iGPU 15%)
* **Chỉ số Benchmark Tác vụ Tất định (Deterministic Outputs):**
  * Từ điểm linh kiện, TDP & loại tản nhiệt, `ScoringEngine` xuất thêm 5 chỉ số phục vụ giao diện: `fps1080p`, `fps2k`, `render4kScore`, `estimatedWatts`, `noiseDb` và `bottleneckPct` (cảnh báo nghẽn cổ chai CPU↔GPU nếu chênh lệch tương đối vượt ngưỡng).

* **Quy tắc khi Benchmark bị `null` (Candidate Skipping vs Data Error):**
  * Nếu một linh kiện có `benchmark.score === null` và `isEstimated === false`: Solver **tự động bỏ qua linh kiện này** khi tìm kiếm ứng viên tối ưu hóa, không làm lỗi hệ thống (Candidate Skipping).
  * Chỉ trả về lỗi `DATA_INCOMPLETE_ERROR` khi **toàn bộ linh kiện của một danh mục** (ví dụ toàn bộ GPU) đều không có benchmark, khiến solver không thể chấm điểm bất kỳ tổ hợp nào.
  * Nếu linh kiện sử dụng điểm ước lượng: `isEstimated` bắt buộc là `true`, ghi rõ `estimationMethod` và `referenceComponentId`. Cảnh báo `WARN_ESTIMATED_BENCHMARK` bắt buộc lưu vào snapshot và hiển thị trên giao diện.

### 3.2. Điểm Giá trị / P/P ($S_{\text{Value}}$) — Mốc Tham chiếu & Tách Giá Ngoại vi
* Baseline: $S_{\text{Perf}} = 50$, giá tham chiếu $16.0$ triệu VND (khảo sát tháng 10/2026), định mức P/P $75$ điểm $\implies K = 24$.
* **Công thức chuẩn (Chỉ tính trên Thùng PC):**
  $$S_{\text{Value}} = \min\left(100, \, \frac{S_{\text{Perf}}}{\text{PC\_Core\_And\_Internal\_Price (triệu VND)}} \times 24\right)$$
  * **Quy tắc tách giá Ngoại vi:** Màn hình, Bàn phím, Chuột, Tai nghe/Loa (Tầng 3) **bị loại trừ khỏi mẫu số** khi chấm $S_{\text{Value}}$ của thùng PC để bảo toàn độ chính xác P/P hiệu năng hệ thống.

### 3.3. Điểm Phù hợp Nhu cầu mềm ($S_{\text{Fit}}$) — Chuẩn hóa Trọng số Động
$$S_{\text{Fit}} = \frac{\sum_{i \in \text{Active}} w_i \cdot s_i}{\sum_{i \in \text{Active}} w_i}$$

* **Bảng Tiêu chí Đánh giá:**
  1. **Tải Nguồn ($s_{\text{psu}}$, $w_1 = 40$, Luôn kích hoạt nếu có đủ TDP):**
     * Tải $50\% - 70\%$: **$100$ điểm** (Vùng vận hành ưu tiên thiết kế).
     * Tải $70\% - 85\%$: **$90$ điểm**.
     * Tải $85\% - 100\%$: **$60$ điểm** (Cảnh báo tải cao).
     * Tải $< 50\%$: **$75$ điểm** (Thừa công suất, trừ điểm lãng phí).
     *(Tải $> 100\%$ là vi phạm cứng, đã bị loại từ trước).*
  2. **Dung lượng RAM ($s_{\text{ram}}$, $w_2 = 30$, Luôn kích hoạt):**
     * Bằng dung lượng min yêu cầu: **$90$ điểm**.
     * Lớn hơn dung lượng min yêu cầu: **$100$ điểm**.
  3. **Thương hiệu ($s_{\text{brand}}$, $w_3 = 15$, Kích hoạt nếu user có chọn `preferredBrand`):**
     * Khớp thương hiệu ưu tiên: **$100$ điểm**; Khác: **$70$ điểm**.
  4. **Màu sắc ($s_{\text{color}}$, $w_4 = 15$, Kích hoạt nếu user có chọn `colorTheme` khác `ANY`):**
     * Khớp màu: **$100$ điểm**; Khác: **$70$ điểm**.

### 3.4. Điểm Tổng Thể ($S_{\text{Overall}}$)
$$S_{\text{Overall}} = \beta_{\text{Perf}} \cdot S_{\text{Perf}} + \beta_{\text{Fit}} \cdot S_{\text{Fit}} + \beta_{\text{Value}} \cdot S_{\text{Value}}$$
$$\text{với } \beta_{\text{Perf}} + \beta_{\text{Fit}} + \beta_{\text{Value}} = 1.0$$

*Bảng trọng số là mục tiêu thiết kế ban đầu của dự án:*
* `gaming_1080p`: $\beta_{\text{Perf}} = 0.35, \, \beta_{\text{Fit}} = 0.25, \, \beta_{\text{Value}} = 0.40$
* `gaming_2k_aaa`: $\beta_{\text{Perf}} = 0.50, \, \beta_{\text{Fit}} = 0.25, \, \beta_{\text{Value}} = 0.25$
* `video_editing_4k`: $\beta_{\text{Perf}} = 0.35, \, \beta_{\text{Fit}} = 0.45, \, \beta_{\text{Value}} = 0.20$
* `web_dev_docker`: $\beta_{\text{Perf}} = 0.25, \, \beta_{\text{Fit}} = 0.50, \, \beta_{\text{Value}} = 0.25$

---

## 4. Optimization Engine: Mô hình Constraints & Objectives Mở rộng

Solver được mô hình hóa theo bài toán Tối ưu hóa Ràng buộc Đa Mục tiêu:
$$\max \quad \text{Objective Function}(\mathbf{x}) \quad \text{s.t.} \quad \mathbf{x} \in \text{Feasible Region}(\text{Constraints})$$

### 4.1. Phân định Ràng buộc Cứng (Constraints) vs Mục tiêu Linh hoạt (Objectives)
* **Constraints (Điều kiện Bắt buộc 100%):**
  * $\text{Total Price (Core + Requested Peripherals/Addons)} \le \text{Budget}$
  * Đầy đủ **8 slot Lõi PC** *(hoặc **7 slot + `useIgpu == true`**)* cùng các linh kiện Tầng 2/Tầng 3 được yêu cầu hoặc đang ghim trong **`pinnedSlots`**.
  * **10 luật tương thích `R1–R10`** với `verificationStatus == "VERIFIED"`.
  * Đáp ứng ngưỡng tối thiểu của Workload (`minRamGb`, `minVramGb`...).
* **Objectives (Hàm Mục tiêu Tối ưu hóa):**
  * `BEST_BALANCED`: Cực đại hóa $S_{\text{Overall}}$
  * `BEST_PERFORMANCE`: Cực đại hóa $S_{\text{Perf}}$
  * `BEST_VALUE`: Cực đại hóa $S_{\text{Value}}$ với điều kiện $S_{\text{Fit}} \ge 85$
  * `MIN_NOISE` (Tối ưu Độ êm ái):
    $$S_{\text{Quiet}} = 0.6 \cdot s_{\text{cooler\_quiet}} + 0.4 \cdot s_{\text{psu\_quiet}}$$
    *(AIO = 100, Tháp đôi = 85, Tháp đơn = 70; Nguồn Gold tải $\le 60\%$ = 100, Bronze tải $> 75\%$ = 70).*
  * `MAX_UPGRADEABILITY` (Tối ưu Khả năng Nâng cấp):
    $$S_{\text{Upgrade}} = 0.4 \cdot s_{\text{psu\_headroom}} + 0.3 \cdot s_{\text{ram\_expand}} + 0.3 \cdot s_{\text{main\_tier}}$$
    *(Nguồn dư $\ge 250\text{W}$ = 100; Main còn 2 khe RAM trống = 100; Chipset `B550/B650/B760/B850/X670/X870/Z690/Z790` = 100, `H610/A620` = 60).*

### 4.2. Two-Phase Budget Split (Giải Trọn Bộ PC + Màn Hình/Ngoại vi)
Khi yêu cầu có kèm **Màn hình** (hoặc ngoại vi Tầng 3) trong tổng ngân sách $B$:
1. **Pha 1 (Dự phòng Ngoại vi):** Chọn ứng viên Màn hình / Ngoại vi phù hợp nhất với Workload (ví dụ Đồ họa ưu tiên độ phủ màu sRGB cao/IPS; Gaming ưu tiên `>= 144Hz`) trong ngưỡng phân bổ mục tiêu (mặc định ~18–25% ngân sách $B$), xác định chi phí $P_{\text{periph}}$.
2. **Pha 2 (Giải Lõi PC):** Đặt ngân sách khả dụng cho Thùng PC là $B_{\text{pc}} = B - P_{\text{periph}}$ và chạy Solver tối ưu trên Lõi PC + Mở rộng nội bộ $\to$ đảm bảo đủ cả Thùng PC lẫn Màn hình cân đối, tránh trường hợp dồn 100% tiền vào VGA khiến hụt ngân sách màn hình.

### 4.3. Quy trình 3 Bước Phân loại Lỗi & 3 Phương Án Trade-off
1. **Bước 1 (Kiểm tra dữ liệu):** Thiếu giá hoặc thông số cốt lõi trong catalog khiến 1 slot không có linh kiện hợp lệ $\to$ Trả về `DATA_INCOMPLETE_ERROR`.
2. **Bước 2 (Tìm cấu hình hợp lệ):** Duyệt các tổ hợp hợp lệ đáp ứng Workload, `pinnedSlots` và 10 luật `R1–R10` với trạng thái `VERIFIED`. Nếu không tìm thấy bất kỳ tổ hợp nào $\to$ Trả về `NO_CATALOG_SOLUTION`.
3. **Bước 3 (Xét ngân sách & Gợi ý Trade-off):** Lấy cấu hình hợp lệ rẻ nhất $P_{\min\_feasible}$. Nếu $P_{\min\_feasible} > \text{Budget}$ $\to$ Trả về `BUDGET_EXCEEDED` ($422$) kèm $\Delta = P_{\min\_feasible} - \text{Budget}$ và **tối đa 3 phương án Trade-off đề xuất** (`(1)` Bật nhánh `iGPU` hoặc giảm GPU xuống 1 bậc; `(2)` Tạm tách Màn hình/Phụ kiện để ưu tiên thùng PC; `(3)` Giữ cấu hình chuẩn kèm mức ngân sách bổ sung $\Delta$).

---

## 5. Ranh giới Quyền hạn Agent & Guardrails Thực thi

Để đảm bảo Agent hoạt động an toàn, có kiểm soát và ngăn chặn rủi ro vượt quyền:

### 5.1. Phân cấp 3 Cấp độ Quyền hạn Thực thi
1. **Cấp độ READ (Tự động chạy):**
   * Các tool: `getBuildSnapshot`, `getBuildEvaluation`, `revalidateBuild`, `compareBuilds`.
   * Backend kiểm tra: Người dùng sở hữu build hoặc build đang ở chế độ Public.
2. **Cấp độ PROPOSE (Đề xuất & Tính toán tạm thời):**
   * Các tool: `findCompatibleReplacements`, `reoptimizeBuild`.
   * Chỉ trả về ứng viên đề xuất và cấu hình draft. **Agent KHÔNG CÓ QUYỀN ghi trực tiếp vào cơ sở dữ liệu.**
3. **Cấp độ WRITE (Ghi dữ liệu chính thức):**
   * Lưu cấu hình (`POST /api/builds/:id/save`) hoặc Áp dụng linh kiện vĩnh viễn.
   * **Bắt buộc:** Backend sinh `confirmationToken` trong response action. Người dùng phải chủ động bấm xác nhận trên giao diện UI để gửi request kèm JWT Auth. Backend kiểm tra quyền độc lập trước khi thực hiện lệnh ghi DB.

### 5.2. Loop Bounds & Loop Detection Guardrails
* **Max Steps:** Tối đa **4 bước xử lý liên hoàn** cho một câu hỏi người dùng.
* **Loop Detection:** Nếu Agent gọi cùng một tool với bộ tham số giống nhau 2 lần liên tiếp $\to$ Backend lập tức ngắt vòng lặp, buộc Agent chuyển sang bước tổng hợp câu trả lời từ dữ liệu sẵn có.
* **Timeout:** Toàn bộ chu trình xử lý hội thoại có giới hạn cứng **10000ms (10s)**.

### 5.3. Chat AI lai (`Adaptive Grill-Me + Multi-Slot NLP`) & Quy tắc Copywriting
* **Kho trạng thái `RequirementState`:** Lưu bền vững ở `conversation_contexts.requirementStateJson` gồm `budget`, `workloadId`, `needsMonitor`, `useIgpu`, `pinnedSlots`, `softPreferences`, `askedQuestions[]`.
* **Cơ chế thích ứng:** Lượt đầu bóc tách đa trường từ câu tự nhiên (`Multi-Slot NLP`). Nếu còn thiếu thông tin cốt lõi, phát **tối đa 3 câu hỏi Adaptive Interview** dạng lựa chọn nhanh kèm nút **Bỏ qua để build ngay**; khách luôn có thể xen kẽ gõ câu tự nhiên hoặc chọn đáp án mà không bị khóa luồng.
* **Quy tắc Copywriting Khách hàng:** Các chuỗi trả về cho khách hàng sử dụng tiếng Việt tự nhiên mô tả lợi ích phần cứng; tuyệt đối không hiển thị mã nội bộ (`R1–R10`, `Grill-Me`, `NLP`, `2-Phase`, `Solver`, `ACID`, `BUDGET_EXCEEDED`) trên giao diện người mua.

---

## 6. Ma trận Kiểm thử Tích hợp (Integration Test Matrix)

Dự án bắt buộc phải vượt qua **5 Test Suites** trước khi nghiệm thu:

1. **Suite 1 (`Compatibility R1–R10 & iGPU`):** Kiểm thử unit tests độc lập cho 10 luật `R1–R10`, nhánh `useIgpu`, cảnh báo mềm Ngoại vi và 4 trạng thái của `verificationStatus` (Coverage $\ge 90\%$).
2. **Suite 2 (`Scoring, Two-Phase Solver & Error Codes`):** Kiểm thử công thức $S_{\text{Perf}}$ (Full + Partial + iGPU), $S_{\text{Value}}$ (tách giá ngoại vi), $S_{\text{Fit}}$, $S_{\text{Overall}}$, Two-Phase Budget Split và 3 mã lỗi Solver kèm 3 phương án Trade-off.
3. **Suite 3 (`Hybrid Chat & Agentic Orchestrator Loop`):** Kiểm thử `RequirementState` (Adaptive Interview tối đa 3 câu + Skip + Multi-Slot NLP), Agent Planning Loop, Loop Detection và Max Steps/Timeout.
4. **Suite 4 (`Auth, Profile & Snapshot Security`):** Kiểm thử `GET/PATCH /api/auth/me`, ranh giới `READ`/`PROPOSE`/`WRITE`, `confirmationToken`, `builds` 3 tầng bất biến, Optimistic Locking & `DELETE /api/builds/saved/:savedId` ABAC.
5. **Suite 5 (`Commerce ACID & Order Tracking 6 Statuses`):** Kiểm thử Revalidate 3 tầng trước xuất giỏ (`newPriceVnd`), đặt đơn đồng thời món cuối cùng (`OUT_OF_STOCK`), `Idempotency-Key`, chuyển tiếp 6 trạng thái đơn hàng (`OrderStatusHistory`), và hoàn tồn kho Atomic khi hủy trước `SHIPPING`.
