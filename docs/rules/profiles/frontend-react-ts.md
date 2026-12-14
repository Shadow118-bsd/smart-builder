# TECHNOLOGY PROFILE: REACT + TYPESCRIPT FRONTEND

> **Status:** Active Technology Binding (Default Frontend Reference Stack — 5/5 Complete)  
> **Target Ecosystem:** React 19 · TypeScript 5+ · Vite / Next.js · Tailwind CSS · shadcn/ui (Radix UI) · TanStack Query · Zustand / RTK · XState · Vitest · Testing Library · MSW · Playwright  
> **Base Constitution:** [00-CORE_PRINCIPLES.md](../00-CORE_PRINCIPLES.md) + [frontend-architecture.md](../domains/frontend-architecture.md) + [security-and-auth.md](../domains/security-and-auth.md)  
> **Version:** 3.0.0

---

## 1. Stack Overview & Layer Mapping

| Architectural Concern (`FRONTEND DOMAIN`) | Technology Choice | Package / Tool |
| :--- | :--- | :--- |
| **UI Framework & Build** | React 19 + TypeScript (`strict: true`) + Vite / Next.js | `react`, `typescript`, `vite` (hoặc `next`) |
| **Server Cache State (`REQ-FE-02`)** | TanStack Query (hoặc SWR / Apollo cho GraphQL) | `@tanstack/react-query` (`swr`, `@apollo/client`) |
| **Client UI State & FSM (`REQ-FE-02`)** | Zustand (gọn) / Redux Toolkit (lớn) + XState (FSM) | `zustand`, `@reduxjs/toolkit`, `xstate` |
| **Type-Safe API Client Codegen (`REQ-FE-03`)** | Orval (sinh hooks TanStack Query + TS types từ OpenAPI) | `orval` |
| **Forms & Schema Validation (`REQ-FE-04`)** | React Hook Form + Zod | `react-hook-form`, `zod`, `@hookform/resolvers` |
| **Styling & UI Components (`REQ-FE-07,09`)** | Tailwind CSS + **`shadcn/ui` Multi-Registry** trên Radix UI Primitives (WCAG 2.2 AA) — Luật **90/10** (0 giới hạn lượt): ~90% từ `shadcn` MCP (`@shadcn`, `@tailark`, `@originui`, `@kokonutui`, `@magicui`, `@aceternity` khai báo trong `components.json`), ~10% micro-widget từ `lucian-uxui` (CSS `.uNNN` tách file + map 4 biến `--ux-*`), `21st` MCP chỉ dự phòng 0–1 lượt Hero | `tailwindcss`, `shadcn`, `@radix-ui/react-*`, `class-variance-authority`, `lucide-react` |
| **XSS Sanitization & Security (`REQ-FE-05`)** | DOMPurify + Mozilla `no-unsanitized` ESLint | `dompurify`, `eslint-plugin-no-unsanitized` |
| **Testing, Network Mock & E2E (`REQ-FE-08`)** | Vitest + Testing Library + MSW + Playwright + Storybook | `vitest`, `@testing-library/react`, `msw`, `@playwright/test`, `storybook`, `reg-suit` |
| **A11y, Perf & Architecture CI (`REQ-FE-01,06,07`)** | `eslint-plugin-boundaries`, `dependency-cruiser`, `axe-core`, `size-limit`, `lighthouse-ci`, `web-vitals` | `eslint-plugin-jsx-a11y`, `axe-core`, `size-limit`, `@lhci/cli`, `web-vitals` |

---

## 2. Golden Path by Complexity Level (Đồng Bộ `00-CORE §0.4`)

| Thành phần | Level 1: Low | Level 2: Moderate | Level 3: High | Level 4: Very High |
| :--- | :--- | :--- | :--- | :--- |
| **Cấu trúc Mã nguồn** | Feature folders gọn (`components/`, `features/`) + Tailwind/`shadcn` | **Bulletproof React** (`shared → features → app`) + `ui/` primitives | + `eslint-plugin-boundaries` / `dependency-cruiser` | **Nx Monorepo** (tags `scope:*`, `type:feature\|ui\|data-access\|util`) |
| **State & Data Fetching** | TanStack Query + `useState` / URL Params | + `zustand` (Client UI) + `orval` OpenAPI codegen | + `xstate` cho luồng phức tạp + Optimistic Rollback | + Normalized Cache (`RTK` / `Apollo`) + Realtime Sync |
| **Security & A11y** | `DOMPurify` + `eslint-plugin-no-unsanitized` + `Radix UI` | + `eslint-plugin-jsx-a11y` + Scoped Error Boundaries | + CSP Headers + Automated `axe-core` trong test | + Security Audit + Strict Trusted Types |
| **Performance** | Route-based `React.lazy` | + `rollup-plugin-visualizer` + List Virtualization | + **`size-limit`** CI Gate + `web-vitals` RUM | + **`lighthouse-ci`** Core Web Vitals Gate bắt buộc |
| **Testing Strategy** | Vitest + Testing Library (luồng chính) | + **`MSW`** Network Mocking + Playwright Happy Path | + Playwright Critical E2E + `axe-core` + Storybook | + **`reg-suit`** Visual Regression + Pact Contract Test |

---

## 3. Concrete Directory Layout (Bulletproof React / Unidirectional)

```text
src/
├── app/                                  # 🚀 COMPOSITION ROOT: routes/, router.tsx, provider.tsx, app.tsx (tách Layout Shell theo Surface: Storefront / Workspace / Admin)
├── features/                             # 📦 FEATURE MODULES (❌ CẤM import chéo giữa các feature!)
│   └── <feature>/                        # vd: orders/, auth/, checkout/
│       ├── api/                          # API functions & TanStack Query hooks (hoặc generated từ orval)
│       ├── components/                   # Components riêng của feature
│       ├── hooks/                        # Custom hooks riêng của feature
│       ├── stores/                       # Local/Feature Zustand store hoặc XState machine
│       └── types/                        # Feature-specific TypeScript types
├── components/                           # 🧩 SHARED UI PRIMITIVES (shadcn/ui + Radix wrappers — 0% business logic, 0% API)
├── hooks/                                # Shared generic hooks (useDebounce, useMediaQuery)
├── lib/                                  # Preconfigured clients (api-client.ts, query-client.ts, sanitizer.ts)
├── stores/                               # Global Client UI State tối giản (theme, sidebar, notifications)
├── testing/                              # MSW handlers (`handlers.ts`), test-utils, factories
└── utils/                                # Pure formatting/date utilities
```

* **Lưu ý Tree-shaking (Vite):** Import trực tiếp từ file cụ thể bên trong feature khi ghép ở `app/routes/`; tránh tạo barrel `index.ts` re-export hàng trăm component làm chậm Vite/Vitest.

---

## 4. Critical Production Patterns & Reference Snippets

### 4.1. Unidirectional & No Cross-Feature ESLint Rule (`REQ-FE-01`)
```javascript
// eslint.config.js — Ép dòng chảy 1 chiều: shared -> features -> app & cấm cross-feature imports
'import/no-restricted-paths': ['error', {
  zones: [
    { target: './src/features', from: './src/app' },
    { target: ['./src/components', './src/hooks', './src/lib', './src/utils'], from: ['./src/features', './src/app'] },
    { target: './src/features/orders', from: './src/features', except: ['./orders'] },
  ],
}],
```

### 4.2. TanStack Query với `AbortSignal` & 4 UI States (`REQ-FE-03..04`)
```tsx
// ✅ Truyền signal từ TanStack Query xuống HTTP Client để tự hủy request cũ khi đổi filter nhanh
export function useOrdersQuery(filter: OrderFilter) {
  return useQuery({
    queryKey: ['orders', filter],
    queryFn: ({ signal }) => apiClient.get<OrderPageDto>('/orders', { params: filter, signal }),
    staleTime: 30_000,
  });
}
```

### 4.3. Safe HTML Sanitization (`DOMPurify` — `REQ-FE-05`)
```tsx
import DOMPurify from 'dompurify';

// ✅ Luôn đi qua DOMPurify khi buộc phải render rich HTML; kết hợp eslint-plugin-no-unsanitized trên CI
export function SafeRichText({ html }: { html: string }) {
  return <div dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(html) }} />;
}
```

### 4.4. Fullstack Monorepo Boundary (Nx — Level 3–4)
Khi chạy Fullstack Monorepo (Backend + Frontend chung repo), gắn tag kiểm soát biên bằng `@nx/enforce-module-boundaries`:
* `scope:shared` chỉ import `scope:shared`; `scope:web` chỉ import `scope:web` + `scope:shared` (cấm import mã Backend trừ Contract DTO/OpenAPI generated types); `type:ui` cấm import `type:feature` và `type:data-access`.

---

## 5. Automated Architecture, Perf, A11y & Security Enforcement (CI/CD)

| Quy chuẩn cần ép (`REQ-*`) | Công cụ Chuẩn (React/TS) | Lệnh trên CI |
| :--- | :--- | :--- |
| **Unidirectional & Feature Isolation (`REQ-FE-01`)** | `eslint-plugin-boundaries`, `dependency-cruiser`, `@nx/enforce-module-boundaries` | `npm run lint && npm run arch:check` |
| **XSS & A11y Static Lint (`REQ-FE-05`, `REQ-FE-07`)** | `eslint-plugin-no-unsanitized`, `eslint-plugin-jsx-a11y` | Chặn merge khi có unsanitized DOM sink hoặc lỗi a11y tĩnh |
| **Bundle Size & Core Web Vitals (`REQ-FE-06`)** | `size-limit`, `@lhci/cli` (Lighthouse CI) | `npx size-limit && npx lhci autorun` (`CLS <= 0.1`, font `<= 4` files kèm `font-display: swap`, hero `<= 400 KiB`, tổng ảnh `<= 2.4 MiB`) |
| **Component Test, Network Mock & A11y (`REQ-FE-07..08`)** | `vitest`, `@testing-library/react`, `msw`, `axe-core` | `npm run test` |
| **E2E & Visual Regression (`REQ-FE-08`)** | `@playwright/test`, `storybook`, `reg-suit` | `npx playwright test` (kiểm tra cả `320px–390px`: tap target `>= 44px` cách `>= 8px`; cấm code phát hiện/lách headless test) |

---

## 6. Standard `package.json` Scripts (Frontend Baseline)

```json
{
  "scripts": {
    "dev": "vite",
    "build": "tsc --noEmit && vite build",
    "typecheck": "tsc --noEmit",
    "lint": "eslint src",
    "arch:check": "depcruise src --config .dependency-cruiser.cjs",
    "api:gen": "orval",
    "test": "vitest run",
    "test:e2e": "playwright test",
    "size": "size-limit"
  }
}
```
