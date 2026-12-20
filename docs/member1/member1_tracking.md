# BẢNG THEO DÕI TIẾN ĐỘ & THAY ĐỔI — MEMBER 1 (NHÁNH `Khoi`)

> **Phạm vi chính (Member 1):** `auth`, `requirement`, `aiAssistant`, `commerce` (Backend + Frontend + Tests).  
> **Mở rộng theo yêu cầu:** Bổ sung logic **Gợi ý tối ưu thông minh & Chống báo tương thích giả** tại `WorkbenchPage.tsx` + Cache & xử lý lỗi `422` cho `recommendations/generate`.  
> **Nhánh Git:** `Khoi` (tracking `origin/Khoi`)  
> **Cập nhật lần cuối:** `2026-12-20`

---

## 1. Tổng hợp thay đổi cho AI / Thành viên khác đọc nhanh

### 1.1. Module `commerce` & Tab Đơn hàng Admin (Member 1)
- **Gộp giỏ hàng Guest → User khi đăng nhập (`backend/src/modules/commerce/`):**
  - `resolveCartOwner()` truyền cả `userId` và `sessionToken` (`x-cart-session`) khi đã đăng nhập.
  - `CommerceService.getOrCreateCart()` tự động gộp các `cartItem` từ giỏ Guest sang giỏ User trong `$transaction` và xóa giỏ Guest cũ.
- **Đặt hàng theo đúng món đã tích chọn (`selectedCartItemIds`):**
  - `POST /api/orders` (`CreateOrderSchema`) chấp nhận `selectedCartItemIds?: string[]` (optional, tương thích ngược 100%).
  - `CommerceService.createOrder()` chỉ tính tiền, giữ kho Atomic và xóa khỏi giỏ đúng các `cartItem` được chọn; các món chưa chọn vẫn giữ nguyên trong giỏ.
  - `CartCheckoutPage.tsx` đồng bộ checkbox chọn món với `selectedCartItemIds`, tính đúng `selectedTotalVnd`, tự động poll `GET /api/orders/:id/payment-status` mỗi 5s trên màn VietQR 10:00, và bổ sung nút *Hủy đơn* / *Đã nhận được hàng* (kèm `AlertDialog`) ngay trong Dialog chi tiết đơn.
- **Chặn thanh toán muộn trên đơn `CANCELLED`:**
  - `handleSepayWebhook()` trả `{ matched: false, reason: 'ORDER_CANCELLED' }` và `POST /api/orders/:id/simulate-paid` trả `409 ORDER_CANCELLED` nếu đơn đã bị hủy.
- **Hoàn thiện Tab Đơn hàng Admin 6 trạng thái (`frontend/src/features/admin/AdminPage.tsx`):**
  - Chỉ chỉnh sửa phần **Đơn hàng** (không đụng tab Kho linh kiện của Member 2).
  - Nối toàn bộ nút điều phối vào `PATCH /api/admin/orders/:id/status`: `PENDING_CONFIRMATION → CONFIRMED → ASSEMBLING → SHIPPING` (kèm form nhập `carrier`, `trackingCode`, `eta`) `→ DELIVERED`, và `Hủy & Hoàn kho` ở 3 trạng thái trước `SHIPPING`.
  - Hiển thị `carrier` / `trackingCode` thật từ DB (thay cho `'GHTK Express'` hardcode cũ), Timeline `OrderStatusHistory`, và `AlertDialog` xác nhận khi duyệt đơn VietQR chưa `PAID`, chốt `DELIVERED`, hoặc hủy đơn.
- **Copywriting sạch (`BR-010`):** Map ghi chú lịch sử trạng thái Admin sang tiếng Việt tự nhiên; bổ sung `AlertDialog` khi gỡ chip ràng buộc trên `ConfiguratorPage.tsx`.

### 1.2. Nâng cấp nút "Gợi ý tối ưu" & Chống lỗi hiển thị tại Tự lắp (`WorkbenchPage.tsx`)
- **Sửa lỗi hiển thị giả `"Tương thích 100%"`:**
  - Trước đây `WorkbenchPage.tsx` chỉ check `issues.length === 0 && filledCoreCount === 8`, dẫn đến khi API `/api/compatibility/check` đang tải hoặc lỗi 500 vẫn hiện xanh `"Tương thích 100%"`.
  - Đã bổ sung `getLocalCoreConflicts()` kiểm tra tức thời socket CPU/Main, chuẩn & số thanh RAM, chiều dài GPU, chiều cao tản nhiệt, form-factor, iGPU; và chỉ hiện **`Tương thích 100%`** khi `checkQuery.isSuccess && checkQuery.data?.isCompatible && filledCoreCount === 8`.
- **Luồng 3 nhánh cho nút `"Gợi ý tối ưu"`:**
  1. **Bàn trống (`0/8`) hoặc cấu hình hiện tại là bản gợi ý cũ chưa chỉnh tay:**
     - Nếu tiêu chí (`workloadId`, `autoBudget`, `objectivePolicy`) **không đổi** → chặn gọi API, hiện toast *"Cấu hình hiện tại đã là phương án tối ưu cho tiêu chí này"*.
     - Nếu tiêu chí **có đổi** → tự động giải mới và thay thế ngay (không cần bấm Làm mới trước). Đã sửa lỗi bị kẹt `office_igpu` khi chuyển sang nhu cầu khác.
  2. **Có tự chọn tay linh kiện VÀ đang có xung đột:** Hiện `AlertDialog` *"Hiện tại có các linh kiện đang bị xung đột, bạn có muốn đổi sang phương án tối ưu khác không?"* (**Có** → thay mới hoàn toàn; **Không** → giữ nguyên).
  3. **Có tự chọn tay linh kiện VÀ không có xung đột:** Hiện `AlertDialog` *"Bạn có muốn giữ lại những linh kiện trước đó đã chọn rồi hay không?"* (**Có** → gửi `pinnedSlots`, `pinnedAddons`, `pinnedPeripheralIds` tối ưu phần còn lại; **Không** → giải mới hoàn toàn).
  4. **Fallback `422 BUDGET_EXCEEDED` / `NO_CATALOG_SOLUTION`:** Hiện hộp thoại gợi ý tự chỉnh lại, nâng ngân sách lên mức tối thiểu, hoặc tạo cấu hình mới hoàn toàn.
- **Backend Solver & Cache (`optimization-solver.ts`, `recommendations.routes.ts`):**
  - Khi `pinnedSlots[cat]` không hợp lệ (vd: giữ CPU không có iGPU ở chế độ `useIgpu`) → trả `422 NO_CATALOG_SOLUTION` thay vì `500 DATA_INCOMPLETE_ERROR`.
  - Cache kết quả `/api/recommendations/generate` trong RAM 15 giây (tối đa 100 entries) gắn dấu vân tay kho (`catalogFingerprint`), giảm tải khi nhiều người dùng bấm cùng tiêu chí.

### 1.3. Script khởi động nhanh (`start-dev.bat`)
- Tự động dừng container Docker `backend`/`frontend` cũ và giải phóng cổng `3001`/`5173`, tạo `backend/.env` trỏ đúng cổng PostgreSQL `5433`, bật `postgres`, chạy Backend trước (kiểm tra `/health`), rồi chạy Frontend (kiểm tra `localhost:5173` / `127.0.0.1:5173`).

---

## 2. Danh sách file đã tạo mới / chỉnh sửa

| Nhóm | File | Nội dung chính |
| :--- | :--- | :--- |
| **Backend `commerce`** | `backend/src/modules/commerce/application/commerce.service.ts` | Gộp giỏ Guest→User, `selectedCartItemIds`, chặn webhook đơn `CANCELLED`, note tiếng Việt |
| **Backend `commerce`** | `backend/src/modules/commerce/presentation/commerce.routes.ts` | Truyền `sessionToken` khi login, validate `selectedCartItemIds`, chặn `simulate-paid` đơn `CANCELLED` |
| **Backend `optimization`** | `backend/src/modules/optimization/domain/optimization-solver.ts` | Trả `422 NO_CATALOG_SOLUTION` khi `pinnedSlots` không khớp chế độ `useIgpu` |
| **Backend `requirement`** | `backend/src/modules/requirement/presentation/recommendations.routes.ts` | Cache kết quả Solver 15s theo `catalogFingerprint` |
| **Frontend** | `frontend/src/features/admin/AdminPage.tsx` | Hoàn thiện tab Đơn hàng 6 trạng thái + vận đơn + `AlertDialog` |
| **Frontend** | `frontend/src/features/commerce/CartCheckoutPage.tsx` | Selective checkout, VietQR polling 5s, nút hủy/nhận hàng trong Dialog chi tiết |
| **Frontend** | `frontend/src/features/configurator/ConfiguratorPage.tsx` | `AlertDialog` xác nhận khi gỡ chip ràng buộc |
| **Frontend** | `frontend/src/features/workbench/WorkbenchPage.tsx` | Logic 3 nhánh "Gợi ý tối ưu", fallback `422`, chống báo "Tương thích 100%" giả |
| **Tests** | `backend/tests/suite2-scoring-solver.test.ts` | Thêm test `pinnedSlots` không có iGPU trả `422` |
| **Tests** | `backend/tests/suite5-commerce-sepay.test.ts` | Thêm test gộp giỏ Guest→User, selective checkout, chặn webhook đơn hủy |
| **Tests** | `frontend/src/testing/member1-flows.test.tsx` | Thêm test Admin chuyển trạng thái `ASSEMBLING → SHIPPING` |
| **Tests** | `frontend/src/testing/workbench-autosuggest.test.tsx` | **Mới:** 4 test phủ TH1, TH2, TH3 + Fallback `422` + lỗi `500` |
| **Dev Script** | `start-dev.bat` | **Mới:** Script khởi động nhanh Postgres + Backend + Frontend trên Windows |

---

## 3. Kết quả kiểm thử (Verified)
- **Backend:** `npm.cmd run typecheck` (`0` lỗi) · `npm.cmd test` (**7/7 files, 66/66 tests PASS**).
- **Frontend:** `npm.cmd run typecheck` (`0` lỗi) · `npm.cmd test` (**3/3 files, 16/16 tests PASS**) · `npm.cmd run build` (**PASS**).
