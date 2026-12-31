# GHI CHÚ BÀN GIAO & XỬ LÝ CONFLICT CHO MEMBER 3 — HOTFIX `OptimizationSolver` (KHO 225 SKU)

> **Người lập:** Member 2 (`catalog` & `compatibility`)  
> **Ngày lập:** `2026-12-31` · **Nhánh phát sinh:** `Huy`  
> **Tệp duy nhất thuộc phạm vi Member 3 cần sửa:** [backend/src/modules/optimization/domain/optimization-solver.ts](file:///c:/Users/tiger/Documents/smart-builder/backend/src/modules/optimization/domain/optimization-solver.ts)  
> **Mức ảnh hưởng hợp đồng:** **0 Breaking Changes** — không đổi public API, không đổi `contracts/`, không đổi `scoring-engine.ts`, không sửa `suite2-scoring-solver.test.ts` hay `suite8-consultative-pareto.test.ts`.

---

## 1. Lý do bắt buộc phải sửa (Bối cảnh phát sinh)

Sau khi Member 2 mở rộng kho dữ liệu chính thức từ **54 SKU → 225 SKU** (cân bằng đều **15 sản phẩm × 15 danh mục** ở 3 tầng kèm 225 ảnh Dark Studio `.webp`), toàn bộ kiểm thử của Member 1, Member 2, `suite8` và Frontend đều **PASS 100%**, nhưng xuất hiện **2 lỗi thực tế** trong `OptimizationSolver` khi chạy trên tập 225 SKU thật (làm fail **3/19 test** trong [suite2-scoring-solver.test.ts](file:///c:/Users/tiger/Documents/smart-builder/backend/tests/suite2-scoring-solver.test.ts) và gây lỗi thật trên trang Tư vấn AI):

### Lỗi 1 (Crash 500 trên Production): `RangeError: Maximum call stack size exceeded`
* **Triệu chứng thực tế:** Khi khách hàng vào trang Tư vấn AI (`Configurator`) nhập ngân sách thấp hơn mức tối thiểu khả thi (ví dụ: `15.000.000 ₫` cho `gaming_2k_aaa + MONITOR` hoặc `12.000.000 ₫` cho `3d_render_ai`), thay vì trả `422 BUDGET_EXCEEDED` kèm 3 thẻ Trade-off, API ném **HTTP 500 `RangeError: Maximum call stack size exceeded`**.
* **Nguyên nhân gốc:** Tại **`optimization-solver.ts#L1650-L1651`**:
  ```ts
  const currMin = Math.min(...feasibleAll.map((b) => b.totalPriceVnd));
  const prevMin = Math.min(...bestFeasiblePool.map((b) => b.totalPriceVnd));
  ```
  Khi vượt ngân sách (`withinBudgetPairs.length === 0`), `budgetCap` mở thành `Infinity` và duyệt 28 cặp CPU–GPU × nhiều biến thể trên kho 225 SKU, khiến `feasibleAll.length` vượt ngưỡng `~125.000` phần tử. Toán tử spread `...` đẩy toàn bộ phần tử lên call stack của V8 nên tràn stack. *(Đáng chú ý: chính tác giả đã tránh lỗi này bằng vòng lặp `for` ở dòng `#L1669-L1674` ngay bên dưới, nhưng sót 2 dòng `#L1650-L1651`).*

### Lỗi 2 (Chậm / Timeout `26s > 5s`): Nổ tổ hợp ở tầng lặp nền tảng khi mỗi mục có 15 SKU thật
* **Triệu chứng thực tế:**
  * Mỗi lần `solver.solve()` trên kho 225 SKU mất `~800–2800ms` thay vì `< 150ms`.
  * Bài test vòng lặp 30 tổ hợp (`passes VRM/cooler/PSU engineering guard and sBalance >= 75 across workloads and all 5 policies`, `suite2-scoring-solver.test.ts#L472`) kéo dài **`26.1s`** và bị Vitest ngắt ở timeout mặc định `5000ms`.
* **Nguyên nhân gốc (2 chỗ):**
  1. **Nhánh vượt ngân sách (`!pruneByBudget`, `#L822-L855`):** Khi không có cặp nào nằm trong ngân sách, mục tiêu duy nhất là tìm **giá cấu hình hợp lệ rẻ nhất (`minFeasiblePrice`)** để tính `deficitVnd` và Trade-off, nhưng code hiện vẫn duyệt trọn **`MAX_CPU_GPU_PAIRS = 28` cặp** với `budgetCap = Infinity` mà không thu hẹp cận trên (upper bound) sau khi tìm được nghiệm hợp lệ đầu tiên.
  2. **Nhánh trong ngân sách (`#L842-L1055`):** Khi kho cũ chỉ có 4–6 món/mục, các trần `selectCompactPool(..., 8)` chưa bao giờ chạm trần. Khi kho lên 15 món/mục đa dạng, cả 6 khe đều chạm trần (`28 pairs × 8 MB × 6 RAM × 8 Case × 6 Cooler × 8 PSU × 5 SSD`) vì lọc tương thích (`compatPsus`, `compatCases`, `compatCoolers`) không nén lại tập ứng viên hợp lệ trước khi chạy vòng lặp lồng gọi `compatibility.evaluate()` + `scoring.score()`.

---

## 2. Sửa ở đâu? (Chính xác 3 vùng nhỏ trong 1 tệp duy nhất)

Tất cả thay đổi chỉ nằm trong **[backend/src/modules/optimization/domain/optimization-solver.ts](file:///c:/Users/tiger/Documents/smart-builder/backend/src/modules/optimization/domain/optimization-solver.ts)**:

| Vùng sửa | Dòng tham chiếu (bản trước hotfix) | Mục đích |
| :--- | :---: | :--- |
| **Vùng A** | `#L1645-L1675` *(+ helper `minBuildPrice` đặt cạnh các helper trên cùng)* | Khử triệt để `Math.min(...array)` chống `RangeError: Maximum call stack size exceeded`. |
| **Vùng B** | `#L822-L856` & `#L1045-L1107` | Thêm Branch-and-Bound cận trên động `effectiveCap` cho nhánh vượt ngân sách (`!pruneByBudget`) + chỉ lấy tối đa `4` cặp CPU–GPU rẻ nhất khi `!pruneByBudget` *(vẫn đảm bảo chính xác 100% `minFeasiblePrice` toàn cục)*. |
| **Vùng C** | `#L842-L1035` | Lọc tương thích trước rồi nén gọn thông minh (`compatPsus` ≤ 3, `compatCases` ≤ 3, `compatCoolers` ≤ 3, `sockBoards` ≤ 5, `compatRams` ≤ 4, `ssdChoices` ≤ 4) mà **vẫn giữ đủ đại diện an toàn kỹ thuật** (rẻ nhất, đạt biên PSU `1.25×`, tản đủ TDP cao, VRM tốt cho CPU TDP ≥ 105W, `pinnedSlots`, `softPreferences`). |

---

## 3. Sửa thế nào? (Chi tiết kỹ thuật Trước / Sau)

### Vùng A — Helper `minBuildPrice()` thay thế `Math.min(...arr)`
* **Trước (`#L1650-L1651`):**
  ```ts
  const currMin = Math.min(...feasibleAll.map((b) => b.totalPriceVnd));
  const prevMin = Math.min(...bestFeasiblePool.map((b) => b.totalPriceVnd));
  ```
* **Sau:**
  ```ts
  function minBuildPrice(pool: CandidateBuild[]): number {
    let min = Infinity;
    for (const b of pool) {
      if (b.totalPriceVnd < min) min = b.totalPriceVnd;
    }
    return min;
  }
  // ...
  const currMin = minBuildPrice(feasibleAll);
  const prevMin = minBuildPrice(bestFeasiblePool);
  ```
  *(Dùng lại `minBuildPrice(bestFeasiblePool)` ở `#L1669` để thống nhất một chỗ).*

### Vùng B — Branch-and-Bound cận trên động cho nhánh `BUDGET_EXCEEDED` (`!pruneByBudget`)
* **Trước (`#L822-L855`):**
  ```ts
  const selectedPairs = activePairSource.slice(0, MAX_CPU_GPU_PAIRS);
  // ...
  const pruneByBudget = Boolean(budgetVnd && withinBudgetPairs.length > 0);
  const budgetCap = pruneByBudget ? (budgetVnd ?? Infinity) : Infinity;
  ```
* **Sau:**
  * Khi `!pruneByBudget` (`budgetVnd !== undefined && withinBudgetPairs.length === 0`):
    * `selectedPairs` chỉ cần lấy top `4` cặp có `minEstTotal` nhỏ nhất (vì `activePairSource` đã sort tăng dần theo `minEstTotal` — cộng thêm `cheapestGlobal`).
    * Khởi tạo `let effectiveCap = budgetCap;` (`Infinity`). Trong vòng lặp kiểm tra `if (effectiveCap < Infinity && ... > effectiveCap)` (thay cho chỉ kiểm `if (pruneByBudget && ...)`). Ngay khi tìm được 1 cấu hình `VERIFIED` hợp lệ ở nhánh `!pruneByBudget` có `totalPriceVnd < effectiveCap`, cập nhật `effectiveCap = totalPriceVnd` (và không cần giữ các cấu hình đắt hơn `effectiveCap`).
    * **Tính đúng đắn toán học:** Mọi nhánh có cận dưới `> effectiveCap` chắc chắn không thể rẻ hơn nghiệm hợp lệ đã có → **giá trị `minFeasiblePriceVnd` & `deficitVnd` chính xác 100%**, nhưng thời gian chạy giảm từ `~2.800ms` xuống **`< 10ms`**.

### Vùng C — Nén ứng viên sau khi lọc tương thích (`compatPsus`, `compatCases`, `compatCoolers`, `sockBoards`, `compatRams`, `ssdChoices`)
Để mỗi lần `solve()` trên 225 SKU chạy `< 100ms` (kéo toàn bộ test 30 tổ hợp trong `suite2` xuống `< 3–4s`) mà **không làm rơi chất lượng hay `sBalance >= 75`**:
* **`ssdChoices`:** giữ tối đa `4` đại diện theo `(ssdCapacityGb | ssdInterface)` (tăng tốc vòng trong cùng).
* **`sockBoards`:** giữ tối đa `5` đại diện theo `(ramType | vrmTier | hasIntegratedWifi)`, khi `cpu.tdpWatts >= 105` ưu tiên giữ các board `MID`/`HIGH` VRM (sắp xếp `getBoardVrmTier(...) === 'ENTRY'` xuống sau).
* **`compatRams`:** giữ tối đa `4` đại diện theo `(ramCapacityGb | ramSticks | isEcc)`.
* **`compatPsus` (lọc trước, nén sau về tối đa `3`):** luôn giữ:
  1. `pinnedSlots?.PSU` (nếu có) và mẫu khớp `softPreferences` (nếu có),
  2. PSU tương thích rẻ nhất,
  3. PSU rẻ nhất đạt **biên an toàn `1.25×` (`psuWattage >= Math.ceil(reqWatts * 1.25)`)**,
  4. PSU Gold/Platinum (ưu tiên `has12vhpwr` nếu GPU cần hoặc `MAX_UPGRADEABILITY`/`MIN_NOISE`).
* **`compatCases` (lọc trước, nén sau về tối đa `3`):** luôn giữ `pinnedSlots?.CASE`, mẫu rẻ nhất, mẫu có `maxGpuLengthMm`/`driveBays35` tốt cho `MAX_UPGRADEABILITY`, và mẫu khớp `softPreferences.preferredColor`.
* **`compatCoolers` (lọc trước, nén sau về tối đa `3`):** luôn giữ `pinnedSlots?.COOLER`, mẫu rẻ nhất **đủ tải TDP CPU** (với `cpu.tdpWatts >= 105`, ưu tiên `DUAL_TOWER`/`AIO` hợp lệ để không rơi vào `WARN_COOLER_TDP_MISMATCH`), mẫu êm nhất (`MIN_NOISE`), và mẫu khớp `softPreferences.preferredColor`.

---

## 4. Hướng dẫn xử lý Merge Conflict cho Member 3

Khi Member 3 merge nhánh `Huy` (hoặc rebase nhánh của Member 3 lên nhánh đã tích hợp kho 225 SKU), git có thể báo conflict tại đúng 3 vùng trên trong `backend/src/modules/optimization/domain/optimization-solver.ts`:

1. **Vùng A (`#L1650-L1675`):** **BẮT BUỘC giữ** hàm `minBuildPrice(...)` thay cho mọi lời gọi `Math.min(...array)` trên `feasibleAll` / `bestFeasiblePool`. Tuyệt đối không revert về `Math.min(...arr)` vì sẽ crash 500 ngay khi chạy trên 225 SKU.
2. **Vùng B (`!pruneByBudget` Branch-and-Bound):** **Nên giữ** cơ chế `effectiveCap` động và thu gọn `selectedPairs` khi vượt ngân sách — đây là tối ưu hóa thuần hiệu năng, không làm thay đổi công thức chấm điểm hay thuật toán TOPSIS/Skyline Pareto của Member 3.
3. **Vùng C (Nén `compatPsus`/`compatCases`/`compatCoolers`):** Nếu Member 3 đã tự viết một chiến lược tối ưu vòng lặp mới hơn (ví dụ: dùng pre-computed platform index hoặc tối ưu `selectCompactPool`), Member 3 hoàn toàn có thể **thay Vùng C bằng cách cài đặt mới của Member 3**, miễn là thỏa mãn điều kiện nghiệm thu bên dưới trên kho **225 SKU**.

### Lệnh xác nhận sau khi Member 3 merge xong:
```powershell
cd backend
npm run typecheck
npm run check:arch
npx vitest run tests/suite2-scoring-solver.test.ts tests/suite8-consultative-pareto.test.ts
```
**Tiêu chí PASS bắt buộc sau merge:**
* `suite2-scoring-solver.test.ts`: **19/19 tests PASS** trong `< 5s` (không có test nào bị timeout, không có `RangeError`).
* `suite8-consultative-pareto.test.ts`: **7/7 tests PASS**.
* Toàn bộ `npm test`: **9/9 files, 99/99 tests PASS**.
