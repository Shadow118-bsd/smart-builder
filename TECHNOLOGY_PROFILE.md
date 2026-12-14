# SMART PC BUILDER — TECHNOLOGY PROFILE

> **Status:** Final Frozen Technology Binding Profile  
> **Framework Standard:** Rule Engine Master Stack Profile V2.5 (Agentic Orchestrator & Multi-Objective Spec)  
> **Architecture Pattern:** 4-Layer Clean Headless Architecture with Goal-Oriented Agent Orchestration  
> **Version:** 1.5.0

---

## 1. Stack Overview & 4-Layer Architecture

Hệ thống tuân thủ triết lý: **Nghiệp vụ độc lập trước, AI chỉ là lớp điều phối giao diện**. Tầng AI (Layer 2) là một **Goal-Oriented Agent Orchestrator** có khả năng phân rã yêu cầu thành chuỗi thao tác có kiểm soát mà không cần viết sẵn các nhánh code cứng cho từng câu hỏi:

```text
┌────────────────────────────────────────────────────────────────────────────────────────┐
│ LỚP 1: PRESENTATION & ENTRYPOINTS (Giao diện & Điểm vào)                               │
│ • React 18+ (Vite) Single Page Application: Wizard Form, PC Grid, Radar Chart          │
│ • Chat Assistant Floating Widget (Giao diện thảo luận)                                 │
│ • Express.js REST Controllers (HTTP Requests & Input Sanity)                           │
├────────────────────────────────────────────────────────────────────────────────────────┤
│ LỚP 2: AI ORCHESTRATION LAYER (Agent Orchestrator - Dynamic Planning Loop)             │
│ • State Machine: Lập kế hoạch, chọn công cụ dựa trên ngữ cảnh và thông tin thiếu       │
│ • Tool Registry: Danh mục chuẩn hóa 7 tools (Khai báo allowlist, schema Zod)           │
│ • Loop Guardrail: Giới hạn tối đa 4 bước, loop detection chống lặp vô hạn, timeout 10s │
│ • Response Builder: Đóng gói Actionable JSON cho Frontend                              │
│ ➔ NGUYÊN TẮC: KHÔNG chứa logic nghiệp vụ, KHÔNG tự quyết định tính tương thích         │
├────────────────────────────────────────────────────────────────────────────────────────┤
│ LỚP 3: BUSINESS CAPABILITY LAYER (Tầng Năng lực Nghiệp vụ Cốt lõi)                     │
│ • CatalogService: Truy vấn danh mục 42 model thương mại và thông số có cấu trúc        │
│ • CompatibilityEngine (Pure Class): Đánh giá 7 luật R1–R7 với verificationStatus       │
│ • ScoringEngine (Pure Class): Chuẩn hóa các sub-score về [0, 100]                      │
│ • OptimizationSolver: Tối ưu hóa ràng buộc đa mục tiêu (Constraints & Objectives)      │
│ • BuildHistoryService: Quản lý Snapshot bất biến và liên kết phiên bản cha-con         │
│ ➔ NGUYÊN TẮC: Chạy Headless 100% độc lập, kiểm thử riêng biệt không phụ thuộc AI       │
├────────────────────────────────────────────────────────────────────────────────────────┤
│ LỚP 4: DATA & INFRASTRUCTURE LAYER (Hạ tầng Dữ liệu & Nhà cung cấp)                   │
│ • Prisma ORM & PostgreSQL Database (schema.prisma)                                     │
│ • Google Gemini SDK (@google/genai) / OpenAI SDK Adapter                               │
│ • JWT Security & System Logger Helper                                                  │
└────────────────────────────────────────────────────────────────────────────────────────┘
```

---

## 2. Agentic Orchestrator State Machine & Execution Flow

```text
               [User Request + Conversation Context]
                                 │
                                 ▼
                     ┌───────────────────────┐
                     │   Agent Orchestrator  │◄───────────────────────────┐
                     │ (Lập kế hoạch & Chọn) │                           │
                     └───────────┬───────────┘                           │
                                 │                                       │
                                 ▼                                       │
                     ┌───────────────────────┐                           │
                     │ Plan / Select Tool    │                           │
                     └───────────┬───────────┘                           │
                                 │                                       │
                                 ▼                                       │
                     ┌───────────────────────┐                           │
                     │     Tool Registry     │                           │
                     └───────────┬───────────┘                           │
                                 │                                       │
                                 ▼                                       │
                     ┌───────────────────────┐                           │
                     │     Tool Executor     │                           │
                     └───────────┬───────────┘                           │
                                 │                                       │
                                 ▼                                       │
                     ┌───────────────────────┐                           │
                     │ Business Capabilities │                           │
                     └───────────┬───────────┘                           │
                                 │ (Thẩm định quyền & Ràng buộc)         │
                                 ▼                                       │
                     ┌───────────────────────┐                           │
                     │  Backend Validation   │                           │
                     │   & Authorization     │                           │
                     └───────────┬───────────┘                           │
                                 │                                       │
                                 ▼                                       │
                     ┌───────────────────────┐                           │
                     │ Structured Diagnostic │                           │
                     │        Results        │                           │
                     └───────────┬───────────┘                           │
                                 │                                       │
                                 ▼                                       │
             ┌───────────────────────────────────────┐                   │
             │ Agent cần thêm thông tin/bước xử lý?  │───► [CÓ] ─────────┘
             └───────────────────┬───────────────────┘
                                 │ [KHÔNG]
                                 ▼
                     ┌───────────────────────┐
                     │   Response Builder    │
                     └───────────┬───────────┘
                                 │
                                 ▼
                     ┌───────────────────────┐
                     │ UI Actionable Response│
                     └───────────────────────┘
```

### Danh mục Chuẩn hóa 7 Backend Tools:
1. **`getBuildSnapshot(buildId)` [READ]**: Đọc snapshot bất biến của cấu hình từ PostgreSQL.
2. **`getBuildEvaluation(buildId)` [READ]**: Lấy scoreBreakdown, danh sách warnings và checkedRules.
3. **`revalidateBuild(buildId)` [READ]**: Kiểm tra lại cấu hình với catalog và bộ luật hiện tại.
4. **`checkComponentReplacement(buildId, slot, componentId)` [READ]**: Thử thay 1 linh kiện lẻ vào slot để kiểm tra 7 luật R1–R7 và giá mới.
5. **`findCompatibleReplacements(buildId, slot, maxBudgetDiff)` [PROPOSE]**: Tìm danh sách ứng viên thay thế thỏa mãn tương thích và ngân sách (không sửa snapshot cũ).
6. **`reoptimizeBuild(buildId, constraints, objective)` [PROPOSE]**: Chạy Solver tìm cấu hình mới; trả về bản draft kèm so sánh chênh lệch.
7. **`compareBuilds(buildIdA, buildIdB)` [READ]**: So sánh chênh lệch giá, hiệu năng và linh kiện giữa 2 cấu hình.

---

## 3. Directory Structure Specifications

```text
backend/
├── prisma/
│   ├── schema.prisma              # recommendation_sessions, builds, saved_builds, components
│   ├── seed.js                    # Script nạp 42 model thương mại & 4 Workloads
│   └── migrations/                # Database Migrations
├── src/
│   ├── config/
│   │   ├── database.js            # Prisma DB Connection Client
│   │   ├── env.js                 # Zod Validated Environment Variables
│   │   ├── scoring.config.js      # Bảng trọng số alpha, beta, mốc Baseline (12k CPU, 8.8k GPU)
│   │   └── llm.js                 # AI Client Connection & Circuit Breaker
│   ├── middlewares/
│   │   ├── auth.middleware.js     # JWT Verification & Role Authorization
│   │   ├── error.middleware.js    # Global Error Interceptor
│   │   └── validate.middleware.js # Zod Input Validation Middleware
│   ├── utils/
│   │   └── apiResponse.js         # Chuẩn hóa JSON Response
│   ├── modules/
│   │   │  /* --- LỚP 2: AI AGENT ORCHESTRATION (Member 1) --- */
│   │   ├── aiAssistant/
│   │   │   ├── aiAssistant.controller.js
│   │   │   ├── aiAssistant.routes.js
│   │   │   ├── agentOrchestrator.service.js # State Machine: Planning, Loop & Stop Conditions
│   │   │   ├── conversation.service.js      # Quản lý activeBuildId & memory
│   │   │   ├── toolRegistry.js              # Khai báo allowlist 7 tools + Zod Schemas
│   │   │   ├── toolExecutor.service.js      # Thực thi nghiệp vụ có kiểm soát & phân quyền
│   │   │   ├── responseBuilder.js           # Chuẩn hóa Actionable JSON Response
│   │   │   └── prompts/
│   │   │       ├── planner.prompt.js        # Hướng dẫn Agent lập kế hoạch chọn tool
│   │   │       └── synthesizer.prompt.js    # Tổng hợp kết quả từ dữ liệu thật
│   │   │
│   │   │  /* --- LỚP 3: BUSINESS CAPABILITIES --- */
│   │   ├── auth/                  # [Member 1] auth.service.js, user.service.js
│   │   ├── requirement/           # [Member 1] wizard.service.js, nlpParser.service.js
│   │   ├── catalog/               # [Member 2] catalog.service.js (Structured Search)
│   │   ├── compatibility/         # [Member 2] compatibilityEngine.js (R1–R7 Pure Class)
│   │   ├── scoring/               # [Member 3] scoringEngine.js (S_Perf, S_Value, S_Fit, S_Overall)
│   │   ├── optimization/          # [Member 3] optimizationSolver.js (Constraints & Objectives)
│   │   ├── build/                 # [Member 3] build.service.js, snapshotBuilder.js
│   │   └── history/               # [Member 3] history.service.js (Revalidate, Compare, Versioning)
│   │
│   ├── app.js                     # Express Application Setup
│   └── server.js                  # Entry Point
└── package.json
```

---

## 4. Lộ trình Triển khai 5 Bước (Implementation Roadmap)

1. **Bước 1 — Chốt Thiết kế Nghiệp vụ Headless:** Khóa toàn bộ input/output contracts của Layer 3, không phụ thuộc vào câu hỏi AI.
2. **Bước 2 — Tách các Năng lực Nghiệp vụ Độc lập:** Hoàn thiện `CompatibilityEngine` (R1–R7), `ScoringEngine` và `OptimizationSolver` dưới dạng Pure Functions/Classes.
3. **Bước 3 — Xây dựng Lớp Điều phối Nghiệp vụ Dùng chung:** Viết các service tổng quát: `findCompatibleReplacements`, `reoptimizeBuild`, `revalidateBuild`.
4. **Bước 4 — Nâng cấp AI Agent Orchestrator:** Tích hợp module `aiAssistant/` để Agent lập kế hoạch chọn chuỗi công cụ và trả Actionable JSON.
5. **Bước 5 — Kiểm thử Tích hợp Toàn diện:** Chạy toàn bộ 4 Test Suites (Compatibility, Scoring, Agent Loop, Auth & Mutation Guard) trước khi bàn giao.
