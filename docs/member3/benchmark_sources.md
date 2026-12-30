# Nguồn Dữ Liệu & Benchmark Đa Chiều — Member 3 (`scoring` & `optimization`)

Tài liệu này ghi nhận nguồn gốc dữ liệu thực tế cho bộ điểm chuẩn đa chiều trong [`backend/src/modules/scoring/domain/benchmark-profiles.ts`](../../backend/src/modules/scoring/domain/benchmark-profiles.ts) và danh mục mở rộng đề xuất phủ đủ 7 Workload.

> **Mốc chuẩn hóa hệ thống (Baseline = 50 điểm):**
> - **CPU Baseline:** `Intel Core i5-12400F` (`CPU-INT-12400F`, PassMark `12.000` quy đổi nội bộ trong seed).
> - **GPU Baseline:** `NVIDIA GeForce RTX 3060 12GB` (`GPU-NV-3060-12G`, PassMark `8.800` quy đổi nội bộ trong seed).

---

## 1. Các nguồn công khai & tham chiếu thực tế

| Loại dữ liệu | Nguồn tham chiếu | URL gốc | Mục đích sử dụng |
| :--- | :--- | :--- | :--- |
| Kho thông số mở (JSON/CSV) | `docyx/pc-part-dataset` (PCPartPicker) | https://github.com/docyx/pc-part-dataset | Cấu trúc thông số kỹ thuật chuẩn & tập dữ liệu mở rộng kiểm thử |
| Thông số & Benchmark CPU CSV | `felixsteinke/cpu-spec-dataset` | https://github.com/felixsteinke/cpu-spec-dataset | Đối chiếu nhân/luồng, xung nhịp, TDP, socket |
| CPU Benchmark | PassMark Software | https://www.cpubenchmark.net | Điểm tổng thể & đơn luồng CPU |
| CPU Single/Multi-Core | Cinebench R23 (đối chiếu TechPowerUp / CPU-Benchmark) | https://www.techpowerup.com | Tách rõ hiệu năng đơn nhân (eSport/Ps/Ai) và đa nhân (Render/Docker) |
| GPU Relative Perf & Specs | TechPowerUp GPU Database | https://www.techpowerup.com/gpu-specs/ | Hiệu năng tương đối 1080p / 1440p, VRAM, TDP, chiều dài card |
| Creator / Đồ họa | PugetBench | https://www.pugetsystems.com/pugetbench/ | Trọng số Photoshop, Premiere Pro, Blender / CUDA |
| Giá bán lẻ VND tại Việt Nam | Phong Vũ · GearVN · An Phát PC | https://phongvu.vn · https://gearvn.com · https://www.anphatpc.com.vn | Đối chiếu phân khúc ngân sách thực tế tại thị trường VN |

---

## 2. Hồ sơ đa chiều cho 14 SKU CPU & GPU hiện có trong DB

*(Toàn bộ chỉ số dưới đây được neo trực tiếp theo mốc baseline `i5-12400F = 50` / `RTX 3060 12GB = 50` và tương thích ngược 100% với trường `benchmarkScore` hiện có trong `catalog-data.ts`.)*

### 2.1. CPU (8 SKU)

| SKU | Tên CPU | `singleCoreIndex` | `multiCoreIndex` | `igpuIndex` | Độ tin cậy | Nguồn chính |
| :--- | :--- | :---: | :---: | :---: | :---: | :--- |
| `CPU-AMD-5600` | AMD Ryzen 5 5600 | 48 | 48 | — | `MEASURED` | PassMark / Cinebench R23 |
| `CPU-INT-12400F` | Intel Core i5-12400F *(Baseline)* | **50** | **50** | — | `MEASURED` | PassMark Baseline / Cinebench R23 |
| `CPU-INT-12400` | Intel Core i5-12400 (UHD 730) | 50 | 51 | 12.5 | `MEASURED` | PassMark / Notebookcheck |
| `CPU-INT-13400F` | Intel Core i5-13400F | 54 | 69 | — | `MEASURED` | PassMark / Cinebench R23 |
| `CPU-AMD-7600` | AMD Ryzen 5 7600 | 61 | 68 | 11.4 | `MEASURED` | PassMark / Cinebench R23 |
| `CPU-AMD-8600G` | AMD Ryzen 5 8600G (Radeon 760M) | 57 | 65 | 26.1 | `MEASURED` | PassMark / Notebookcheck |
| `CPU-AMD-7700` | AMD Ryzen 7 7700 | 63 | 92 | 11.4 | `MEASURED` | PassMark / Cinebench R23 |
| `CPU-INT-14600K` | Intel Core i5-14600K | 66 | 102 | 13.6 | `MEASURED` | PassMark / Cinebench R23 |

### 2.2. GPU (6 SKU)

| SKU | Tên GPU | `gaming1080pIndex` | `gaming1440pIndex` | `creatorComputeIndex` | CUDA / AV1 | Độ tin cậy |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: |
| `GPU-AMD-6600-8G` | Sapphire Pulse RX 6600 8GB | 45 | 40 | 34 | Không / Không | `MEASURED` |
| `GPU-NV-3060-12G` | NVIDIA RTX 3060 12GB *(Baseline)* | **50** | **50** | **50** | CUDA / Không | `MEASURED` |
| `GPU-NV-4060-8G` | MSI RTX 4060 VENTUS 2X 8GB | 61 | 56 | 58 | CUDA / AV1 | `MEASURED` |
| `GPU-NV-4060TI-16G` | Gigabyte RTX 4060 Ti AERO OC 16GB | 74 | 71 | 76 | CUDA / AV1 | `ESTIMATED` *(theo dòng 4060 Ti)* |
| `GPU-AMD-7700XT-12G` | ASRock RX 7700 XT Challenger 12GB | 83 | 84 | 62 | Không / AV1 | `MEASURED` |
| `GPU-NV-4070S-12G` | ASUS Dual RTX 4070 SUPER 12GB | 100 | 104 | 98 | CUDA / AV1 | `MEASURED` |

---

## 3. Lộ trình 9 SKU thực tế mở rộng (54 → 63 SKU, phủ trọn 9tr → 60tr)

*(Khi Member 2 bổ sung ảnh `.webp` chính hãng, có thể nạp trực tiếp qua form Admin **Nhập hàng loạt JSON / CSV** mới thiết kế — thuật toán 5 giai đoạn đã tự hỗ trợ đầy đủ.)*

| Danh mục | SKU đề xuất | Sản phẩm thật | Giá VN tham khảo | Điểm gốc đã tra |
| :--- | :--- | :--- | :---: | :--- |
| CPU (iGPU rẻ) | `CPU-INT-12100` | Intel Core i3-12100 (UHD 730) | `2.89 – 3.59tr` | CB R23: ~1.670 SC / ~8.350 MC · PassMark: ~12.550 |
| CPU (Cao cấp) | `CPU-INT-14700K` | Intel Core i7-14700K (UHD 770) | `11.29tr` | CB R23: ~2.200 SC / ~34.800 MC · PassMark: ~51.800 |
| GPU (16GB AI/3D) | `GPU-NV-4070TIS-16G` | RTX 4070 Ti SUPER 16GB GDDR6X | `22.49 – 23.99tr` | AD103, mạnh hơn 4070 Ti ~10% (TechPowerUp) |
| RAM (64GB) | `RAM-CRS-64G-D5` | Corsair Vengeance 64GB (2×32GB) DDR5 | `9.49tr` | 64GB Dual-Channel DDR5 6000MHz |
| Monitor (VP) | `MON-LG-24MR400` | LG 24MR400-B 23.8" FHD IPS 100Hz | `2.29 – 2.49tr` | 23.8" · 1080p · IPS · 100Hz |
| Monitor (4K) | `MON-LG-27UP850N` | LG 27UP850N-W 27" 4K IPS | `9.99tr` | 27" · 4K UHD · IPS · USB-C |
| Keyboard (Rẻ) | `KB-DAREU-EK87V2` | DareU EK87 v2 TKL Multi-LED | `0.55 – 0.59tr` | TKL 87 phím · PBT |
| Mouse (Rẻ) | `MS-LOGI-G102` | Logitech G102 Gen2 Lightsync | `0.42 – 0.45tr` | 8.000 DPI · Lightsync RGB |
| Audio (Rẻ) | `AUD-HYPERX-STINGER2C` | HyperX Cloud Stinger 2 Core | `0.75 – 0.79tr` | Driver 40mm · Mic khử ồn |
