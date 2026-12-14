# DOMAIN PACK: FRONTEND ARCHITECTURE & UI ENGINEERING

> **Status:** Active Domain Pack (V3.0.0 — Tech-Agnostic Web/UI Rules)  
> **Scope:** Áp dụng cho mọi ứng dụng có Giao diện Người dùng Web/SPA/SSR (React, Next.js, Vue, Angular, Svelte...).  
> **Base Constitution:** [00-CORE_PRINCIPLES.md](../00-CORE_PRINCIPLES.md) + [security-and-auth.md](./security-and-auth.md)

---

## F1. Feature-First & Unidirectional Codebase Architecture

### F1.1. Chiều Phụ Thuộc Một Chiều (`shared → features → app`)
Tổ chức mã nguồn Frontend theo mô hình **Feature-First / Feature-Sliced** với dòng chảy phụ thuộc **1 chiều tuyệt đối**:

```text
[shared/ (UI Primitives, Hooks, Utils, Lib, Types)]
                        │ (được import bởi)
                        ▼
[features/<feature>/ (API, Components, Hooks, Local Stores, Types)]   ❌ CẤM Feature A import Feature B!
                        │ (được ghép bởi)
                        ▼
[app/ (Routes/Pages, Global Providers, Router, Composition Root)]
```

* **Cấm Cross-Feature Imports:** `features/A` tuyệt đối không được import trực tiếp từ `features/B`. Mọi sự kết hợp giữa nhiều feature phải được ghép (compose) ở tầng `app/routes/` (hoặc qua public interface tối thiểu nếu kiến trúc cho phép).
* **Multi-Surface Shell Isolation:** Với ứng dụng đa bề mặt (*Customer Storefront / Interactive Workspace + Copilot / Admin Backoffice*), tách Layout Shell riêng theo từng bề mặt tại tầng `app/` thay vì nhốt chung mọi nhóm màn hình vào một Sidebar điều hướng cố định.
* **Tách UI Primitives khỏi Feature Components & Real-Source Pull (`REQ-FE-09`):** Các component trong `shared/ui` (Button, Dialog, Input, Table) phải thuần hiển thị (presentational), **0% business logic**, **0% gọi API**, và ưu tiên dùng bộ **Accessible Headless Component Library** chuẩn kết hợp **Design System đã duyệt** thay vì tự viết tay các control cơ bản hay tự bịa bố cục; với thiết kế mới hoặc redesign đa màn hình, bắt buộc tạo/cập nhật **Visual Preview tương tác** để người dùng duyệt trước khi sửa mã nguồn sản xuất. Ưu tiên **Composition** (slots/children) thay vì *Prop Drilling* xuyên 4–5 tầng.
* **Cảnh báo Bundler Tree-Shaking:** Tránh tạo các file barrel (`index.ts`) khổng lồ re-export hàng trăm component/icon trong Frontend vì sẽ phá vỡ tree-shaking của bundler và làm chậm quá trình build/test.

---

## F2. Four-Tier Frontend State Taxonomy & Guarded UI Flows

Phân bổ trạng thái đúng vào **4 tầng** để triệt tiêu bệnh "Global God Store":

| Tầng State | Bản chất & Ví dụ | Nguyên tắc Quản lý Bắt buộc |
| :--- | :--- | :--- |
| **1. Server Cache State** | Dữ liệu đồng bộ từ Backend API (danh sách đơn hàng, hồ sơ user). | **Bắt buộc quản lý bằng tầng Server-Cache chuyên biệt** (caching, stale-while-revalidate, deduplication, invalidation); **cấm** copy thủ công dữ liệu API vào Global Client Store. |
| **2. URL / Router State** | Bộ lọc (filter), từ khóa tìm kiếm, số trang, tab đang mở, ID bản ghi. | Lưu trực tiếp trên **URL Query/Path Params** để người dùng reload/share link không mất ngữ cảnh. |
| **3. Local Component State** | Trạng thái mở/đóng dropdown, giá trị đang gõ trong input cục bộ. | Giữ gần nơi sử dụng nhất; chỉ lift state lên khi có 2 nhánh anh em thực sự cần chia sẻ. |
| **4. Global Client UI State** | Theme (dark/light), sidebar collapse, toast queue, giỏ hàng nháp offline. | Giữ cực kỳ tinh gọn; áp dụng **Unidirectional Data Flow** & **Immutable Updates**; **Derived State** phải tính từ nguồn gốc thay vì lưu trùng. |

* **Guarded Finite State Machines cho UI Flows phức tạp:** Với các luồng đa bước có nhiều trạng thái tương tác (Checkout wizard, Auth/MFA flow, Upload/Retry), dùng **State Machine tường minh** để làm cho các trạng thái phi lý (vd: `isLoading: true` đồng thời `isError: true`) **không thể biểu diễn được**.

---

## F3. API Client Boundary, Caching & Race Condition Safety

* **Cô lập API Client & Contract Codegen:** Cấm gọi `fetch`/HTTP client thô rải rác trong UI Component. Mọi lời gọi API phải đi qua tầng API Client tập trung (khuyến nghị **tự động sinh Type-Safe Client & DTO từ API Contract** để phát hiện lệch trường ngay lúc compile).
* **Chống Race Condition khi đổi Filter/Tab nhanh:** Mọi truy vấn dữ liệu bất đồng bộ có thể bị kích hoạt liên tiếp (tìm kiếm gõ chữ, đổi tab, phân trang nhanh) bắt buộc truyền **tín hiệu hủy (`AbortSignal` / Cancellation)** để hủy request cũ hoặc bỏ qua phản hồi đến muộn.
* **Optimistic UI & Rollback:** Khi áp dụng Optimistic Update (cập nhật giao diện trước khi Server trả lời), bắt buộc lưu snapshot trạng thái cũ và **tự động Rollback + thông báo lỗi** nếu Server từ chối.
* **Optimistic Concurrency (`ETag`/`If-Match`) & Eventual Consistency UX:** Với tài nguyên có nguy cơ bị sửa đồng thời từ nhiều tab/người dùng, gửi kèm mã phiên bản (`If-Match` / `expectedVersion`) để tránh ghi đè mù; khi Backend dùng CQRS/ghi bất đồng bộ, áp dụng **Read-Your-Own-Writes** (chờ đúng revision) hoặc **Real-Time Sync Push** để tránh *Stale Read Shock*. Nếu ứng dụng Web cần chạy **Offline-First / Local-First** (Embedded DB, Sync Outbox, CRDT), nạp thêm [local-first-mobile.md](./local-first-mobile.md).

---

## F4. Forms, Validation UX & Error Resilience

* **Schema-Driven Validation (UX Only — Zero-Trust):** Validate form bằng schema khai báo (tốt nhất đồng bộ với Input Contract Backend); luôn nhớ Frontend Validation chỉ cải thiện UX, **0% thẩm quyền bảo mật**.
* **Bắt buộc xử lý đủ 7 Trạng thái UI (The 7 UI States):** Mọi vùng hiển thị/tương tác dữ liệu từ mạng bắt buộc xử lý tường minh đủ 7 trạng thái: **Loading** (skeleton/spinner kèm `aria-busy`), **Empty** (trạng thái rỗng có hành động gợi ý), **Error** (thông báo thân thiện + nút Retry), **Data / Success** (xác nhận qua `aria-live`), **Pending Action** (khóa nút chống double-submit), **Long / Odd Content** (wrap/truncate an toàn với 0, 1, 500 items), và **Partial Failure** (lỗi 1 dòng không làm sập cả danh sách).
* **Scoped Error Boundaries:** Bọc **Error Boundary** ở cả cấp độ ứng dụng lẫn từng vùng/widget độc lập để 1 lỗi runtime cục bộ không làm sập trắng toàn bộ trang web.
* **Nguyên tắc UX Writing & Ngôn ngữ Giao diện (`REQ-UX-COPY`):**
  * **Cấm để lộ định danh kỹ thuật lên UI (`Web / Mobile / XML / Figma`):** Tuyệt đối không hiển thị tên biến, hằng số, enum, mã trạng thái backend (`PENDING`, `SYNCED`, `RBAC`, `HTTP 503`), tên worker/DB nội bộ hay thuật ngữ kỹ thuật lên giao diện; mọi trạng thái, nhãn nút, badge và thông báo lỗi phải chuyển sang ngôn ngữ tự nhiên gắn với ngữ cảnh nghiệp vụ của người dùng cuối (tiếng Việt tự nhiên nếu sản phẩm phục vụ người Việt).
  * **Cấm bịa dữ liệu & ghi chú nội bộ dev trên UI:** Không tự bịa review/testimonial, số liệu đo lường không nguồn hay địa chỉ/liên hệ giả có định dạng thật (dùng domain `.example`); chỉ hiển thị banner/ghi chú khi giải thích rõ **cơ chế hoạt động, quyền lợi hoặc bước tiếp theo** cho người dùng cuối.

---

## F5. Frontend Security Hardening

*(Kết hợp [security-and-auth.md](./security-and-auth.md): Cookie `HttpOnly+Secure+SameSite`, cấm `localStorage` cho session/refresh token dài hạn.)*
* **Zero Unsanitized DOM Sinks (Chống XSS):** Tuyệt đối **cấm** đưa dữ liệu động vào các sink HTML thô (`innerHTML`, `insertAdjacentHTML`, `document.write`, raw HTML injection) nếu chưa đi qua **HTML Sanitizer chuẩn**; bắt buộc bật rule linter tự động chặn unsanitized sinks trên CI.
* **CSP & URL Hygiene:** Áp đặt **Content Security Policy (CSP)** chặt chẽ hạn chế script nguồn lạ; kiểm tra mọi URL chuyển hướng (`redirectUrl`) từ query param theo **Allow-list** (chống Open Redirect và `javascript:` URI).
* **UI Hiding ≠ Authorization:** Ẩn nút bấm trên giao diện chỉ để cải thiện UX; mọi hành động vẫn bắt buộc được Backend kiểm tra quyền (BOLA/BFLA).

---

## F6. Performance Budgets & Asset Discipline

* **Code Splitting & Virtualization:** Áp dụng **Route-based Code Splitting / Lazy Loading** để giữ gói tải ban đầu (initial bundle) nhẹ; bắt buộc dùng **List Virtualization (Windowing)** cho danh sách hoặc bảng lớn (`> 100` dòng hiển thị cùng lúc).
* **Chống Re-render Cascade, CLS & Media/Motion Discipline:** Luôn khai báo kích thước (`width`/`height` hoặc `aspect-ratio`) cho ảnh/media/skeleton; ảnh nội dung dưới fold dùng `<img>` + lazy-load (không ẩn sau CSS background, ảnh tự nhiên $\le 2.2\times$ kích thước hiển thị). Giới hạn $\le 4$ live WebGL contexts kèm static fallback cho mobile/`prefers-reduced-motion`, animation lặp $> 5\text{s}$ phải có nút pause, cấm scroll-jacking hoặc scroll-reveal lạm dụng trên mọi section.
* **Automated Performance & Size Budgets (Level 2–4):** Khóa trần **Bundle Size Budget** và ngưỡng **Core Web Vitals (`LCP`, `INP`, `CLS`)** tự động trên CI để chặn PR làm phình bundle hoặc tụt hiệu năng.

---

## F7. Accessibility (a11y — WCAG 2.2 AA) & Frontend Testing

* **Accessibility First (WCAG 2.2 AA):**
  * Dùng **Semantic HTML** đúng nghĩa (`<button>` cho hành động, `<a>` cho điều hướng, `<nav>`, `<main>`, `<label>` gắn đúng input) thay vì gắn sự kiện click lên `<div>`.
  * Bảo đảm **100% thao tác bằng bàn phím** (Tab order hợp lý, Focus visible, **Focus Trap** và phím `Esc` cho Modal/Drawer/Popover); ưu tiên dùng bộ **Accessible Headless Primitives** thay vì tự code Modal/Dropdown thủ công.
* **Frontend Testing Strategy (Testing Trophy — xem thêm [testing-and-quality.md](./testing-and-quality.md)):**
  * Ưu tiên **Component/Integration Tests** kiểm tra theo *hành vi người dùng nhìn thấy* (role, label, text) thay vì test chi tiết cài đặt nội bộ (state name, internal hook).
  * Mock ở **tầng Network** (chặn HTTP request thật) thay vì mock hàm fetch/hook nội bộ; kết hợp **E2E Test** cho các luồng sống còn (*Login, Checkout, Payment*), **Automated A11y Audit** và **Visual Regression Test** cho Design System.

---

## F8. Khung Quy Chuẩn RFC 2119 & Checklist Kiểm Toán Frontend

* **`REQ-FE-01` (MUST):** Tuân thủ dòng phụ thuộc 1 chiều `shared → features → app`; cấm cross-feature imports và cấm `shared/ui` chứa business logic hoặc gọi API.
* **`REQ-FE-02` (MUST):** Phân tách rõ 4 tầng State (Server Cache, URL State, Local State, Global Client State); không sao chép dữ liệu API vào Global Client Store; dùng State Machine cho luồng UI đa bước phức tạp.
* **`REQ-FE-03` (MUST):** Mọi lời gọi API đi qua API Client tập trung (khuyến nghị codegen từ Contract), hỗ trợ hủy request cũ (`AbortSignal`) và tự động Rollback khi Optimistic Update thất bại.
* **`REQ-FE-04` (MUST):** Mọi vùng dữ liệu/tương tác mạng phải xử lý đủ 7 trạng thái (*Loading / Empty / Error / Data-Success / Pending Action / Long-Odd Content / Partial Failure*) và được bọc bởi Scoped Error Boundaries.
* **`REQ-FE-05` (MUST):** Cấm unsanitized HTML sinks (bắt buộc HTML Sanitizer + CI linter), cấm lưu token phiên dài hạn ở `localStorage`, chống Open Redirect/`javascript:` URI và áp CSP.
* **`REQ-FE-06` (SHOULD — Level 2–4):** Áp dụng Route-based Code Splitting, Virtualization cho danh sách `> 100` dòng và chốt Bundle Size / Core Web Vitals Budget trên CI.
* **`REQ-FE-07` (MUST):** Đạt chuẩn WCAG 2.2 AA (Semantic HTML, Keyboard/Focus Trap, Headless Accessible Primitives, Target Size ≥ 44×44px trên touch) và tự động hóa kiểm tra a11y trên CI.
* **`REQ-FE-08` (MUST):** Kiểm thử Frontend theo hành vi người dùng (Testing Trophy) kết hợp Network-level Mocking và E2E cho các luồng nghiệp vụ trọng yếu.
* **`REQ-UX-COPY` (MUST):** Cấm để lộ biến, enum/trạng thái nội bộ, mã HTTP, tên worker/DB hoặc ghi chú dành cho dev lên UI (`Web`/`Mobile`/`XML`/`Figma`); mọi nhãn, thông báo và banner phải dùng ngôn ngữ nghiệp vụ tự nhiên cho người dùng cuối.
* **`REQ-FE-09` (MUST):** Khi thiết kế mới hoặc redesign UI, bắt buộc lập **Screen & Surface Inventory** từ đặc tả nghiệp vụ (bao phủ đủ *Catalog/Item, Core Flows, Auth, Checkout, Admin*), sử dụng bộ component chuẩn từ **Accessible Headless Library & Design System đã duyệt** (ánh xạ công cụ cụ thể tại Tech Profile) thay vì tự chế control tay, và dựng/cập nhật **Visual Preview tương tác** để người dùng duyệt trước khi áp vào mã nguồn thật (trừ khi user yêu cầu bỏ qua preview).

**Checklist Kiểm Toán Frontend (7 Tiêu chí):**
1. [ ] Có feature nào đang import chéo trực tiếp vào nội bộ feature khác hoặc `shared/ui` gọi API không?
2. [ ] Dữ liệu từ API có được quản lý bằng tầng Server Cache (và filter/page nằm trên URL) thay vì nhét vào Global Store không?
3. [ ] Mọi màn hình dữ liệu có đủ 7 trạng thái (*Loading/Empty/Error/Data-Success/Pending/Long-Odd/Partial*), có `AbortSignal` và Error Boundary không?
4. [ ] Có chỗ nào gán raw HTML mà chưa qua Sanitizer hoặc lưu refresh token trong `localStorage` không?
5. [ ] Danh sách lớn đã dùng Virtualization và PR có bị kiểm tra Bundle Size / Core Web Vitals trên CI không?
6. [ ] Modal/Dropdown/Form có thao tác được 100% bằng bàn phím và pass bộ kiểm tra Accessibility tự động không?
7. [ ] Toàn bộ nhãn nút, badge, thông báo lỗi và banner trên UI/Figma có sạch bóng enum/trạng thái nội bộ (`PENDING`, `HTTP 503`...) và ghi chú dev không (`REQ-UX-COPY`)?
