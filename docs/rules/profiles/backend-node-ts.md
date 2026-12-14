# TECHNOLOGY PROFILE: NODE.JS + TYPESCRIPT BACKEND

> **Status:** Active Technology Binding (Default Backend Reference Stack)  
> **Target Ecosystem:** Node.js 20+ LTS · TypeScript 5+ · Express · Zod · Prisma ORM · PostgreSQL 16 · Vitest  
> **Base Constitution:** [00-CORE_PRINCIPLES.md](../00-CORE_PRINCIPLES.md) + [backend-architecture.md](../domains/backend-architecture.md) + [security-and-auth.md](../domains/security-and-auth.md)  
> **Version:** 3.0.0

---

## 1. Stack Overview & Layer Mapping

| Architectural Concern (`CORE / DOMAINS`) | Technology Choice | Package / Tool |
| :--- | :--- | :--- |
| **Presentation / Routing & HTTP** | Express.js + TypeScript | `express`, `cors`, `helmet` |
| **Input / Response Schema Validation** | Zod (Strict Allow-list) | `zod` |
| **Application & Domain Logic** | Pure TypeScript (0% Framework/ORM import) | `typescript` (`strict: true`), `decimal.js` (tiền tệ) |
| **Persistence / ORM & Migration** | Prisma ORM *(hoặc `drizzle-orm` / `kysely` nhẹ cho SQL thuần & Serverless)* + PostgreSQL 16 | `@prisma/client`, `prisma`, `drizzle-orm`, `kysely`, `pg` |
| **Authentication & Session Security** | Cookie Session / OAuth2 + Argon2 | `better-auth` (hoặc `lucia`, `express-session`, `supertokens`), `argon2`, `jose` |
| **Secrets & Env Management** | Fail-fast Zod + Secret Manager | `dotenvx` / `infisical` + `zod` boot validation |
| **Structured Logging & Auto-Redaction** | Pino Logger | `pino`, `pino-http` |
| **State Machine & Rule Engine *(Conditional)*** | Guarded FSM & Safe AST Evaluator | `xstate`, `dmn-engine` / `expr-eval` (cấm `eval()`) |
| **Event Sourcing *(Conditional Per-Aggregate)*** | Emmett (PostgreSQL/KurrentDB) — xem [event-sourcing-stack.md](./event-sourcing-stack.md) | `@event-driven-io/emmett` |
| **External Resilience *(Conditional)*** | Cockatiel (Timeout/Retry/Circuit Breaker/Bulkhead) | `cockatiel` |
| **Cache, Queue & Realtime *(Conditional)*** | Redis + BullMQ / WebSocket (SSE) | `ioredis`, `bullmq`, `ws` (hoặc `socket.io`) |
| **AI / LLM Integration *(Conditional)*** | Official SDK wrapped in Infra Adapter | `@google/genai` / `openai` + `zod` Output Rails |
| **Testing, Contract & Fault Injection** | Vitest + Supertest + Testcontainers + Pact | `vitest`, `supertest`, `@testcontainers/postgresql`, `@pact-foundation/pact`, `toxiproxy`, `promptfoo` |

---

## 2. Golden Path by Complexity Level (Đồng Bộ `00-CORE §0.4`)

| Thành phần | Level 1: Low | Level 2: Moderate | Level 3: High | Level 4: Very High |
| :--- | :--- | :--- | :--- | :--- |
| **Kiến trúc Mã nguồn** | Pragmatic Monolith (Transaction Script) | 4 tầng Clean Layers theo feature | Modular Monolith khóa `contracts/` | Distributed Services / Modular Monolith |
| **Rule Engine *(Conditional)*** | *Chỉ bật khi vượt 5 câu hỏi §15.2:* Hardcode Domain | Custom TS Evaluator (cached AST / `decimal.js`) | Decision Table + Static Linter + Trace | Distributed / Versioned Rule Service |
| **Persistence & Transaction** | SQLite/PostgreSQL + Prisma trực tiếp | PostgreSQL 16 + Prisma + `UnitOfWork` | PostgreSQL + PgBouncer + Read Replica | Polyglot / Sharding + Read/Write Split |
| **Concurrency & Async** | Single-query / `UNIQUE` DB | Atomic Update (`WHERE stock >= qty`) | Optimistic/Pessimistic Lock + BullMQ | Outbox (`outbox_events`) + Kafka/RabbitMQ + Saga |
| **Security & Observability** | Cookie/JWT + Zod `.strict()` + `pino` | + RBAC + Audit Log chính + `gitleaks` | + ABAC/ReBAC + Immutable Audit + OTel | + Zero-Trust + Secret Manager + HSM |
| **Testing *(Risk-Based)*** | Vitest (Core logic & Happy/Error paths) | Vitest + Supertest (Real DB Test) | + AuthZ Regression + Fault-Injection | + Pact Contract Test + Chaos / AI Red-Team |

---

## 3. Concrete Directory Layout & Coding Conventions (TypeScript)

Ánh xạ vật lý cho Conceptual Layout tại [backend-architecture.md §4.1](../domains/backend-architecture.md#41-cấu-trúc-khái-niệm-chuẩn-conceptual-reference-layout-package-by-feature):

```text
src/
├── modules/
│   └── <feature>/                        # vd: order/, inventory/, identity/
│       ├── contracts/                    # 🌐 PUBLIC API DUY NHẤT (chỉ export qua index.ts)
│       │   ├── index.ts                  # Barrel export: Ports, Contract DTOs, Public Events, Error Codes
│       │   ├── <feature>.port.ts
│       │   ├── <feature>.dto.ts
│       │   └── <feature>.events.ts
│       ├── presentation/                 # HTTP Controllers, Zod Input/Response Schemas, routes.ts
│       ├── application/                  # Use Cases (Commands/Queries), Outward Ports (Read/Write)
│       ├── domain/                       # Entities, Value Objects, State Maps, Domain Exceptions
│       └── infrastructure/               # Prisma Repo Impls, Mappers, External Adapters
├── shared/
│   ├── kernel/                           # Immutable VOs (Money, EntityId)
│   ├── errors/                           # BaseAppError, RFC 7807 Error Codes
│   ├── infrastructure/                   # prisma.ts, uow.ts, logger.ts, env.ts (Fail-fast)
│   └── utils/                            # 0% Business Logic
└── main.ts                               # 🚀 COMPOSITION ROOT: Wiring DI, Graceful Shutdown
```

* **Quy ước bắt buộc:** Bật `"strict": true`, `"noUncheckedIndexedAccess": true` trong `tsconfig.json`; cấm `any` không tường minh; module ngoài **chỉ được import** `src/modules/<feature>/contracts` (cấm deep import vào `domain/`, `application/`, `infrastructure/`). Với module lớn, ưu tiên tách các entry point gọn (`contracts/client.ts`, `contracts/events.ts`) thay vì tạo giant barrel re-export nhiều tầng; trong test code, ưu tiên `@total-typescript/shoehorn` (`fromPartial()`, `fromAny()`) thay cho ép kiểu `as Type` / `as unknown as Type`.

---

## 4. Critical Production Patterns & Bug-Free Reference Snippets

### 4.1. Strict Allow-list Zod Schema + Thin Controller (Chống Mass Assignment & Không Rò `ZodError`)
```typescript
import { z } from 'zod';
import { Request, Response, NextFunction } from 'express';

// ✅ .strict() từ chối mọi trường lạ (vd: isAdmin, isPaid) chống Mass Assignment (REQ-VAL-06)
export const CreateOrderBodySchema = z.object({
  customerId: z.string().uuid(),
  items: z.array(z.object({
    productId: z.string().uuid(),
    quantity: z.number().int().positive().max(100),
  })).min(1).max(50),
}).strict();

// ✅ Thin Controller: không chứa nghiệp vụ, không trả raw ZodError, để lỗi nổi lên Global Error Handler
export const createOrderController = (useCase: CreateOrderUseCase) =>
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = CreateOrderBodySchema.safeParse(req.body);
      if (!parsed.success) {
        throw new ValidationAppError('INVALID_INPUT', formatZodIssues(parsed.error));
      }
      const idempotencyKey = req.header('idempotency-key') ?? undefined;
      const output = await useCase.execute({ ...parsed.data, idempotencyKey, actor: req.actor });
      return res.status(201).json(toOrderResponseDto(output)); // Response DTO tối thiểu (BOPLA)
    } catch (err) {
      return next(err); // Chuyển về Global Error Middleware chuẩn RFC 7807
    }
  };
```

### 4.2. Prisma `UnitOfWork` Adapter, Atomic Update & Cursor Pagination
```typescript
// ✅ UnitOfWork Adapter tại Infrastructure (REQ-TX-01): Rollback tự động trước khi rethrow
export class PrismaUnitOfWork implements UnitOfWork {
  constructor(private readonly prisma: PrismaClient) {}
  async execute<T>(work: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return this.prisma.$transaction((tx) => work(tx), { timeout: 10_000 });
  }
}

// ✅ Atomic Conditional Update chống bán âm kho (REQ-DB-02)
export async function decrementStockAtomic(tx: Prisma.TransactionClient, productId: string, qty: number) {
  const updated = await tx.product.updateMany({
    where: { id: productId, stock: { gte: qty } },
    data: { stock: { decrement: qty } },
  });
  if (updated.count === 0) throw new DomainConflictError('INSUFFICIENT_STOCK');
}

// ✅ Cursor/Keyset Pagination cho bảng > 100K dòng (REQ-REP-04)
export async function listOrdersCursor(prisma: PrismaClient, cursor?: string, limit = 20) {
  const safeLimit = Math.min(Math.max(limit, 1), 100); // Khóa trần maxLimit chống OOM
  return prisma.order.findMany({
    take: safeLimit + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    orderBy: { createdAt: 'desc' },
  });
}
```

### 4.3. Webhook HMAC (Raw Body + Length-Safe + Timestamp) & Race-Free Idempotency
```typescript
import crypto from 'crypto';

// ✅ Dùng rawBody Buffer (không JSON.stringify), check length trước timingSafeEqual + check Timestamp (REQ-API-01)
export function verifyWebhookHmac(rawBody: Buffer, signature: string, timestampSec: number, secret: string): boolean {
  const skewSec = Math.abs(Math.floor(Date.now() / 1000) - timestampSec);
  if (skewSec > 300) return false; // Chống Replay Attack (> 5 phút)

  const expected = crypto.createHmac('sha256', secret).update(`${timestampSec}.`).update(rawBody).digest('hex');
  const sigBuf = Buffer.from(signature, 'utf8');
  const expBuf = Buffer.from(expected, 'utf8');
  if (sigBuf.length !== expBuf.length) return false; // Chống RangeError crash
  return crypto.timingSafeEqual(sigBuf, expBuf);
}

// ✅ Race-Free Idempotency (REQ-DB-03): dựa vào UNIQUE constraint trên Primary DB, không dùng findUnique trước
export async function executeIdempotent<T>(
  prisma: PrismaClient,
  key: string,
  work: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<{ duplicate: boolean; result?: T }> {
  try {
    const result = await prisma.$transaction(async (tx) => {
      await tx.idempotencyKey.create({ data: { key, status: 'IN_PROGRESS' } }); // Primary DB UNIQUE
      const output = await work(tx);
      await tx.idempotencyKey.update({ where: { key }, data: { status: 'COMPLETED', responseJson: JSON.stringify(output) } });
      return output;
    });
    return { duplicate: false, result };
  } catch (err: unknown) {
    if (isPrismaUniqueError(err)) {
      const saved = await prisma.idempotencyKey.findUnique({ where: { key } });
      return { duplicate: true, result: saved?.responseJson ? JSON.parse(saved.responseJson) : undefined };
    }
    throw err;
  }
}
```

### 4.4. Pino Auto-Redaction & Immutable Audit Log (6 Trường)
```typescript
import pino from 'pino';

// ✅ Auto-Redaction chặn lộ mật khẩu/token/cookie (REQ-LOG-02)
export const logger = pino({
  redact: {
    paths: ['req.headers.authorization', 'req.headers.cookie', '*.password', '*.token', '*.secret'],
    censor: '[REDACTED]',
  },
});
```

### 4.5. Fail-Fast Boot Env Validation & Graceful Shutdown 4 Bước
```typescript
// ✅ Fail-Fast Env Validation lúc boot (REQ-CFG-03) — cấm fallback secret yếu
export const env = z.object({
  NODE_ENV: z.enum(['development', 'test', 'staging', 'production']),
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.string().url(),
  JWT_SECRET: z.string().min(32),
}).parse(process.env); // Thiếu hoặc sai -> crash ngay trước khi listen

// ✅ Graceful Shutdown 4 bước (REQ-FLO-03): SIGTERM -> /health 503 -> wait LB -> server.close -> disconnect DB
let isShuttingDown = false;
app.get('/health', (_req, res) => (isShuttingDown ? res.status(503).send('Shutting down') : res.status(200).send('OK')));

async function shutdown(server: http.Server, prisma: PrismaClient) {
  isShuttingDown = true;
  await new Promise((r) => setTimeout(r, 5_000)); // Chờ Load Balancer ngừng đẩy traffic mới
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await prisma.$disconnect();
  process.exit(0);
}
process.on('SIGTERM', () => void shutdown(server, prisma));
process.on('SIGINT', () => void shutdown(server, prisma));
```

---

## 5. Automated Architecture, Contract & Security Enforcement (CI/CD)

| Quy chuẩn cần ép (`REQ-*`) | Công cụ Chuẩn (Node/TS) | Cách chạy trên CI |
| :--- | :--- | :--- |
| **Inward DIP & Module `contracts/` (`REQ-DEP-01..05`, `REQ-MOD-02`)** | `dependency-cruiser`, `eslint-plugin-boundaries` | `npm run arch:check` (bật `tests-through-entrypoints`, `tests-folder-is-private`, `no-circular` và Ratchet baseline cho Legacy) |
| **API Contract Lint & Breaking Change (`REQ-API-02..03`)** | `spectral`, `oasdiff`, `@pact-foundation/pact` | `oasdiff breaking main.yaml pr.yaml --fail-on ERR` + Pact Broker |
| **Risk-Based Unit, Real Integration & Fault Injection (`REQ-TST-01..02`)** | `vitest`, `supertest`, `@testcontainers/postgresql`, `toxiproxy` | `npm run test && npm run test:int` (kèm bơm lỗi latency/timeout) |
| **AI Eval & Red-Teaming (`REQ-TST-03`, Conditional AI)** | `promptfoo` | `npx promptfoo eval --fail-on-error` khi thay đổi prompt/model |
| **SCA & Secret Scanning (`REQ-SEC-04`, `REQ-CFG-01`)** | `npm audit`, `gitleaks` | Chặn merge khi có CVE High/Critical hoặc lộ secret |

---

## 6. Standard Scripts & Local Dev / Deployment Baseline

```json
{
  "scripts": {
    "dev": "tsx watch src/main.ts",
    "build": "tsc --noEmit && tsup src/main.ts",
    "typecheck": "tsc --noEmit",
    "lint": "eslint .",
    "arch:check": "depcruise src --config .dependency-cruiser.cjs",
    "test": "vitest run",
    "test:int": "vitest run --config vitest.int.config.ts",
    "db:migrate": "prisma migrate deploy"
  }
}
```
* **Connection Pool (`CCU >= 500`):** Bật PgBouncer (`?pgbouncer=true&connection_limit=20&pool_timeout=10`) và luôn chạy migration bằng tài khoản/kết nối trực tiếp không qua transaction pooling.
* **Container Baseline:** Dùng multi-stage Dockerfile chạy bằng non-root user (`USER node`), khai báo `HEALTHCHECK` gọi `/health` và truyền `SIGTERM` trực tiếp vào tiến trình Node (không bọc qua shell `sh -c`).

---

## 7. Multi-Stack Note
File này chỉ là hồ sơ công nghệ cho **Node.js + TypeScript Backend**. Khi khởi tạo dự án dùng stack khác (React/Next.js Frontend, Java/Spring Boot, Go, Android/Kotlin...), tạo file tương ứng tại `docs/profiles/<stack>.md` và chỉ copy đúng file đó sang dự án mới.
