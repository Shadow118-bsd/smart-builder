# Smart PC Builder (Web TMĐT Demo + Tư vấn Cấu hình Thông minh)

Hệ thống Web lựa chọn & bán phần cứng máy tính tích hợp **Gian hàng 42+ linh kiện**, **Tư vấn & Tối ưu Top 3 cấu hình (`R1–R7`)**, **Tự lắp PC thủ công**, **So sánh cấu hình**, **Trợ lý AI tối ưu lượt gọi Gemini (`Intent Router`)**, và **Giỏ hàng / Thanh toán (`COD` & `SePay VietQR`)**.

## 1. Yêu cầu môi trường
* Node.js 20+ (`v24.16.0` đã kiểm chứng)
* PostgreSQL 16/18 (cài cục bộ trên `localhost:5432` hoặc chạy `backend/docker-compose.yml`)

## 2. Chạy Trọn Bộ Bằng Docker (Khuyến nghị)
Chỉ cần cài Docker Desktop / Docker Engine, không cần cài tay PostgreSQL hay Node:
```powershell
cd D:\smart-pc-builder-V2
docker compose up --build -d
```
* Lệnh trên tự động dựng **PostgreSQL 16**, đẩy schema Prisma & nạp sẵn **42 linh kiện + 2 tài khoản mẫu** (`db-init`), khởi chạy **Backend API** (`http://localhost:3001`) và **Frontend Nginx** (`http://localhost:5173`).
* Kiểm tra trạng thái container: `docker compose ps`
* Xem log: `docker compose logs -f backend frontend`
* Dừng hệ thống: `docker compose down` *(thêm `-v` nếu muốn xóa dữ liệu DB để seed lại từ đầu)*.
* *(Lưu ý khi chuyển từ Local sang Docker)* Nếu bạn đang mở dev server local ở cổng `3001` / `5173`, hãy dừng 2 terminal đó trước khi chạy Docker; PostgreSQL của Docker mở ở cổng phụ `5433` (biến `PG_PORT`) để không xung đột với PostgreSQL cài sẵn trên máy (`5432`).
* *(Tùy chọn)* Để dùng Gemini AI hoặc SePay VietQR thật trong Docker, đặt biến môi trường `GEMINI_API_KEY`, `SEPAY_API_KEY`, `SEPAY_ACCOUNT_NUMBER` ở shell hoặc file `.env` cạnh `docker-compose.yml`.

## 3. Khởi chạy Demo Local (Không dùng Docker cho App)

### Bước 1: Cấu hình biến môi trường Backend
Sao chép [backend/.env.example](./backend/.env.example) thành `backend/.env` và điền:
* `DATABASE_URL`: Chuỗi kết nối PostgreSQL cục bộ (tạo database `smart_pc_builder`).
* `GEMINI_API_KEY` *(tùy chọn)*: Nếu để trống, Intent Router & chế độ safe fallback vẫn chạy bình thường.
* `SEPAY_API_KEY`, `SEPAY_BANK_CODE`, `SEPAY_ACCOUNT_NUMBER` *(tùy chọn)*: Dùng cho mã QR và đối soát chuyển khoản VietQR thật qua gói Free SePay (`0đ`).

### Bước 2: Khởi tạo DB & Nạp 42 linh kiện mẫu
```powershell
cd D:\smart-pc-builder-V2\backend
npm install
npx prisma db push
npm run db:seed
```
*Tài khoản mẫu sau khi seed:*
* Khách hàng: `user@smartpc.example` / `UserDemo123!`
* Quản trị viên: `admin@smartpc.example` / `AdminDemo123!`

### Bước 3: Chạy Backend & Frontend
```powershell
# Terminal 1 (Backend - http://localhost:3001)
cd D:\smart-pc-builder-V2\backend
npm run dev

# Terminal 2 (Frontend - http://localhost:5173)
cd D:\smart-pc-builder-V2\frontend
npm run dev
```

## 4. Kiểm thử tự động
```powershell
# Backend (5 Test Suites - 24 tests)
cd D:\smart-pc-builder-V2\backend
npm run typecheck
npm test

# Frontend (Typecheck, Vite Build & UI Tests)
cd D:\smart-pc-builder-V2\frontend
npm run build
npm test
```
