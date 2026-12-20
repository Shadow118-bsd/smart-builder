# BẢNG THEO DÕI TIẾN ĐỘ & THAY ĐỔI — MEMBER 1 (NHÁNH `Khoi`)

> **Phạm vi chính (Member 1):** `auth`, `requirement`, `aiAssistant`, `commerce` (Backend + Frontend + Tests).  
> **Mở rộng & Đồng bộ nhóm:** Nâng cấp nút **Gợi ý tối ưu thông minh (3 nhánh)** tại `WorkbenchPage.tsx`, nâng cấp **Dashboard Tổng quan & Đơn hàng Admin**, Cache Solver + xử lý lỗi `422`, và đã merge đầy đủ code mới nhất từ `origin/Huy` (`5ee3604` + `c7b9b47`).  
> **Nhánh Git:** `Khoi` (tracking `origin/Khoi`)  
> **Cập nhật lần cuối:** `2026-12-21`

---

## 1. Chi tiết toàn bộ thay đổi (Thêm / Sửa / Xóa)

### 1.1. Module `commerce` & `auth` (Member 1 — Backend)
- **Thêm mới / Nâng cấp:**
  - `GET/PATCH /api/auth/me` xem & cập nhật hồ sơ (`fullName`, `phone`, `defaultAddress`, đổi mật khẩu kiểm tra `currentPassword`, ẩn `passwordHash`).
  - **Gộp giỏ hàng Guest → User tự động khi đăng nhập** (`resolveCartOwner` truyền kèm `x-cart-session`, `CommerceService.getOrCreateCart` gộp `cartItem` trong `$transaction` và xóa giỏ tạm).
  - **Đặt hàng theo đúng món đã tích chọn (`selectedCartItemIds?: string[]`)** trong `POST /api/orders` (tương thích ngược 100%, giữ lại các món chưa chọn trong giỏ).
  - **Chặn thanh toán muộn trên đơn `CANCELLED`:** Webhook SePay trả `ORDER_CANCELLED`, endpoint `simulate-paid` trả `409 ORDER_CANCELLED`.
  - **Vòng đời đơn hàng 6 trạng thái (`PATCH /api/admin/orders/:id/status`, `POST /api/orders/:id/confirm-delivery`, `POST /api/orders/:id/cancel`):** Ghi `OrderStatusHistory` với mô tả tiếng Việt tự nhiên (không lộ enum nội bộ `BR-010`), hoàn kho Atomic khi hủy ở 3 trạng thái đầu (`PENDING_CONFIRMATION`, `CONFIRMED`, `ASSEMBLING`), chặn hủy khi đã `SHIPPING` / `DELIVERED`.

### 1.2. Dashboard Tổng quan & Tab Đơn hàng Admin (`frontend/src/features/admin/AdminPage.tsx`)
- **Tab `Tổng quan` (Thêm mới & Sửa):**
  - **Ô KPI `Sắp/hết hàng (≤ 5)`:** Thêm nút **`Xem chi tiết →`** ở góc dưới bên phải → bấm vào tự chuyển sang tab **Kho linh kiện**, bật sẵn bộ lọc **`Chỉ sắp hết ≤ 5`** và reset các bộ lọc tầng/loại/tìm kiếm cũ.
  - **Biểu đồ dòng doanh thu (`RevenueAreaChart`):**
    - **Xóa** dữ liệu mẫu tĩnh `CHART_SERIES`, **thay bằng** dữ liệu doanh thu thật gom theo từng ngày từ `allOrders` (tự loại bỏ đơn `CANCELLED`, tách *Bộ PC đồng bộ* vs *Linh kiện lẻ*).
    - **Thêm** bộ lọc **`Từ ngày` – `Đến ngày`** (`<input type="date">` cho phép vừa gõ tay vừa bấm icon lịch chọn ngày), đồng bộ với 2 nút chọn nhanh **`7 ngày`** / **`30 ngày`**.
    - **Thêm cảnh báo lỗi đầu vào (`role="alert"`):** `Từ ngày > Đến ngày`, khoảng ngày `> 90 ngày`, bỏ trống/sai định dạng ngày; xử lý an toàn 0 đơn hoặc xem 1 ngày (không sinh `NaN` trên SVG).
- **Tab `Đơn hàng` (Thêm mới, Sửa & Xóa):**
  - **Thêm** Combobox **Đơn vị vận chuyển** gồm 4 hãng (`GHTK Express`, `Giao Hàng Nhanh (GHN)`, `Viettel Post`, `J&T Express`) khi bàn giao sang `Đang giao`.
  - **Di chuyển** nút **`Hủy & Hoàn kho`** từ trong hộp thoại Chi tiết ra **bảng Đơn hàng ngoài (nằm bên trái nút `Chi tiết`)**, chỉ hiển thị ở 3 trạng thái trước khi giao (`Chờ xác nhận`, `Đã xác nhận`, `Đang lắp ráp`); ẩn hoàn toàn khi đã `Đang giao`, `Đã giao`, `Đã hủy`.
  - **Thêm** hộp thoại `AlertDialog` hủy đơn riêng: **bắt buộc nhập lý do** (tối thiểu 3 ký tự, chặn khoảng trắng, báo lỗi inline ngay nếu thiếu), giữ nguyên lý do nếu API lỗi để thử lại.
  - **Xóa** ô nhập lý do & nút hủy cũ bên trong hộp thoại Chi tiết/Giao hàng; thay `'GHTK Express'` hardcode bằng `carrier` & `trackingCode` thật; hiển thị Timeline `OrderStatusHistory`.

### 1.3. Giao diện Giỏ hàng & Tư vấn AI (`CartCheckoutPage.tsx`, `ConfiguratorPage.tsx`, `ProfileModal.tsx`)
- **`CartCheckoutPage.tsx`:** Đồng bộ checkbox chọn món với `selectedCartItemIds` (khóa nút đặt nếu bỏ chọn hết), tự động poll `GET /api/orders/:id/payment-status` mỗi 5s trên màn VietQR 10:00, thêm nút *Hủy đơn* / *Đã nhận được hàng* (kèm `AlertDialog`) ngay trong Dialog chi tiết đơn.
- **`ConfiguratorPage.tsx`:** Nối trực tiếp `/api/assistant/chat` (Hybrid Interview 3 câu + Multi-Slot NLP + Trade-off 3 phương án), bổ sung `AlertDialog` xác nhận khi gỡ chip ràng buộc (`Kèm màn hình` / `Dùng iGPU`) và khi làm mới hội thoại.
- **`ProfileModal.tsx`:** Đồng bộ thật với `GET/PATCH /api/auth/me` và tự điền SĐT/địa chỉ mặc định sang Checkout.

### 1.4. Nâng cấp nút "Gợi ý tối ưu" & Đồng bộ `origin/Huy` (`WorkbenchPage.tsx`, Solver)
- **Tự lắp thủ công (`WorkbenchPage.tsx`):**
  - Triển khai **luồng 3 nhánh** cho nút **"Gợi ý tối ưu"**: (1) Bàn trống / cấu hình gợi ý cũ → chặn bấm lặp nếu không đổi tiêu chí, tự thay mới nếu đổi tiêu chí (sửa lỗi kẹt `office_igpu`); (2) Tự chọn có xung đột → `AlertDialog` hỏi *Có / Không*; (3) Tự chọn không xung đột → `AlertDialog` hỏi giữ lại (`pinnedSlots`, `pinnedAddons`, `pinnedPeripheralIds`) hay tạo mới, kèm hộp thoại Fallback khi gặp `422 BUDGET_EXCEEDED` / `NO_CATALOG_SOLUTION`.
  - Chống báo giả `"Tương thích 100%"` bằng kiểm tra cục bộ tức thời (`getLocalCoreConflicts`) kết hợp kết quả `VERIFIED`/`PARTIAL` từ `origin/Huy`.
- **Backend Solver & Cache:**
  - `optimization-solver.ts`: Trả `422 NO_CATALOG_SOLUTION` khi `pinnedSlots` không khớp chế độ `useIgpu` (thay vì `500`).
  - `recommendations.routes.ts`: Cache kết quả Solver 15s (tối đa 100 entries) theo `catalogFingerprint`.
- **Đã merge `origin/Huy` (`875aa6c`):** Tích hợp đủ sub-module Compatibility (`R1–R10`, `23` test) và **54 ảnh `.webp` thực tế** (đã chạy `db:seed` cập nhật DB).

### 1.5. Script & Tài liệu
- **Thêm mới `start-dev.bat`:** Tự động dừng container Docker `backend`/`frontend` cũ & giải phóng cổng `3001`/`5173`, tạo `backend/.env` trỏ cổng DB `5433`, bật PostgreSQL, chạy Backend trước (kiểm tra `/health`), rồi chạy Frontend (kiểm tra `localhost:5173` / `127.0.0.1:5173`).
- **Thêm mới `docs/member1/member1_demo_and_test.md`:** Bảng test chi tiết từng chức năng + kịch bản demo 5 bước.

### 1.6. Đồng bộ nhánh `origin/Huy` (`4eabf81`) & `origin/Dat` (`18989bb` → `1afed1d`)
- **Merge `origin/Huy` (`4eabf81`):** Fast-forward cập nhật xử lý conflict ở `WorkbenchPage.tsx` và `app-ui.test.tsx`.
- **Merge `origin/Dat` (`18989bb`):** Tích hợp luồng **PC Upgrade cô lập** (`UpgradePage.tsx`, `upgrade.service.ts`, `scoring-engine.ts`) và **retry transaction `P2034` chống xung đột khi thêm giỏ hàng đồng thời** (`commerce.service.ts`), đồng thời xử lý conflict theo hướng giữ phần chặt chẽ hơn:
  - Giữ `qtyToAdd` khi xuất cấu hình sang giỏ hàng (thay vì hardcode `1`), giữ trọn bộ `R1–R10`, `sumAddonsWatts`, `assertCoreCategory` của Huy (`compatibility-engine.ts`, `compatibility.routes.ts`) và khôi phục `addon-power.ts`, `core-quantity.ts`.
  - Khôi phục bước kiểm tra chống IDOR (`BUILD_OWNER_MISMATCH`) trong `history.service.ts` và `suite4-auth-mutation.test.ts`.
  - Gộp đầy đủ 10 test trong `suite5-commerce-sepay.test.ts` (API 6 trạng thái/SePay + test concurrent cart adds) và đồng bộ assertion R4 trong `suite6-upgrade.test.ts`, xóa `installedQuantity` cũ ở `WorkbenchPage.tsx`.
  - **Kiểm thử sau merge:** Backend `typecheck` 0 lỗi, **83/83 tests PASS**; Frontend `typecheck` 0 lỗi, **26/26 tests PASS**, `vite build` **PASS**; Live smoke test toàn bộ API (`3001`) + Frontend (`5173`) hoạt động ổn định.

---

## 2. Bảng tổng hợp File Thêm / Sửa / Xóa

| Thao tác | File | Mô tả thay đổi |
| :---: | :--- | :--- |
| **Sửa** | `backend/src/modules/auth/application/auth.service.ts` | `GET/PATCH /api/auth/me`, đổi mật khẩu, ẩn `passwordHash` |
| **Sửa** | `backend/src/modules/auth/presentation/auth.routes.ts` | Route `PATCH /api/auth/me` với Zod strict DTO |
| **Thêm** | `backend/src/modules/aiAssistant/domain/requirement-state.ts` | Multi-Slot NLP, Adaptive Interview 3 câu, `sanitizeCustomerCopy` |
| **Thêm** | `backend/src/modules/aiAssistant/application/conversation.service.ts` | Lưu trữ `ConversationContext` + `requirementStateJson` |
| **Sửa** | `backend/src/modules/aiAssistant/*` | Cập nhật 15 danh mục 3 tầng, `useIgpu`, Hybrid Chat routes |
| **Thêm** | `backend/src/modules/commerce/domain/order-lifecycle.ts` | Luật chuyển tiếp 6 trạng thái, bắt buộc vận đơn, chặn hủy sau `SHIPPING` |
| **Sửa** | `backend/src/modules/commerce/application/commerce.service.ts` | Gộp giỏ Guest→User, `selectedCartItemIds`, 6 trạng thái, chặn webhook đơn hủy |
| **Sửa** | `backend/src/modules/commerce/presentation/commerce.routes.ts` | Truyền `sessionToken` khi login, `PATCH /api/admin/orders/:id/status`, `confirm-delivery` |
| **Sửa** | `backend/src/modules/optimization/domain/optimization-solver.ts` | Trả `422 NO_CATALOG_SOLUTION` khi `pinnedSlots` không khớp `useIgpu` |
| **Sửa** | `backend/src/modules/requirement/presentation/recommendations.routes.ts` | Cache kết quả Solver 15s theo `catalogFingerprint` |
| **Sửa** | `frontend/src/features/admin/AdminPage.tsx` | Tổng quan (`Xem chi tiết →` sắp hết hàng + Biểu đồ doanh thu lọc ngày thật); Đơn hàng (Combobox 4 ĐVVC + nút `Hủy & Hoàn kho` ngoài bảng + Dialog bắt buộc lý do) |
| **Sửa** | `frontend/src/features/commerce/CartCheckoutPage.tsx` | Selective checkout, VietQR polling 5s, 6 trạng thái + Timeline + nút trong Dialog chi tiết |
| **Sửa** | `frontend/src/features/configurator/ConfiguratorPage.tsx` | Nối Hybrid Chat, `AlertDialog` gỡ chip ràng buộc & reset hội thoại |
| **Sửa** | `frontend/src/components/ProfileModal.tsx` | Nối thật `GET/PATCH /api/auth/me` đồng bộ Checkout |
| **Sửa** | `frontend/src/features/workbench/WorkbenchPage.tsx` | Gợi ý tối ưu 3 nhánh + Fallback `422` + gộp Compatibility từ `origin/Huy` |
| **Sửa** | `backend/tests/suite2`, `suite3`, `suite4`, `suite5` | Bổ sung test `pinnedSlots 422`, Hybrid Chat, Profile API, gộp giỏ, selective checkout, 6 trạng thái |
| **Thêm** | `frontend/src/testing/member1-flows.test.tsx` | 6 test phủ Profile, Cart/Orders 6 trạng thái, Configurator, Admin Orders (combobox + cancel ngoài bảng), Admin Overview (low-stock + date range) |
| **Thêm** | `frontend/src/testing/workbench-autosuggest.test.tsx` | 4 test phủ TH1, TH2, TH3 + Fallback `422` + lỗi `500` |
| **Thêm** | `start-dev.bat` | Script khởi động nhanh Postgres + Backend + Frontend trên Windows |
| **Thêm** | `docs/member1/member1_tracking.md` & `member1_demo_and_test.md` | Tài liệu theo dõi thay đổi & hướng dẫn test/demo chi tiết |

---

## 3. Kết quả kiểm thử sau khi gộp `origin/Huy` (Verified — 0 lỗi)
- **Backend:** `npm.cmd run typecheck` (`0` lỗi) · `npm.cmd test` (**7/7 files, 82/82 tests PASS**).
- **Frontend:** `npm.cmd run typecheck` (`0` lỗi) · `npm.cmd test` (**3/3 files, 23/23 tests PASS**) · `npm.cmd run build` (**PASS**).
- **Server chạy thật (`localhost:3001` & `localhost:5173`):** `GET /health` (`ok`), `54` linh kiện ảnh `.webp`, `5` workloads, Login & Solver `VERIFIED` đều hoạt động bình thường.
