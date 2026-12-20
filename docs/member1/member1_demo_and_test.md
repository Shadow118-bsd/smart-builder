# HƯỚNG DẪN TEST CHI TIẾT & KỊCH BẢN DEMO — MEMBER 1

> **Phạm vi:** `auth`, `requirement`, `aiAssistant`, `commerce` (+ nâng cấp nút **Gợi ý tối ưu** tại `WorkbenchPage`).  
> **Mục đích:** Dùng để tự kiểm tra từng chức năng trước buổi bảo vệ và làm kịch bản demo trực tiếp cho thầy xem.

---

## 0. Chuẩn bị trước khi Test / Demo
1. Mở **Docker Desktop**.
2. Chạy file **`start-dev.bat`** ở thư mục gốc `smart-builder/` (tự động dọn cổng cũ, bật PostgreSQL `5433`, chạy Backend `3001` rồi Frontend `5173`).
3. Mở trình duyệt vào **http://localhost:5173** *(nhấn `Ctrl + Shift + R` nếu trước đó đã mở)*.
4. **2 Tài khoản mẫu:**
   - **Khách hàng:** `user@smartpc.example` / `UserDemo123!`
   - **Quản trị viên (Admin):** `admin@smartpc.example` / `AdminDemo123!`

---

## PHẦN A: DANH SÁCH CHỨC NĂNG & TEST TỪNG BƯỚC

### 1. Module `auth` — Tài khoản & Hồ sơ (`FR-009`)
| STT | Chức năng | Thao tác test | Kết quả mong đợi |
| :---: | :--- | :--- | :--- |
| 1.1 | **Đăng nhập / Đăng ký** | Bấm icon **Tài khoản** trên Header → thử đăng nhập sai mật khẩu → sau đó chọn **Khách hàng mẫu** → Đăng nhập. | Sai mật khẩu báo lỗi rõ ràng; đăng nhập đúng hiển thị tên khách trên Header. |
| 1.2 | **Xem & Sửa Hồ sơ** | Bấm icon **Tài khoản** → **Thông tin tài khoản** → sửa **SĐT** (vd `0912345678`) và **Địa chỉ giao hàng mặc định** → bấm **Lưu thay đổi**. | Hiện thông báo thành công; mở lại modal vẫn giữ đúng giá trị mới. |
| 1.3 | **Đồng bộ sang Checkout** | Mở **Giỏ hàng** (khi giỏ có ít nhất 1 món). | Ô *Số điện thoại nhận hàng* và *Địa chỉ giao hàng* tự động điền sẵn SĐT & Địa chỉ vừa sửa. |
| 1.4 | **Đổi mật khẩu** | Trong **Thông tin tài khoản** → mở mục *Đổi mật khẩu* → nhập sai *Mật khẩu hiện tại* → Lưu; sau đó nhập đúng → Lưu. | Nhập sai trả lỗi `403` (*Mật khẩu hiện tại không chính xác*); nhập đúng đổi thành công. |

---

### 2. Module `requirement` & `aiAssistant` — Trợ lý AI Tư vấn (`FR-002`, `FR-004`, `BR-007`)
| STT | Chức năng | Thao tác test | Kết quả mong đợi |
| :---: | :--- | :--- | :--- |
| 2.1 | **Trang chủ AI-first (`/`)** | Nhập `"25tr chơi game 2K kèm màn hình, chạy êm"` vào ô prompt Trang chủ → bấm gửi `→`. | Tự chuyển sang **Tư vấn cấu hình**, hiển thị cấu hình PC + Màn hình ở Canvas bên phải. |
| 2.2 | **Adaptive Interview (3 câu + Bỏ qua)** | Bấm nút **Làm mới hội thoại** (icon xoay tròn) → xác nhận `AlertDialog` → trả lời lần lượt 3 bước (*Mục đích → Ngân sách → Màn hình*), hoặc bấm **Bỏ qua & tạo ngay**. | Hỏi tối đa 3 câu; bấm *Bỏ qua* giải ngay cấu hình mặc định. |
| 2.3 | **Multi-Slot NLP & Sửa ngữ cảnh** | Nhắn vào khung chat: `"Hạ ngân sách xuống 20 triệu"` hoặc `"Chuyển dùng đồ họa tích hợp"`. | Cập nhật chip ràng buộc bên trên và giải lại toàn bộ cấu hình mới bên phải, giữ tab *Bản tạm trước đó* để đối chiếu. |
| 2.4 | **Xử lý Vượt ngân sách (Trade-off)** | Nhắn: `"Hạ ngân sách xuống 8 triệu"`. | Không báo lỗi câm; hiện **3 thẻ Trade-off 1 chạm** (*Dùng iGPU*, *Tách màn hình*, *Nâng ngân sách*). Bấm 1 thẻ để tự áp dụng lại. |
| 2.5 | **Gỡ chip ràng buộc (`AlertDialog`)** | Khi đang có cấu hình kèm màn hình/iGPU, bấm dấu `×` trên chip `Kèm màn hình` hoặc `Dùng iGPU`. | Hiện `AlertDialog` xác nhận; bấm *Xác nhận cập nhật* mới tính lại cấu hình. |
| 2.6 | **Lưu & Xuất giỏ từ Tư vấn** | Bấm **Lưu cấu hình** (nhập tên → Lưu) và bấm **Thêm vào giỏ** ngay dưới giá. | Lưu thành công vào mục *Đã lưu* (yêu cầu đăng nhập); *Thêm vào giỏ* đưa đủ linh kiện 3 tầng sang Giỏ hàng. |

---

### 3. Module `commerce` — Giỏ hàng, Thanh toán & 6 Trạng thái (`FR-005`, `FR-006`, `FR-008`, `BR-008..010`)
| STT | Chức năng | Thao tác test | Kết quả mong đợi |
| :---: | :--- | :--- | :--- |
| 3.1 | **Gộp giỏ Guest → User** | Đăng xuất → vào **Gian hàng** thêm 1 món lẻ vào giỏ → **Đăng nhập** lại tài khoản khách. | Món thêm lúc chưa đăng nhập vẫn tự động gộp vào giỏ tài khoản. |
| 3.2 | **Chọn món đặt hàng (`selectedCartItemIds`)** | Trong Giỏ hàng có từ 2 món/bộ trở lên → bỏ tick 1 món, giữ tick 1 món → đặt đơn. | Tổng tiền chỉ tính món được tick; sau khi đặt, món **không tick** vẫn còn nguyên trong giỏ. |
| 3.3 | **Xóa món có `AlertDialog`** | Giảm số lượng từ `1 → 0` hoặc bấm icon Thùng rác trên món lẻ / Bộ PC. | Bắt buộc hiện `AlertDialog` xác nhận trước khi xóa. |
| 3.4 | **Đặt đơn `VietQR 10:00`** | Chọn **QR · VietQR** → bấm **Tiếp tục thanh toán VietQR (10:00)**. | Chuyển sang màn QR đếm ngược `10:00`, có nút *Sao chép* STK/số tiền/nội dung. |
| 3.5 | **Thanh toán VietQR (Giả lập Dev)** | Trên màn QR, bấm **Xác nhận đã chuyển khoản (Giả lập Dev)**. | Đơn chuyển `PAID` + trạng thái `Đã xác nhận`, chuyển sang tab *Đơn hàng của tôi*. |
| 3.6 | **Hủy giữ chỗ VietQR** | Tạo 1 đơn VietQR khác → bấm **Hủy phiên QR** → xác nhận `AlertDialog`. | Đơn chuyển `Đã hủy` và hoàn lại tồn kho. |
| 3.7 | **Admin điều phối 6 trạng thái** | Đăng nhập **Quản trị viên kho** → tab **Đơn hàng** → lọc theo 6 trạng thái → chuyển đơn: `Xác nhận` → `Lắp ráp` → `Giao hàng` (nhập ĐVVC `GHTK Express`, mã `GHTK123456`, dự kiến `2-3 ngày`). | Chuyển trạng thái tuần tự đúng luật; cột *Vận chuyển* hiện đúng ĐVVC & mã vận đơn; *Chi tiết* có Timeline `OrderStatusHistory`. |
| 3.8 | **Admin Hủy & Hoàn kho** | Ở 1 đơn chưa giao (`Chờ xác nhận` / `Đã xác nhận` / `Đang lắp ráp`), mở *Chi tiết* → nhập lý do → bấm **Hủy & Hoàn kho** → xác nhận `AlertDialog`. | Đơn chuyển `Đã hủy` và tồn kho linh kiện được cộng lại đúng số lượng. |
| 3.9 | **Khách theo dõi & Nhận hàng** | Đăng nhập lại **Khách hàng mẫu** → **Đơn hàng của tôi** → tìm theo mã đơn/mã vận đơn → mở *Theo dõi & Chi tiết* → bấm **Đã nhận được hàng** (`AlertDialog`). | Xem được Stepper 5 bước, mã vận đơn (nút sao chép), Timeline; xác nhận xong đơn chuyển **Đã giao**. |

---

### 4. Nâng cấp nút "Gợi ý tối ưu" tại Tự lắp thủ công (`WorkbenchPage`)
| STT | Tình huống | Thao tác test | Kết quả mong đợi |
| :---: | :--- | :--- | :--- |
| 4.1 | **Chống báo tương thích giả** | Lắp CPU `AMD Ryzen 5 5600` (AM4) + Mainboard `LGA1700` + 6 món khác (8/8). | Hiện đỏ **`1 xung đột`** (kể cả khi Backend lỗi), tuyệt đối không hiện `Tương thích 100%`. |
| 4.2 | **Bàn trống / Đổi tiêu chí** | Bàn `0/8` bấm **Gợi ý tối ưu** → sau đó đổi `25 triệu → 15 triệu` (hoặc `Văn phòng iGPU → Gaming 2K`) rồi bấm **Gợi ý tối ưu** tiếp. | Tự động giải mới & thay thế ngay không cần bấm Làm mới; bấm lặp khi không đổi gì sẽ chặn gọi API. |
| 4.3 | **Tự chọn có xung đột** | Đang có `1 xung đột` → bấm **Gợi ý tối ưu**. | Hiện `AlertDialog`: *"Hiện tại có các linh kiện đang bị xung đột..."* (**Có** = thay mới; **Không** = giữ nguyên). |
| 4.4 | **Tự chọn không xung đột** | Tự chọn 1–2 món hợp lệ → bấm **Gợi ý tối ưu**. | Hiện `AlertDialog`: *"Bạn có muốn giữ lại những linh kiện trước đó đã chọn rồi hay không?"* (**Có** = giữ & tối ưu phần còn lại; **Không** = bỏ hết, tạo mới). |

---

## PHẦN B: KỊCH BẢN DEMO CHI TIẾT CHO THẦY XEM (5–7 PHÚT)

1. **Bước 1 — Trang chủ & Tư vấn AI (`/`, `/configurator`):**
   - Nhập `"25tr chơi game 2K kèm màn hình, chạy êm"` ở Trang chủ → xem AI tự giải cấu hình 3 tầng + Benchmark.
   - Nhắn `"Hạ ngân sách xuống 8 triệu"` → chỉ thầy xem **3 thẻ Trade-off** (không bị lỗi câm).
   - Bấm **Thêm vào giỏ** ngay dưới giá.
2. **Bước 2 — Đăng nhập & Hồ sơ (`Auth` + `Profile`):**
   - Bấm icon **Tài khoản** → chọn **Khách hàng mẫu** → vào **Thông tin tài khoản** sửa SĐT/Địa chỉ → qua **Giỏ hàng** chỉ thầy thấy thông tin tự động điền sẵn.
3. **Bước 3 — Giỏ hàng & Thanh toán VietQR:**
   - Tick chọn sản phẩm → chọn **QR · VietQR** → bấm **Tiếp tục thanh toán VietQR (10:00)** → chỉ thầy màn giữ chỗ 10 phút + mã QR.
   - Bấm **Xác nhận đã chuyển khoản (Giả lập Dev)** → đơn chuyển sang `Đã xác nhận`.
4. **Bước 4 — Admin điều phối 6 trạng thái:**
   - Đổi sang tài khoản **Quản trị viên kho** → **Quản trị → Đơn hàng** → chuyển đơn qua `Lắp ráp` → `Giao hàng` (nhập ĐVVC + mã vận đơn `GHTK123456`).
5. **Bước 5 — Khách hàng theo dõi & hoàn tất:**
   - Quay lại **Khách hàng mẫu** → **Đơn hàng của tôi** → mở **Theo dõi & Chi tiết** xem Stepper 5 bước & Timeline → bấm **Đã nhận được hàng** → đơn hoàn tất ở trạng thái **Đã giao**.
