import type { ComponentCategory, ComponentItem, ObjectivePolicy, SlotGroup } from './types';

export function formatVnd(amount: number): string {
  return `${Math.round(amount).toLocaleString('vi-VN')} ₫`;
}

export const CATEGORY_LABELS: Record<ComponentCategory, string> = {
  CPU: 'Vi xử lý (CPU)',
  MAINBOARD: 'Bo mạch chủ',
  RAM: 'Bộ nhớ RAM',
  GPU: 'Card đồ họa',
  PSU: 'Bộ nguồn',
  CASE: 'Vỏ máy tính',
  COOLER: 'Tản nhiệt',
  SSD: 'Ổ cứng SSD',
  HDD: 'Ổ cứng HDD 3.5"',
  CASE_FAN: 'Quạt thùng máy',
  EXPANSION_CARD: 'Card mở rộng (Wi-Fi / Capture)',
  MONITOR: 'Màn hình',
  KEYBOARD: 'Bàn phím',
  MOUSE: 'Chuột',
  AUDIO: 'Tai nghe / Loa',
};

export const CATEGORY_SHORT: Record<ComponentCategory, string> = {
  CPU: 'CPU',
  MAINBOARD: 'Mainboard',
  RAM: 'RAM',
  GPU: 'GPU',
  PSU: 'Nguồn',
  CASE: 'Vỏ máy',
  COOLER: 'Tản nhiệt',
  SSD: 'SSD',
  HDD: 'HDD',
  CASE_FAN: 'Quạt case',
  EXPANSION_CARD: 'Mở rộng',
  MONITOR: 'Màn hình',
  KEYBOARD: 'Bàn phím',
  MOUSE: 'Chuột',
  AUDIO: 'Âm thanh',
};

export const TIER_LABELS: Record<SlotGroup, string> = {
  CORE: 'Linh kiện cốt lõi PC',
  EXPANSION: 'Mở rộng bên trong thùng máy',
  PERIPHERAL: 'Màn hình & Ngoại vi',
};

export function getSlotGroup(category: ComponentCategory): SlotGroup {
  if (category === 'HDD' || category === 'CASE_FAN' || category === 'EXPANSION_CARD') {
    return 'EXPANSION';
  }
  if (category === 'MONITOR' || category === 'KEYBOARD' || category === 'MOUSE' || category === 'AUDIO') {
    return 'PERIPHERAL';
  }
  return 'CORE';
}

const PRODUCT_IMAGE_ASSET_VERSION = '2';

export function resolvePartImageUrl(url: string): string {
  if (!url) return url;
  if (url.startsWith('/assets/parts/products/') && !url.includes('?')) {
    return `${url}?v=${PRODUCT_IMAGE_ASSET_VERSION}`;
  }
  return url;
}

export function defaultImageUrlForCategory(category: ComponentCategory): string {
  switch (category) {
    case 'HDD':
      return '/assets/parts/ssd.svg';
    case 'CASE_FAN':
    case 'AUDIO':
      return '/assets/parts/cooler.svg';
    case 'EXPANSION_CARD':
      return '/assets/parts/mainboard.svg';
    case 'MONITOR':
      return '/assets/parts/case.svg';
    case 'KEYBOARD':
    case 'MOUSE':
      return '/assets/parts/ram.svg';
    default:
      return `/assets/parts/${category.toLowerCase()}.svg`;
  }
}

export const EXPANSION_TYPE_LABELS: Record<string, string> = {
  WIFI_PCIE: 'Card thu sóng Wi-Fi',
  CAPTURE_CARD: 'Card ghi hình',
  LAN_PCIE: 'Card mạng LAN',
  SOUND_CARD: 'Card âm thanh PCIe',
  USB_PCIE: 'Card mở rộng cổng USB',
  NVME_ADAPTER: 'Card mở rộng khe M.2 NVMe',
};

export const OBJECTIVE_LABELS: Record<ObjectivePolicy, string> = {
  BEST_BALANCED: 'Cân bằng toàn diện',
  BEST_PERFORMANCE: 'Hiệu năng tối đa',
  BEST_VALUE: 'Hiệu năng trên giá tốt nhất',
  MIN_NOISE: 'Vận hành êm ái',
  MAX_UPGRADEABILITY: 'Dễ nâng cấp về sau',
};

export function partSpecLine(part: ComponentItem): string {
  switch (part.category) {
    case 'CPU':
      return [part.socket, part.tdpWatts ? `${part.tdpWatts}W` : null].filter(Boolean).join(' · ');
    case 'MAINBOARD':
      return [part.socket, part.ramType, part.formFactor].filter(Boolean).join(' · ');
    case 'RAM':
      return [part.ramCapacityGb ? `${part.ramCapacityGb}GB` : null, part.ramType].filter(Boolean).join(' · ');
    case 'GPU':
      return [part.vramGb ? `${part.vramGb}GB VRAM` : null, part.gpuLengthMm ? `${part.gpuLengthMm}mm` : null]
        .filter(Boolean)
        .join(' · ');
    case 'PSU':
      return part.psuWattage ? `Công suất ${part.psuWattage}W` : part.brand;
    case 'CASE':
      return part.maxGpuLengthMm
        ? `Card ≤ ${part.maxGpuLengthMm}mm`
        : part.gpuLengthMm
          ? `Card ≤ ${part.gpuLengthMm}mm`
          : part.brand;
    case 'COOLER':
      return part.coolerHeightMm ? `Cao ${part.coolerHeightMm}mm` : 'Tản nhiệt nước';
    case 'SSD':
      return part.ssdCapacityGb ? `Dung lượng ${part.ssdCapacityGb}GB` : part.brand;
    case 'HDD':
      return part.hddCapacityGb ? `HDD ${Math.round(part.hddCapacityGb / 1000)}TB` : part.brand;
    case 'CASE_FAN':
      return part.fanSizeMm ? `Quạt ${part.fanSizeMm}mm` : part.brand;
    case 'EXPANSION_CARD':
      return part.expansionType
        ? (EXPANSION_TYPE_LABELS[part.expansionType] ?? part.expansionType)
        : part.brand;
    case 'MONITOR':
      return [
        part.screenSizeInch ? `${part.screenSizeInch}"` : null,
        part.resolution,
        part.refreshRateHz ? `${part.refreshRateHz}Hz` : null,
      ]
        .filter(Boolean)
        .join(' · ') || part.brand;
    default:
      return part.brand;
  }
}

export function partFullSpecs(part: ComponentItem): Array<{ label: string; value: string }> {
  const rows: Array<{ label: string; value: string }> = [
    { label: 'Thương hiệu', value: part.brand },
    ...(part.externalSku ? [{ label: 'Mã sản phẩm', value: part.externalSku }] : []),
  ];
  if (part.socket) rows.push({ label: 'Chân cắm (Socket)', value: part.socket });
  if (part.tdpWatts) rows.push({ label: 'Công suất tỏa nhiệt', value: `${part.tdpWatts}W` });
  if (part.ramType) rows.push({ label: 'Chuẩn RAM', value: part.ramType });
  if (part.ramCapacityGb) rows.push({ label: 'Dung lượng RAM', value: `${part.ramCapacityGb}GB` });
  if (part.ramSpeedMhz) rows.push({ label: 'Tốc độ bus', value: `${part.ramSpeedMhz} MHz` });
  if (part.casLatency) rows.push({ label: 'Độ trễ', value: `CL${part.casLatency}` });
  if (part.isEcc === true) rows.push({ label: 'Bộ nhớ ECC', value: 'Có' });
  else if (part.isEcc === false) rows.push({ label: 'Bộ nhớ ECC', value: 'Không' });
  if (part.ramSticks) rows.push({ label: 'Số thanh RAM', value: `${part.ramSticks} thanh` });
  if (part.ramSlots) rows.push({ label: 'Số khe RAM', value: `${part.ramSlots} khe` });
  if (part.formFactor) rows.push({ label: 'Kích thước mạch', value: part.formFactor });
  if (part.supportedFormFactors && part.supportedFormFactors.length > 0) {
    rows.push({ label: 'Hỗ trợ chuẩn bo mạch', value: part.supportedFormFactors.join(', ') });
  }
  if (part.vramGb) rows.push({ label: 'Bộ nhớ đồ họa', value: `${part.vramGb}GB VRAM` });
  if (part.gpuLengthMm) rows.push({ label: 'Chiều dài card', value: `${part.gpuLengthMm}mm` });
  if (part.maxGpuLengthMm) rows.push({ label: 'Chiều dài card tối đa', value: `${part.maxGpuLengthMm}mm` });
  if (part.psuWattage) rows.push({ label: 'Công suất nguồn', value: `${part.psuWattage}W` });
  if (part.psuEfficiency) rows.push({ label: 'Hiệu suất nguồn', value: part.psuEfficiency });
  if (part.has12vhpwr) rows.push({ label: 'Cáp nguồn PCIe 5.0', value: 'Hỗ trợ 12VHPWR' });
  if (part.coolerType) rows.push({ label: 'Loại tản nhiệt', value: part.coolerType });
  if (part.coolerHeightMm) rows.push({ label: 'Chiều cao tản nhiệt', value: `${part.coolerHeightMm}mm` });
  if (part.maxCoolerHeightMm) rows.push({ label: 'Chiều cao tản tối đa', value: `${part.maxCoolerHeightMm}mm` });
  if (part.radiatorSizeMm) rows.push({ label: 'Kích thước két nước', value: `${part.radiatorSizeMm}mm` });
  if (part.ssdCapacityGb) rows.push({ label: 'Dung lượng SSD', value: `${part.ssdCapacityGb}GB` });
  if (part.ssdInterface) rows.push({ label: 'Giao tiếp SSD', value: part.ssdInterface });
  if (part.hasIntegratedGpu === true) {
    rows.push({ label: 'Đồ họa tích hợp', value: 'Có tích hợp' });
  } else if (part.hasIntegratedGpu === false) {
    rows.push({ label: 'Đồ họa tích hợp', value: 'Không có (cần card rời)' });
  }
  if (part.igpuBenchmarkScore) {
    rows.push({ label: 'Điểm đồ họa tích hợp', value: String(part.igpuBenchmarkScore) });
  }
  if (part.driveBays35 != null) rows.push({ label: 'Khay ổ cứng 3.5"', value: `${part.driveBays35} khay` });
  if (part.maxFans120mm != null) rows.push({ label: 'Vị trí quạt 120mm', value: `Tối đa ${part.maxFans120mm} quạt` });
  if (part.availablePcieSlots != null) rows.push({ label: 'Khe mở rộng trống', value: `${part.availablePcieSlots} khe` });
  if (part.hasIntegratedWifi === true) rows.push({ label: 'Wi-Fi tích hợp', value: 'Có sẵn Wi-Fi' });
  else if (part.hasIntegratedWifi === false) rows.push({ label: 'Wi-Fi tích hợp', value: 'Không tích hợp' });
  if (part.hddCapacityGb) rows.push({ label: 'Dung lượng ổ cứng', value: `${part.hddCapacityGb}GB` });
  if (part.fanSizeMm) rows.push({ label: 'Kích thước quạt', value: `${part.fanSizeMm}mm` });
  if (part.expansionType) {
    rows.push({
      label: 'Loại card mở rộng',
      value: EXPANSION_TYPE_LABELS[part.expansionType] ?? part.expansionType,
    });
  }
  if (part.screenSizeInch) rows.push({ label: 'Kích thước màn hình', value: `${part.screenSizeInch} inch` });
  if (part.resolution) rows.push({ label: 'Độ phân giải', value: part.resolution });
  if (part.refreshRateHz) rows.push({ label: 'Tần số quét', value: `${part.refreshRateHz}Hz` });
  if (part.panelType) rows.push({ label: 'Tấm nền', value: part.panelType });
  if (part.srgbCoverage) rows.push({ label: 'Độ phủ màu sRGB', value: `${part.srgbCoverage}%` });
  if (part.specSource) rows.push({ label: 'Nguồn thông số', value: part.specSource });
  return rows;
}

export function friendlyOrderStatus(
  status:
    | 'PENDING_CONFIRMATION'
    | 'CONFIRMED'
    | 'ASSEMBLING'
    | 'SHIPPING'
    | 'DELIVERED'
    | 'CANCELLED',
): {
  label: string;
  tone: 'info' | 'ok' | 'warn' | 'err';
} {
  if (status === 'CONFIRMED') return { label: 'Đã xác nhận', tone: 'info' };
  if (status === 'ASSEMBLING') return { label: 'Đang chuẩn bị / lắp ráp', tone: 'warn' };
  if (status === 'SHIPPING') return { label: 'Đang giao hàng', tone: 'info' };
  if (status === 'DELIVERED') return { label: 'Đã giao thành công', tone: 'ok' };
  if (status === 'CANCELLED') return { label: 'Đã hủy (đã hoàn kho)', tone: 'err' };
  return { label: 'Đang chờ xác nhận', tone: 'warn' };
}

export function friendlyPaymentStatus(status: 'UNPAID' | 'PAID', method: 'COD' | 'BANK_TRANSFER_SEPAY'): {
  label: string;
  tone: 'ok' | 'warn' | 'info';
} {
  if (status === 'PAID') return { label: 'Đã thanh toán', tone: 'ok' };
  if (method === 'BANK_TRANSFER_SEPAY') return { label: 'Chờ chuyển khoản QR', tone: 'warn' };
  return { label: 'Thanh toán khi nhận hàng', tone: 'info' };
}
