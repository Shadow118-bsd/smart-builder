# BẢNG THEO DÕI TIẾN ĐỘ & THAY ĐỔI — MEMBER 1 (NHÁNH `Khoi`)

> **Phạm vi chính (Member 1):** `auth`, `requirement`, `aiAssistant`, `commerce` (Backend + Frontend + Tests).  
> **Mở rộng & Đồng bộ nhóm:** Đã đồng bộ mới nhất từ `origin/Develop` (`4a5934f`), nâng cấp hoàn chỉnh luồng **Thương mại điện tử Clean Architecture 4 tầng**, bảo mật **Admin RBAC & URL Guard**, gia cố thanh toán **VietQR/SePay & COD**, hộp thoại **lý do hủy đơn kiểu Shopee/TikTok**, **tách bạch hoàn toàn Đơn hàng cá nhân vs Quản lý đơn hàng Admin**, giữ nguyên 100% phần `aiAssistant` của thành viên phụ trách AI.  
> **Nhánh Git:** `Khoi` (tracking `origin/Khoi`)  
> **Cập nhật lần cuối:** `2027-01-03`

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

### 1.7. Hoàn thiện Thương mại điện tử Clean Architecture 4 tầng, Bảo mật RBAC, Thanh toán & Tách bạch Đơn hàng (`2027-01-03`, trên nền `origin/Develop` `4a5934f`)
> **Lưu ý cho thành viên khác & AI đọc code:** Toàn bộ thư mục `backend/src/modules/aiAssistant/` giữ nguyên bản của `origin/Develop` (`4a5934f`), không sửa đổi để tránh xung đột với thành viên phụ trách AI tư vấn.

- **Kiến trúc Backend Clean Architecture 4 tầng (`domain` / `application` / `infrastructure` / `presentation` + `contracts` + Composition Root tại `app.ts`):**
  - **5 module nghiệp vụ mới:**
    - `modules/promotions`: Mã giảm giá / Voucher (`GET /api/vouchers/public`, `POST /api/vouchers/validate`, CRUD Admin `/api/vouchers/admin`), giữ & hoàn lượt dùng Voucher atomic trong `$transaction` khi đặt/hủy đơn.
    - `modules/reviews`: Đánh giá sản phẩm chỉ cho **khách đã mua và nhận hàng thành công** (`OrderVerificationPort`), tổng hợp điểm sao theo sản phẩm, Admin ẩn/hiện đánh giá vi phạm.
    - `modules/wishlist`: Danh sách sản phẩm yêu thích (`GET/POST/DELETE /api/wishlist`).
    - `modules/notifications`: Thông báo in-app tự động khi đặt đơn, cập nhật trạng thái giao hàng, hoàn tiền, duyệt RMA (`GET /api/notifications`, đánh dấu đã đọc).
    - `modules/audit`: Tra cứu nhật ký hệ thống (`GET /api/admin/audit-logs`, chỉ `ADMIN`).
  - **Nâng cấp `modules/auth` & Bảo mật:**
    - Quên mật khẩu (`POST /api/auth/forgot-password`, `POST /api/auth/reset-password`) với token băm SHA-256 hết hạn 15 phút (`PasswordResetPolicy`).
    - Sổ địa chỉ nhận hàng nhiều địa chỉ (`GET/POST/PATCH/DELETE /api/auth/addresses`, đánh dấu mặc định).
    - Quản trị tài khoản người dùng (`GET /api/auth/admin/users`, `PATCH /api/auth/admin/users/:id/lock`) + middleware toàn cục `createAccountLockGuard` chặn ngay tài khoản bị khóa (`403 ACCOUNT_LOCKED`) và chặn tự khóa chính mình/Admin khác.
    - `shared/http/rate-limit.middleware.ts`: Sliding-window rate limiter chống spam cho đăng nhập, quên mật khẩu, tạo đơn hàng.
  - **Nâng cấp `modules/commerce` (Thanh toán, Phí ship, Hoàn tiền, RMA & Tách bạch quyền sở hữu đơn):**
    - Gia cố thanh toán **VietQR / SePay & COD**: chuẩn hóa SĐT VN & địa chỉ, tính phí vận chuyển theo khu vực & ngưỡng miễn phí (`shipping-policy.ts`, `POST /api/orders/shipping-quote`), bắt buộc đồng ý điều khoản (`acceptedTerms`), hoàn kho + hoàn voucher atomic khi hủy/hết hạn VietQR 10 phút (`vietqr-expiry.worker.ts`), trạng thái hoàn tiền (`REFUND_PENDING` → `REFUNDED`, `PATCH /api/admin/orders/:id/refund`), đối soát giao dịch (`GET /api/admin/orders/transactions`).
    - Quy trình Bảo hành / Đổi trả **RMA** (`POST/GET /api/orders/:id/rma`, `GET/PATCH /api/admin/orders/rma`, `refund-rma.policy.ts`).
    - Bắt buộc nhập lý do khi khách hủy đơn (`CancelOrderSchema`, tối thiểu 3 ký tự).
    - **Tách bạch hoàn toàn Đơn hàng cá nhân vs Quản lý đơn hàng Admin (Fix lỗi Admin thấy & bấm "Mua lại" đơn khách khác):**
      - `GET /api/orders` (`listOrders`) **luôn lọc `where: { userId: actor.id }`** cho mọi vai trò kể cả `ADMIN` — chỉ trả về đơn cá nhân của người đang đăng nhập.
      - Thêm `GET /api/admin/orders` & `GET /api/admin/orders/:id` (`requireAuth + requireRole('ADMIN')`) dành riêng cho Trang Quản trị.
      - Chuẩn hóa 1 hàm kiểm tra chủ sở hữu duy nhất `getOwnedOrder(actor, orderId)` (**không miễn trừ `ADMIN`**) cho mọi thao tác người mua (`reorderToCart`, `createRmaRequest`, `confirmDelivery`, `cancelOrder`, `simulate-paid`) → trả `403 FORBIDDEN` nếu Admin cố thao tác trên đơn khách khác.
  - **Cơ sở dữ liệu (`prisma/schema.prisma`, `prisma/seed.ts`):** Thêm các bảng `UserAddress`, `PasswordResetToken`, `Voucher`, `VoucherUsage`, `ProductReview`, `WishlistItem`, `Notification`, `ReturnRequest`, trường `isLocked` trên `User` và các trường giảm giá/phí ship/hoàn tiền trên `Order`; seed thêm 3 voucher mẫu (`WELCOME5`, `SPC500K`, `LINHKIEN100`) và sổ địa chỉ mẫu.

- **Giao diện Frontend (UI đồng bộ theme hiện tại, không phá cấu trúc cũ):**
  - **Bảo vệ URL & Phân quyền Admin (`App.tsx`, `app-store.ts`, `url-router.ts`):** Đồng bộ URL sạch (`/cart`, `/orders`, `/wishlist`, `/admin/...`), chặn truy cập trực tiếp `/admin` khi chưa đăng nhập, đăng nhập tài khoản `USER`, sửa giả `localStorage` hoặc hết hạn JWT (tự xác thực qua `/api/auth/me` và đẩy về `/`).
  - **Trải nghiệm cửa hàng & tài khoản:** Thêm `SiteFooter`, `PolicyDialog` (Điều khoản, Bảo hành, Đổi trả, Bảo mật), `ErrorBoundary`, `NotificationBell`, `PrintableDocumentDialog` (In phiếu báo giá tại Configurator/Workbench/SavedBuilds và In hóa đơn tại Cart/Admin), `WishlistPage`, luồng Quên mật khẩu (`AuthModal.tsx`), Sổ địa chỉ (`ProfileModal.tsx`), đánh giá sao & tim yêu thích (`StorefrontPage.tsx`, `ProductDetailDialog.tsx`).
  - **Giỏ hàng, Thanh toán & Đơn hàng (`CartCheckoutPage.tsx`):**
    - Chọn nhanh địa chỉ bằng **1 Combobox duy nhất** (bỏ dòng placeholder không hợp lệ, tự động điền địa chỉ mặc định).
    - Áp dụng Voucher, xem phí vận chuyển tự động, checkbox đồng ý điều khoản, mở lại màn VietQR từ *Đơn hàng của tôi* với đồng hồ đếm ngược thời gian thực còn lại.
    - Hộp thoại **chọn lý do hủy đơn kiểu Shopee/TikTok** (danh sách lý do có sẵn + *Lý do khác* bắt buộc ≥ 5 ký tự).
    - Nút *Mua lại*, *Bảo hành / Đổi trả (RMA)*, *In hóa đơn*, huy hiệu trạng thái hoàn tiền; khi đăng nhập `ADMIN` hiển thị rõ phạm vi *"đơn hàng cá nhân"* kèm nút nhảy nhanh **"Mở Quản trị → Đơn hàng"**, đồng bộ invalidate cache `['orders']` ↔ `['admin-orders']`.
  - **Mở rộng Trang Quản trị (`AdminPage.tsx` + 4 màn hình con):** Chuyển nguồn đơn sang `/admin/orders` & `/admin/orders/:id` (tuyệt đối không có nút *Mua lại*), xuất CSV (`csv-export.ts`), bổ sung 4 mục mới: `AdminTransactionsSection` (Đối soát SePay, xác nhận hoàn tiền & duyệt RMA), `AdminVouchersSection` (Quản lý mã giảm giá), `AdminUsersSection` (Quản lý khách hàng & khóa/mở tài khoản), `AdminAuditLogsSection` (Nhật ký hệ thống).
  - **Tiện ích chạy dự án (`start-fresh.bat`):** Reset sạch DB PostgreSQL Docker mới (an toàn không tắt Docker Desktop), đợi `healthy`, chạy `prisma generate`, `prisma db push`, `db:seed`, xác minh bảng `users`, rồi bật Backend + Frontend có báo lỗi rõ từng bước.

---

## 2. Bảng tổng hợp File Thêm / Sửa / Xóa (Đợt `2027-01-03`)

| Thao tác | File / Thư mục | Mô tả thay đổi |
| :---: | :--- | :--- |
| **Sửa** | `backend/prisma/schema.prisma`, `backend/prisma/seed.ts` | Thêm bảng Voucher, Review, Wishlist, Notification, RMA, UserAddress, PasswordResetToken, trường hoàn tiền/khóa tài khoản & dữ liệu seed |
| **Sửa** | `backend/src/app.ts`, `backend/src/main.ts` | Composition Root nối 5 module mới, `createAccountLockGuard`, truyền Voucher & Notification vào VietQR worker |
| **Thêm** | `backend/src/modules/promotions/*`, `reviews/*`, `wishlist/*`, `notifications/*`, `audit/*` | 5 module nghiệp vụ thương mại điện tử theo Clean Architecture 4 tầng |
| **Thêm/Sửa** | `backend/src/modules/auth/*`, `backend/src/shared/http/auth.middleware.ts`, `rate-limit.middleware.ts`, `app-error.ts` | Quên mật khẩu, Sổ địa chỉ, Quản lý & khóa user, AccountLockGuard, Rate Limiter |
| **Thêm/Sửa** | `backend/src/modules/commerce/*` | Phí ship, Voucher, RMA, Hoàn tiền, đối soát SePay, tách `GET /api/orders` (cá nhân) vs `GET /api/admin/orders` (quản trị) & `getOwnedOrder` |
| **Thêm/Sửa** | `frontend/src/app/App.tsx`, `lib/url-router.ts`, `lib/csv-export.ts`, `lib/types.ts`, `stores/app-store.ts`, `styles/tokens.css` | Routing URL, bảo vệ `/admin`, xuất CSV, DTO e-commerce & tokens |
| **Thêm/Sửa** | `frontend/src/components/{AuthModal,ProfileModal,ProductDetailDialog,ErrorBoundary,NotificationBell,PolicyDialog,PrintableDocumentDialog,SiteFooter}.tsx` | Quên mật khẩu, Sổ địa chỉ, Đánh giá/Wishlist, Chuông thông báo, Chính sách, In báo giá/hóa đơn, Footer |
| **Thêm/Sửa** | `frontend/src/features/commerce/CartCheckoutPage.tsx`, `storefront/StorefrontPage.tsx`, `wishlist/WishlistPage.tsx`, `configurator/ConfiguratorPage.tsx`, `workbench/WorkbenchPage.tsx`, `builds/SavedBuildsPage.tsx` | Checkout 1 combobox địa chỉ, Voucher, phí ship, VietQR, hủy đơn kiểu Shopee/TikTok, RMA, Mua lại, In báo giá, Wishlist |
| **Thêm/Sửa** | `frontend/src/features/admin/{AdminPage,AdminVouchersSection,AdminUsersSection,AdminTransactionsSection,AdminAuditLogsSection}.tsx` | Chuyển `/admin/orders`, đối soát/hoàn tiền/RMA, quản lý Voucher, Users, Audit Logs |
| **Thêm/Sửa** | `backend/tests/suite5-commerce-sepay.test.ts`, `suite9-ecommerce-full.test.ts`, `frontend/src/testing/{member1-flows,payment-flows,ecommerce-full}.test.tsx` | Phủ toàn diện thanh toán, e-commerce 4 tầng, hủy đơn bắt buộc lý do, Admin URL guard & tách bạch đơn cá nhân/quản trị |
| **Thêm** | `start-fresh.bat` | Script chạy sạch DB Docker mới + Backend + Frontend trên Windows |

---

## 3. Kết quả kiểm thử mới nhất (`2027-01-03` — 100% PASS)
- **Backend:**
  - `npm.cmd run check:arch`: **PASS** (`84` files scanned, `0` violations).
  - `npm.cmd run typecheck` & `npm.cmd run build`: **PASS** (`0` lỗi).
  - `npm.cmd test` (`vitest run`): **10/10 files — 116/116 tests PASS**.
- **Frontend:**
  - `npm.cmd run typecheck` & `npm.cmd run build`: **PASS** (`0` lỗi).
  - `npm.cmd test` (`vitest run`): **6/6 files — 48/48 tests PASS**.
- **Live HTTP Smoke Test (`localhost:3001` + PostgreSQL thật):**
  - `USER` gọi `GET /api/orders` → chỉ đơn của User (`4`); gọi `GET /api/admin/orders` → **`403 FORBIDDEN`**.
  - `ADMIN` gọi `GET /api/orders` → chỉ đơn cá nhân của Admin (`1`); gọi `GET /api/admin/orders` → toàn bộ đơn hệ thống (`5`).
  - `ADMIN` thử `POST /api/orders/:id/reorder` hoặc `/cancel` trên đơn khách khác → **`403 FORBIDDEN`**.
