# AGENTS BOOTSTRAP — Smart PC Builder

> **Complexity Level:** Level 2  
> **Active Risk Gateways:** AI / LLM Capability (Intent Router + Agent Orchestrator 4 bước, 7 Tools Allowlist, Output Rails & confirmationToken WRITE Gate), Financial & PII (Giỏ hàng, Giữ tồn kho ACID Atomic Update, Tạo đơn COD & SePay VietQR Idempotency, ABAC Ownership), Auth & Data Integrity (JWT RBAC, READ/PROPOSE/WRITE Permission Tier, Optimistic Locking)  
> **Source of Truth:** Sinh tự động từ `docs/project-blueprint.json` (chạy `--sync` để cập nhật).

## 1. Mandatory Rule Loading Order (Anti-Context-Rot)
1. 🔒 **Core Constitution (LUÔN ĐỌC):** [docs/rules/00-CORE_PRINCIPLES.md](./docs/rules/00-CORE_PRINCIPLES.md)
2. 🗺️ **Visual Architecture Map:** [docs/ARCHITECTURE_MAP.md](./docs/ARCHITECTURE_MAP.md) *(mở `docs/architecture-blueprint.html` để xem trực quan)*
3. 📋 **Business Requirements:** [docs/BUSINESS_MODULES.md](./docs/BUSINESS_MODULES.md)
4. 📐 **Project Architecture:** [docs/PROJECT_ARCHITECTURE.md](./docs/PROJECT_ARCHITECTURE.md)

### Active Domain Packs (Chỉ nạp đúng các pack dưới đây):
* [docs/rules/domains/backend-architecture.md](./docs/rules/domains/backend-architecture.md)
* [docs/rules/domains/security-and-auth.md](./docs/rules/domains/security-and-auth.md)
* [docs/rules/domains/ai-and-resilience.md](./docs/rules/domains/ai-and-resilience.md)
* [docs/rules/domains/frontend-architecture.md](./docs/rules/domains/frontend-architecture.md)
* [docs/rules/domains/testing-and-quality.md](./docs/rules/domains/testing-and-quality.md)
* [docs/rules/domains/devops-deployment.md](./docs/rules/domains/devops-deployment.md)

### Active Tech Profiles:
* [docs/rules/profiles/backend-node-ts.md](./docs/rules/profiles/backend-node-ts.md)
* [docs/rules/profiles/frontend-react-ts.md](./docs/rules/profiles/frontend-react-ts.md)
* [docs/rules/profiles/devops-docker-k8s.md](./docs/rules/profiles/devops-docker-k8s.md)

## 2. Active Skills & Excluded Skills (Router Lớp 1 — Tự Khóa Theo Dự Án)
* **Active Skills:** `business-analyst`, `code-reviewer`, `verification-before-completion`, `caveman-commit`, `debugger`, `backend-architect`, `tdd`, `database-architect`, `ai-engineer`, `ui-ux-pro-max`, `frontend-design`, `senior-frontend`, `ux-research-review`, `api-security-audit`
* **Excluded / Do NOT auto-trigger:** ponytail (Level 2–4 áp chuẩn tầng kiến trúc, chỉ bật cho script/hotfix khi yêu cầu)
* **Excluded / Do NOT auto-trigger:** supabase-schema-architect (không dùng Supabase)
* **Excluded / Do NOT auto-trigger:** unslop (Greenfield UI — không tự tẩy thiết kế vừa duyệt ở preview.html)
* **Orchestrator chuẩn (5 cổng):** `D:\agents\.agents\context\skill-playbook.md` · **Intent Router Lớp 2:** `D:\agents\.agents\RULES.md`

## 3. Mandatory 5-Step Workflow (KHÔNG nhảy thẳng vào viết code!)
1. **Clarify & Trace:** Xác định mã `FR-xxx` / `BR-xxx` trong `docs/BUSINESS_MODULES.md`; hỏi lại nếu yêu cầu mơ hồ.
2. **Contract & Plan First:** Xác nhận thay đổi API/Module/Data Contract (và duyệt `preview.html` nếu là UI mới) trước khi sửa mã nguồn.
3. **Disciplined Implementation:** Ưu tiên tái sử dụng *Codebase → Stdlib/Platform → Dep sẵn có*; code đúng ranh giới module và gắn `// Implements: BR-xxx`.
4. **Verify & Test:** Viết Unit/Integration Test (gồm negative/boundary/IDOR cases) và chạy bắt buộc: `typecheck`, `lint`, `arch:check`, `test` (và browser audit nếu có UI).
5. **DoD & Docs-as-Code:** Cập nhật `docs/ARCHITECTURE_MAP.md` / Contract / ADR trong cùng PR nếu đổi cấu trúc.

## 4. Top 6 Veto Rules (CẤM TUYỆT ĐỐI)
1. ❌ **Cấm chọc lén nội bộ module khác** — chỉ giao tiếp qua `contracts/`.
2. ❌ **Cấm SQL `JOIN` / ghi chéo bảng DB** thuộc quyền sở hữu của module khác.
3. ❌ **Cấm rò rỉ ORM/Domain Entity ra API** — luôn dùng Strict Allow-list Input DTO và Response DTO tối thiểu.
4. ❌ **Cấm tự `new` Infrastructure trong Core** hoặc giữ DB Transaction mở khi gọi External HTTP API / gửi email.
5. ❌ **Cấm hardcode secret/API key**, cấm tắt linter/test để pass build, cấm nuốt lỗi hoặc lộ stack trace trên Production.
6. ❌ **Cấm sửa kiến trúc trái quy tắc `MUST` của Level 2 mà không có ADR** được phê duyệt.

## 5. Evidence-Based Review & Audit Output Format
* `[Severity: Critical/High/Medium] | [Rule: REQ-xxx / CWE-xxx] | [Evidence: file:line] → [Concrete Remediation]`

## 6. UI Surfaces & Styling Baseline
* **Styling & UI Kit:** Cổng 3–4 duyệt `design-system/*/MASTER.md` & `preview.html` trước (chưa cài package); sang Cổng 5 (`senior-frontend`) mới cài `Tailwind CSS + shadcn/ui` (nếu chưa có) và kéo source thật.
* **Surface `storefront` (`top-nav-commerce`):** Storefront, Workbench (2-Col Fixed Builder), Saved (+ Compare Sheet 2–3 Builds), Cart (+ 10m VietQR)
* **Surface `assistant` (`split-workspace-copilot`):** Configurator (ChatGPT Left + 1 Active/1 Previous Canvas Right)
* **Surface `admin` (`sidebar-dashboard`):** Admin
