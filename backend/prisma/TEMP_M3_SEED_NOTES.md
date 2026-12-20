# Ghi Chú Dữ Liệu Seed Mẫu Tạm (Member 3 Testing) — ĐÃ HOÀN TẤT BÀN GIAO (COMPLETED)

> [!TIP]
> **Trạng thái: ĐÃ HOÀN TẤT (Member 2).** Toàn bộ dữ liệu tạm `-TMP` trong `TEMP_SEED_COMPONENTS_M3` đã được chuẩn hóa, loại bỏ bản ghi trùng lặp và sáp nhập chính thức vào `SEED_COMPONENTS` trong [catalog-data.ts](./catalog-data.ts). `ALL_SEED_COMPONENTS` vẫn được giữ làm alias trỏ về `SEED_COMPONENTS` để tương thích ngược. `suite2-scoring-solver.test.ts` đã được cập nhật đồng bộ sang các mã SKU chính thức bên dưới.

## Bảng ánh xạ SKU Tạm → SKU Chính thức
| SKU Tạm (`-TMP`) | SKU Chính thức | Ghi chú |
| :--- | :--- | :--- |
| `CPU-INT-12400-TMP` | `CPU-INT-12400` | Đã bổ sung `hasIntegratedGpu` cho toàn bộ 6 CPU gốc |
| `CPU-AMD-8600G-TMP` | `CPU-AMD-8600G` | Chính thức trong `SEED_COMPONENTS` |
| `MB-MSI-B760M-WIFI-TMP` | `MB-MSI-B760M-D4` | **Đã gỡ bản ghi trùng** (đã tồn tại sẵn trong `SEED_COMPONENTS`) |
| `CASE-DC-CH370-TMP` | `CASE-DC-CH370` | Chính thức trong `SEED_COMPONENTS` |
| `HDD-WD-BLUE-2TB-TMP` | `HDD-WD-BLUE-2TB` | Tầng 2 (`EXPANSION`) |
| `FAN-ARCTIC-P12-TMP` | `FAN-ARCTIC-P12` | Tầng 2 (`EXPANSION`) |
| `WIFI-TP-AX3000-TMP` | `WIFI-TP-AX3000` | Tầng 2 (`EXPANSION`) |
| `MON-LG-24FHD-144-TMP` | `MON-LG-24FHD-144` | Tầng 3 (`PERIPHERAL`) |
| `MON-DELL-27QHD-SRGB-TMP` | `MON-DELL-27QHD-SRGB` | Tầng 3 (`PERIPHERAL`) |
| `MON-ASUS-27QHD-180-TMP` | `MON-ASUS-27QHD-180` | Tầng 3 (`PERIPHERAL`) |
| `KB-KEYCHRON-K2-TMP` | `KB-KEYCHRON-K2` | Tầng 3 (`PERIPHERAL`) |
| `MS-LOGI-G304-TMP` | `MS-LOGI-G304` | Tầng 3 (`PERIPHERAL`) |
| `AUD-HYPERX-CLOUD2-TMP` | `AUD-HYPERX-CLOUD2` | Tầng 3 (`PERIPHERAL`) |

---

> *(Nội dung bàn giao gốc được giữ lại bên dưới để tham khảo lịch sử.)*

# Ghi Chú Dữ Liệu Seed Mẫu Tạm (Member 3 Testing) — Handoff Cho Member 2 & Member 1

> [!NOTE]
> File này liệt kê **toàn bộ dữ liệu seed mẫu tạm thời** do **Member 3** bổ sung để kiểm thử end-to-end nhánh `iGPU`, luật `R8–R10`, **Two-Phase Budget Split (PC + Màn hình)** và **Saved/Compare 3 tầng**.  
> Khi **Member 2** triển khai Catalog 3 tầng chính thức (và **Member 1** rà soát workload), hãy **thay thế toàn bộ các mục có hậu tố `-TMP`** bằng catalog chuẩn thức tế.

---

## 1. Vị Trí Cần Thay Thế Trong Code
1. [catalog-data.ts](file:///d:/smart-pc-builder-V2/smart-pc-builder-V2/backend/prisma/catalog-data.ts)
   * Khối `TEMP_SEED_COMPONENTS_M3` và export gộp `ALL_SEED_COMPONENTS` ở cuối file.
   * Workload mẫu `office_igpu` ở cuối mảng `SEED_WORKLOADS`.
2. [seed.ts](file:///d:/smart-pc-builder-V2/smart-pc-builder-V2/backend/prisma/seed.ts)
   * Vòng lặp `for (const c of ALL_SEED_COMPONENTS)` — khi Member 2 thay catalog 3 tầng vào `SEED_COMPONENTS`, có thể xóa `TEMP_SEED_COMPONENTS_M3` và đổi lại dùng `SEED_COMPONENTS`.
3. [suite2-scoring-solver.test.ts](file:///d:/smart-pc-builder-V2/smart-pc-builder-V2/backend/tests/suite2-scoring-solver.test.ts)
   * Đang hydrate `ALL_SEED_COMPONENTS` và tham chiếu các SKU `-TMP` bên dưới; khi thay SKU chính thức, cập nhật các ID tương ứng trong Suite 2.

---

## 2. Danh Sách Chi Tiết Các Bản Ghi Tạm (`-TMP`)

### A. Workload mẫu tạm (trong `SEED_WORKLOADS`)
| ID | Tên | Mục đích test Member 3 |
| :--- | :--- | :--- |
| `office_igpu` | Văn phòng & Học tập (Đồ họa tích hợp) | Kiểm thử nhánh Solver & Scoring `useIgpu = true` (`minVramGb = 0`, `alphaCpu = 0.85`). |

### B. Linh kiện mẫu tạm (trong `TEMP_SEED_COMPONENTS_M3`)
| Nhóm / Tầng | `externalSku` (Tạm) | Tên sản phẩm mẫu | Thông số test chính |
| :--- | :--- | :--- | :--- |
| **Tầng 1 (iGPU CPU)** | `CPU-INT-12400-TMP` | Intel Core i5-12400 (UHD 730 iGPU) | `hasIntegratedGpu: true`, `igpuBenchmarkScore: 2200`, `LGA1700` |
| **Tầng 1 (iGPU CPU)** | `CPU-AMD-8600G-TMP` | AMD Ryzen 5 8600G (Radeon 760M iGPU) | `hasIntegratedGpu: true`, `igpuBenchmarkScore: 4600`, `AM5` |
| **Tầng 1 (Mainboard R10)** | `MB-MSI-B760M-WIFI-TMP` | MSI PRO B760M-A WIFI DDR4 | `availablePcieSlots: 2`, `hasIntegratedWifi: true` |
| **Tầng 1 (Case R8/R9)** | `CASE-DC-CH370-TMP` | DeepCool CH370 Mesh mATX | `driveBays35: 2`, `maxFans120mm: 6` |
| **Tầng 2 (`HDD` — R8)** | `HDD-WD-BLUE-2TB-TMP` | WD Blue 2TB 3.5" SATA III 7200RPM | `slotGroup: EXPANSION`, `hddCapacityGb: 2000` |
| **Tầng 2 (`CASE_FAN` — R9)** | `FAN-ARCTIC-P12-TMP` | Arctic P12 PWM PST 120mm Black | `slotGroup: EXPANSION`, `fanSizeMm: 120` |
| **Tầng 2 (`EXPANSION_CARD` — R10)** | `WIFI-TP-AX3000-TMP` | TP-Link Archer TX3000E Wi-Fi 6 PCIe | `slotGroup: EXPANSION`, `expansionType: WIFI_PCIE` |
| **Tầng 3 (`MONITOR`)** | `MON-LG-24FHD-144-TMP` | LG UltraGear 24GN65R 24" FHD IPS 144Hz | `1080p`, `144Hz`, `IPS`, `99% sRGB` |
| **Tầng 3 (`MONITOR`)** | `MON-DELL-27QHD-SRGB-TMP` | Dell UltraSharp U2724D 27" 2K IPS 100% sRGB | `2K`, `120Hz`, `IPS`, `100% sRGB` (Two-Phase Đồ họa) |
| **Tầng 3 (`MONITOR`)** | `MON-ASUS-27QHD-180-TMP` | ASUS TUF VG27AQ3A 27" 2K Fast IPS 180Hz | `2K`, `180Hz`, `IPS`, `99% sRGB` (Two-Phase Gaming) |
| **Tầng 3 (`KEYBOARD`)** | `KB-KEYCHRON-K2-TMP` | Keychron K2 Pro Mechanical RGB | `slotGroup: PERIPHERAL` |
| **Tầng 3 (`MOUSE`)** | `MS-LOGI-G304-TMP` | Logitech G304 Lightspeed Wireless | `slotGroup: PERIPHERAL` |
| **Tầng 3 (`AUDIO`)** | `AUD-HYPERX-CLOUD2-TMP` | HyperX Cloud II Gaming Headset | `slotGroup: PERIPHERAL` |
