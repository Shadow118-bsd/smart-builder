# Design System Master File — SPC Hardware Studio (Editorial Minimalism)

> **Project:** Smart PC Builder V2 (`SPC Hardware Studio`)
> **Approved Direction:** **Hướng A · Editorial Light Minimalism** *(Apple Store · Framework · Polestar)* làm mặc định, kèm chế độ chuyển sang **Monochrome Dark** phẳng (`Linear · Vercel · Nothing`).
> **Typography:** `Plus Jakarta Sans` cho Headings & số liệu `tabular-nums` (`.mono`), `Be Vietnam Pro` cho toàn bộ Body tiếng Việt; `JetBrains Mono` (`.code-mono`) chỉ dùng cho mã đơn hàng / mã SKU kỹ thuật / JSON.
> **Live Reference Preview:** `http://localhost:5173/_preview` (`frontend/src/features/preview/`) — Desktop-first, **không** cần nút toggle mobile `390px`.

---

## 1. Core Minimalism Rules (Zero Card-in-Card)

1. **Phẳng hóa tối đa:** Không lồng nhiều lớp hộp có viền (`card-in-card`). Phân vùng bằng **khoảng trắng rộng** và **đường kẻ mảnh `1px` (`hairline`)**.
2. **95% Đơn sắc + Đúng 1 màu tương phản chính:**
   - **Light Mode (Mặc định):**
     - `--background: #FFFFFF` · `--surface: #F6F6F4` · `--surface-alt: #EFEFEC` · `--img-pedestal: #F4F4F2`
     - `--foreground: #111111` · `--fg-2: #3A3A3C` · `--muted-foreground: #737378` · `--border: #E6E6E2`
     - `--primary (CTA): #111111` · `--primary-foreground: #FFFFFF`
     - Tín hiệu tiết chế: `--ok: #15803D` (`#ECFDF3`) · `--warn: #B45309` (`#FEF3C7`) · `--err: #B91C1C` (`#FEE2E2`)
   - **Dark Mode (Tùy chọn toggle):**
     - `--background: #09090B` · `--surface: #111113` · `--surface-alt: #18181B` · `--img-pedestal: #111113`
     - `--foreground: #FAFAFA` · `--fg-2: #D4D4D8` · `--muted-foreground: #71717A` · `--border: rgba(255, 255, 255, 0.09)`
     - `--primary (CTA): #FAFAFA` · `--primary-foreground: #09090B`
     - Tín hiệu tiết chế: `--ok: #4ADE80` · `--warn: #FBBF24` · `--err: #F87171`
3. **Custom White Checkbox:** Mọi checkbox chưa tích dùng **nền trắng sạch (`#FFFFFF` ở Light Mode)** kèm viền mảnh `#C7C7CC`; khi tích chuyển sang nền `--primary` kèm icon `Check` sắc nét.
4. **Customer-Facing Copywriting:** Không lộ mã nội bộ (`R1–R10`, `Grill-Me`, `NLP`, `2-Phase`, `Solver`, `ACID`, `BUDGET_EXCEEDED`, `PARTIAL_LIVE`) ra giao diện người mua.
5. **Confirm AlertDialog (`BR-010`):** Mọi thao tác xóa/hủy (`Xóa cấu hình đã lưu`, `Hủy đơn hàng`, `Ẩn / Xóa linh kiện Admin`, `Gỡ món giỏ`, `Hủy VietQR`) phải có bước xác nhận `role="alertdialog"`.

---

## 2. Approved Surfaces (7 Màn hình Đồng bộ)

1. **Header chung (`top-nav-commerce`):**
   - Trái: logo chữ sắc nét **`SPC.`** + 6 liên kết phẳng (**Trang chủ · Gian hàng · Tư vấn cấu hình · Tự lắp thủ công · Đã lưu · Quản trị**).
   - Phải: nút **`Giỏ hàng (N)`** + **`Đăng nhập`** (hoặc menu tài khoản khi đã đăng nhập: *Thông tin tài khoản & giao hàng*, *Khu vực Quản trị viên*, *Đăng xuất*).
2. **Trang chủ (`/`):** AI-first phẳng, khoảng trắng rộng, 1 ô nhập nhu cầu bo tròn đơn sắc + 3 gợi ý dạng text mảnh. Không đặt lưới mua sắm ở Trang chủ.
3. **Gian hàng (`/catalog`):**
   - Thanh lọc 2 tầng: (1) 3 Tầng (`Tất cả · Lõi PC · Mở rộng nội bộ · Màn hình & Ngoại vi`) + Tìm kiếm + Hãng + Tầm giá + Sắp xếp + Checkbox **`Còn hàng`** nền trắng; (2) dải lọc nhanh 15 danh mục.
   - Lưới 3 cột **không viền card**, ảnh `.webp` trên bệ `#F4F4F2`, 3 dòng *Tên · 1 dòng spec · Giá* + cặp link `Lắp thử / Thêm giỏ`. Bấm ảnh/tên mở **`ProductDetailDialog`** *(Thông số kỹ thuật chính đặt TRÊN Tùy chọn đóng gói)*.
4. **Tư vấn cấu hình (`38/62` — 1 cấu hình tối ưu nhất):**
   - Phẳng, ngăn cách bằng đúng 1 đường kẻ dọc `1px`.
   - Cột trái: Chat AI lai (tối đa 3 câu hỏi thích ứng + Bỏ qua, kèm link bấm lại bản cũ trong bong bóng chat) + 2–3 chip nhanh + ô nhập.
   - Cột phải: **Thanh chuyển phiên bản (`Cấu hình hiện tại` · `Bản trước đó`)** → Tiêu đề + Giá + cụm nút (`Lưu` · `Sửa ở Tự lắp` · `Thêm vào giỏ`) → **4 cột Benchmark Typographic** (`Game 1080p` · `Game AAA 2K` · `Làm việc / 4K` · `Công suất & Độ ồn`) → 2 dòng giải thích XAI + **Điểm mạnh / Lưu ý & Giới hạn** 2 cột phẳng + **thanh Phân bổ ngân sách đơn sắc siêu mảnh** (hiện sẵn % & hover hiện VND) → bảng linh kiện hairline.
   - **Không** mở modal phân tích hiệu năng 3 tab rườm rà; chỉ giữ đúng những con số khách cần nhìn trong 3 giây.
5. **Tự lắp thủ công (`35/65` — Không lặp tiêu đề & số đếm `7/8`):**
   - **Top bar 1 dòng mảnh, bỏ hẳn chữ `Tự lắp PC thủ công` và vòng tròn `7/8`:** chỉ giữ cụm điều khiển gọn căn phải (`Workload | Ngân sách | Gợi ý tự động`).
   - **Cột trái:** `Chọn <loại>` + `Chọn món phù hợp` + toggle `Chỉ món hợp` + hàng `Tìm kiếm · Mọi hãng · Giá tăng` + nút **`So sánh 2 món (x/2)`** ngay dưới thanh tìm kiếm; mỗi ứng viên có **checkbox nền trắng**, icon **Mắt (`👁`)** mở `ProductDetailDialog`, nút `Lắp / Đã lắp`.
   - **Cột phải:** 3 tab phẳng **`Lõi PC · Mở rộng · Ngoại vi`** (không lặp `(7/8)`) + danh sách khe hairline 1 cột (khe GPU có nút `Dùng iGPU`; khe cảnh báo hiện icon `⚠`). Phía dưới là **1 dòng tóm tắt cảnh báo gọn (`Xem chi tiết (N)`)** mở `ConflictDialog` → **1 dải Benchmark live** kèm **duy nhất 1 nhãn trạng thái `Tạm tính (7/8 món)` / `Đủ 8/8 · Tương thích hoàn toàn`** → `Tổng tạm tính` + `Lưu cấu hình` + `Thêm vào giỏ`.
6. **Cấu hình đã lưu & So sánh:**
   - Danh sách hairline phẳng (không đẩy danh sách xuống khi so sánh). Mỗi dòng có tên bấm được + nút **`Chi tiết` (`👁`)** mở `SavedBuildDetailDialog` (đủ linh kiện 3 tầng, Kiểm tra giá hôm nay, Sửa tên/ghi chú, Mở ở Tự lắp, Thêm vào giỏ), nút **`So sánh`** (mở **`CompareBuildsDialog`**), nút **Xóa** (`AlertDialog`), nút **Đặt mua**.
7. **Giỏ hàng & Đơn hàng:**
   - 2 tab gọn: **`Giỏ hàng (N)`** và **`Đơn hàng (N)`**.
   - **Giỏ hàng:** Cột trái hiển thị danh sách món (bộ PC có nút **`Xem 8 linh kiện` / `Ẩn chi tiết`** bung/thu ngay tại chỗ + nút gỡ); **cột phải** chứa **Thông tin giao hàng** (đồng bộ từ Hồ sơ) + chọn phương thức **`VietQR (giữ kho 10 phút)` / `COD`** + Tóm tắt thanh toán + **`Xác nhận đặt đơn`**.
   - **Đơn hàng:** Theo dõi 6 trạng thái (`PENDING_CONFIRMATION → CONFIRMED → ASSEMBLING → SHIPPING → DELIVERED` / `CANCELLED`) với thanh tiến trình ngang tối giản & nút `Hủy đơn` (`AlertDialog`).
8. **Khu vực Quản trị:**
   - 2 tab **`Kho linh kiện (3 tầng)`** và **`Đơn hàng (6 trạng thái)`** + 3 KPI typographic lớn.
   - Bảng kho có đủ 3 nút **`Sửa` · `Ẩn` · `Xóa`** (`Sửa` mở dialog chỉnh tên/giá/tồn kho; `Ẩn`/`Xóa` qua `AlertDialog`), dialog **`+ Thêm linh kiện mới`**, và dialog **`Nhập hàng loạt (JSON / CSV)`** hỗ trợ **cả tải file / kéo-thả `.json`/`.csv`, dán trực tiếp, và tải file mẫu**.
9. **Auth & Profile Dialogs:**
   - **`AuthModal`:** Khóa cố định chiều cao desktop **`md:h-[540px]`** không thanh cuộn cho cả 3 chế độ (*Đăng nhập*, *Đăng ký*, *Quên mật khẩu*); icon `User` / `Mail` / `Lock` trong ô nhập; checkbox nền trắng `Ghi nhớ đăng nhập`; nút **`Tiếp tục với Google`** (icon `G` 4 màu) **chỉ hiển thị ở tab `Đăng nhập`**; cột phải có 3 quyền lợi gắn icon `Bookmark / MapPin / Truck` + 2 nút điền nhanh *Khách hàng mẫu* / *Quản trị viên kho*.
   - **`ProfileModal`:** Xem & chỉnh Họ tên, SĐT, Địa chỉ giao hàng mặc định (tự đồng bộ sang Giỏ hàng) & đổi mật khẩu.
