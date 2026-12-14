# TECHNOLOGY PROFILE: DOCKER, KUBERNETES, GITOPS & OPENTELEMETRY

> **Status:** Active Technology Binding (Default DevOps & Cloud-Native Reference Stack — 5/5 Complete)  
> **Target Ecosystem:** Docker (Distroless) · Kubernetes · Trivy · Syft · Cosign · Kyverno · Argo Rollouts / Flagger · OpenFeature / Unleash · Squawk / pgroll / gh-ost · Terraform + Atlantis · Checkov / Conftest / Driftctl · OpenTelemetry · Prometheus / Loki / Tempo / Pyroscope / Grafana · Velero · CloudNativePG / pgBackRest / WAL-G  
> **Base Constitution:** [00-CORE_PRINCIPLES.md](../00-CORE_PRINCIPLES.md) + [devops-deployment.md](../domains/devops-deployment.md) + [security-and-auth.md](../domains/security-and-auth.md)  
> **Version:** 3.0.0

---

## 1. Stack Overview & Layer Mapping

| Operational Concern (`DEVOPS DOMAIN`) | Technology Choice (Primary / Alternatives) | Key Tools / Repos |
| :--- | :--- | :--- |
| **Container Runtime & Image Hygiene (`REQ-OPS-01`)** | Multi-stage Docker + Google Distroless + Image Linter | `GoogleContainerTools/distroless`, `dockle` |
| **Supply-Chain Security & Admission (`REQ-OPS-02`)** | Trivy *(all-in-one)* / Grype + OSV-Scanner + Syft SBOM + Cosign Keyless + Kyverno + OSSF Scorecard | `trivy`, `grype`, `osv-scanner`, `syft`, `cosign`, `kyverno`, `scorecard` |
| **Progressive Delivery (`REQ-OPS-03`)** | Argo Rollouts *(GitOps/Argo ecosystem)* hoặc Flagger *(Service Mesh/Ingress)* | `argo-rollouts`, `flagger` |
| **Feature Flags (`REQ-OPS-03`)** | OpenFeature SDK *(Vendor-Agnostic Interface)* + Unleash hoặc `flagd` *(Backend)* | `open-feature/spec`, `flagd`, `Unleash` |
| **Zero-Downtime DB Migrations (`REQ-OPS-04`)** | PostgreSQL: `squawk` (SQL lint) + `pgroll` (dual-schema views) / `strong_migrations` *(Rails pattern)* · MySQL: `gh-ost`, `skeema` | `squawk`, `pgroll`, `strong_migrations`, `gh-ost`, `skeema` |
| **IaC GitOps, Policy & Drift (`REQ-OPS-05`)** | Terraform + Atlantis (PR Plan/Apply) + Checkov / Trivy / Kubescape + Conftest (OPA/Rego) + Driftctl | `atlantis`, `checkov`, `terrascan`, `kubescape`, `conftest`, `driftctl` |
| **4-Pillar Observability (`REQ-OPS-06`)** | OpenTelemetry (Semantic Conventions + OTel Collector / `Vector` router + eBPF) + Grafana LGTM *(Loki, Grafana, Tempo, Prometheus, Pyroscope)* hoặc All-in-One *(SigNoz / OpenObserve / Jaeger)* | `opentelemetry-*`, `vectordotdev/vector`, `prometheus`, `loki`, `tempo`, `jaeger`, `pyroscope`, `grafana`, `signoz`, `openobserve` |
| **Backup, PITR & Disaster Recovery (`REQ-OPS-07`)** | K8s Cluster/PVCs: **Velero** · DB PITR: Managed DB PITR hoặc **CloudNativePG** / `pgBackRest` / `WAL-G` *(CrunchyData PGO / Zalando PGO)* | `velero`, `cloudnative-pg`, `pgbackrest`, `wal-g`, `postgres-operator` |
| **Cloud FinOps & Waste Policy *(Conditional L3–4)*** | K8s Cost Visibility (**`OpenCost`**) + Automated Cloud Policy & TTL Cleanup (**`Cloud Custodian`**) | `opencost/opencost`, `cloud-custodian` |

---

## 2. Golden Path by Complexity Level (Đồng Bộ `00-CORE §0.4`)

| Thành phần | Level 1: Low | Level 2: Moderate | Level 3: High | Level 4: Very High |
| :--- | :--- | :--- | :--- | :--- |
| **Container & Supply Chain** | Multi-stage Docker + Non-root + `trivy` CI scan | + `distroless` + `dockle` + `syft` SBOM + pin `@sha256:` | + **`cosign`** Keyless Signing + **`kyverno`** Admission Policy | + `osv-scanner` + `scorecard` + Air-gapped verified registry |
| **Delivery & Flags** | K8s RollingUpdate + Readiness/Liveness | + `OpenFeature` + `Unleash`/`flagd` (Kill-Switch) | + **`Argo Rollouts`** (hoặc `Flagger`) Canary Auto-Rollback | + Multi-cluster Progressive Delivery + Automated Chaos |
| **DB Migration Safety** | `goose`/`prisma`/`flyway` + Expand-and-Contract | + **`squawk`** CI SQL Linter + `lock_timeout` | + **`pgroll`** (Postgres) hoặc **`gh-ost`** (MySQL) online DDL | + Staging Shadow-Traffic Migration Dry-Run |
| **IaC & Drift Control** | Terraform + Remote State Lock | + **`atlantis`** PR Plan/Apply + `trivy`/`checkov` | + **`kubescape`** + **`conftest`** (Rego) + **`driftctl`** cron | + Automated Drift Alerts + Short-lived OIDC / Vault |
| **Observability** | JSON Logs + `/health` + Basic Metrics | + **OpenTelemetry SDK** + `SigNoz` / `OpenObserve` (hoặc Grafana LGTM) | + **OTel Collector** + `Prometheus` + `Loki` + `Tempo` + SLO Burn-Rate | + **`Pyroscope`** Continuous Profiling + OTel eBPF Auto-Instrumentation |
| **Backup & DR** | Managed DB Daily Backup | + Managed DB **PITR** + **`Velero`** K8s scheduled backup | + **`Velero`** Cross-Region + Automated Restore Drill (hoặc `CloudNativePG` + `pgBackRest`/`WAL-G`) | + Multi-region Active-Passive DR GameDays |

---

## 3. Concrete Ops & GitOps Directory Layout

```text
infra/
├── docker/
│   └── Dockerfile                      # Multi-stage + Distroless nonroot + vector ENTRYPOINT
├── terraform/                          # IaC (quản lý qua Atlantis PR workflow)
│   ├── modules/                        # Reusable VPC, EKS/GKE, RDS, S3 modules
│   └── envs/                           # staging/, production/ (state tách biệt tuyệt đối)
├── k8s/
│   ├── base/                           # Rollout (Argo), Service, PDB, NetworkPolicy, HPA
│   ├── overlays/                       # staging/, production/ (Kustomize / Helm values)
│   └── policies/                       # Kyverno ClusterPolicies & OPA/Conftest .rego rules
├── observability/
│   ├── otel-collector-config.yaml      # Tách app khỏi vendor backend (LGTM / SigNoz)
│   └── alerts/                         # Prometheus SLO multi-window burn-rate rules
└── migrations/                         # SQL migrations được lint bởi `squawk` hoặc chạy qua `pgroll`
```

---

## 4. Critical Implementation Patterns & Guardrails

### 4.1. Multi-Stage Distroless Non-Root Dockerfile & Cosign Verify (`REQ-OPS-01, REQ-OPS-02`)
* Ảnh `distroless` **không có shell** (`/bin/sh`), nên `ENTRYPOINT`/`CMD` **bắt buộc viết dạng vector JSON** (`["/app"]`), không viết dạng chuỗi (`ENTRYPOINT "/app"`).
* Luôn dùng tag `:nonroot` và xác thực chữ ký base image bằng `cosign`:

```dockerfile
# Stage 1: Build (chứa compiler & dependencies)
FROM golang:1.23-bookworm AS builder
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY . .
RUN CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags="-s -w" -o /out/app ./cmd/api

# Stage 2: Minimal Runtime (Distroless nonroot, ~2 MiB, không có shell/pkg manager)
# Production: pin cứng theo digest `@sha256:...` thay vì chỉ dùng tag
FROM gcr.io/distroless/static-debian13:nonroot
COPY --from=builder /out/app /app
USER nonroot:nonroot
ENTRYPOINT ["/app"]
```

```bash
# Xác thực chữ ký Keyless của base image distroless trước khi build
cosign verify gcr.io/distroless/static-debian13:nonroot \
  --certificate-oidc-issuer https://accounts.google.com \
  --certificate-identity keyless@distroless.iam.gserviceaccount.com
```

### 4.2. Lock-Safe PostgreSQL Migration Pattern (`REQ-OPS-04`)
Các quy tắc chưng cất từ `squawk`, `strong_migrations` và `pgroll` cho bảng Production lớn:

```sql
-- ✅ ĐÚNG: Đặt lock_timeout ngắn (chống xếp hàng làm treo toàn bộ traffic)
SET lock_timeout = '2s';
SET statement_timeout = '30s';

-- ✅ ĐÚNG: Tạo index KHÔNG chặn ghi (không bọc trong BEGIN..COMMIT)
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_orders_customer_id ON orders (customer_id);

-- ✅ ĐÚNG: Thêm Constraint 2 pha (tránh ACCESS EXCLUSIVE lock toàn bảng khi scan)
ALTER TABLE orders ADD CONSTRAINT fk_orders_customer
  FOREIGN KEY (customer_id) REFERENCES customers (id) NOT VALID;
-- Pha 2 (chạy riêng): chỉ dùng SHARE UPDATE EXCLUSIVE lock, không chặn đọc/ghi
ALTER TABLE orders VALIDATE CONSTRAINT fk_orders_customer;

-- ❌ CẤM: Đổi kiểu cột gây table rewrite, xóa cột đang được app N-1 đọc,
--         hoặc thêm UNIQUE constraint trực tiếp không qua CREATE UNIQUE INDEX CONCURRENTLY.
```

* Với thay đổi phá vỡ cấu trúc phức tạp (đổi tên/kiểu cột, tách bảng) trên PostgreSQL 14+, dùng **`pgroll start` → cập nhật `search_path` → `pgroll complete`** (hoặc `pgroll rollback` tức thì) để phục vụ song song 2 phiên bản schema bằng virtual views. Với MySQL bảng lớn, dùng **`gh-ost`** (shadow table + binlog streaming, không trigger).

### 4.3. Kubernetes Graceful Termination & Argo Rollouts Canary (`REQ-OPS-03`)
Phối hợp với **Graceful Shutdown 4 bước** trong [backend-architecture.md](../domains/backend-architecture.md):

```yaml
# Trích đoạn Pod spec chuẩn Zero-Downtime trên K8s
spec:
  terminationGracePeriodSeconds: 45
  securityContext:
    runAsNonRoot: true
    seccompProfile: { type: RuntimeDefault }
  containers:
    - name: api
      securityContext:
        allowPrivilegeEscalation: false
        readOnlyRootFilesystem: true
        capabilities: { drop: ["ALL"] }
      lifecycle:
        preStop:
          exec: { command: ["/bin/sleep", "5"] } # Chờ kube-proxy/Ingress rút endpoint trước khi app đóng listener
      readinessProbe:
        httpGet: { path: /health/ready, port: 8080 }
        periodSeconds: 5
      livenessProbe:
        httpGet: { path: /health/live, port: 8080 } # Chỉ check process sống, KHÔNG check DB/External API
        periodSeconds: 10
```

* **Feature Flags (`OpenFeature`):** Ứng dụng chỉ gọi API chuẩn của **OpenFeature SDK** (`client.getBooleanValue("new-checkout", false, context)`), gắn provider là `Unleash` hoặc `flagd` tại Composition Root — đổi nền tảng flag không phải sửa code nghiệp vụ.

### 4.4. OpenTelemetry Collector & 4-Pillar Stack (`REQ-OPS-06`)
* **Nguyên tắc tách Vendor:** Ứng dụng chỉ xuất OTLP (`gRPC :4317` / `HTTP :4318`) tới **OpenTelemetry Collector** theo chuẩn `opentelemetry/semantic-conventions`. Collector chịu trách nhiệm batching, tail-sampling, redaction PII và fan-out sang:
  * **Full-Scale LGTM Stack (Level 3–4):** `Prometheus` (Metrics) + `Loki` (Logs) + `Tempo` (Traces) + `Pyroscope` (Continuous Profiling) + `Grafana` (Unified UI & SLO Burn-Rate Alerts).
  * **All-in-One Lightweight Stack (Level 2):** `SigNoz` hoặc `OpenObserve` (gom Logs + Metrics + Traces vào một backend duy nhất để giảm tải vận hành).

### 4.5. Backup, PITR & Restore Drill (`REQ-OPS-07`)
* **Tầng K8s Cluster & PVCs (`Velero`):** Lập lịch sao lưu tự động namespace/CRDs/PVCs sang Object Storage khác region (có bật Object Lock) + cấu hình Pre/Post backup hooks khi cần.
* **Tầng Database PITR:**
  * *Khuyến nghị mặc định:* Dùng Cloud Managed DB (RDS / Cloud SQL) đã bật sẵn **Automated PITR + Cross-Region Backup Copy**.
  * *Nếu tự vận hành PostgreSQL trên K8s:* Dùng **`CloudNativePG`** (CNCF standard, tích hợp continuous WAL archiving & PITR trực tiếp vào S3/GCS) hoặc **`CrunchyData PGO`** (`pgBackRest`) / **`Zalando PGO`** (`WAL-G`).
* **Restore Drill bắt buộc:** Chạy lệnh `velero restore create --from-backup <latest>` (vào cluster staging) và kiểm thử khôi phục PITR DB định kỳ theo quý; ghi log thời gian hoàn thành thực tế so với **RTO**.

---

## 5. Mandatory CI/CD Quality & Security Gate Commands

```bash
# 1. Container Image Lint & Vulnerability / SBOM / Keyless Signing Gate (REQ-OPS-01, REQ-OPS-02)
dockle --exit-code 1 --exit-level WARN "$IMAGE_REF"
trivy image --exit-code 1 --severity HIGH,CRITICAL --ignore-unfixed "$IMAGE_REF"
osv-scanner scan source -r .
syft "$IMAGE_REF" -o spdx-json=sbom.spdx.json
cosign sign --yes "$IMAGE_DIGEST"

# 2. Zero-Downtime SQL Migration Linting (REQ-OPS-04)
squawk migrations/*.sql

# 3. IaC, Kubernetes Manifests & Policy-as-Code Gate (REQ-OPS-05)
trivy config --exit-code 1 --severity HIGH,CRITICAL ./infra
checkov -d ./infra/terraform --quiet --compact
kubescape scan ./infra/k8s --severity-threshold high
conftest test ./infra/k8s -p ./infra/k8s/policies

# 4. Scheduled IaC Drift Detection (REQ-OPS-05 — Level 3+)
driftctl scan --from tfstate+s3://my-tf-state/prod.tfstate
```
