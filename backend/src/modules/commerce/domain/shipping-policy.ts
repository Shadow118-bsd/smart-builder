export const FREE_SHIPPING_THRESHOLD_VND = 5_000_000;
export const PROVINCIAL_SHIPPING_FEE_VND = 35_000;

function stripDiacritics(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();
}

const MAJOR_CITY_PATTERN =
  /\b(tp\.?\s*hcm|tphcm|hcm|ho\s*chi\s*minh|sai\s*gon|ha\s*noi|hanoi|q\.?\s*\d{1,2}|quan\s*\d{1,2}|thu\s*duc|binh\s*thanh|tan\s*binh|go\s*vap|phu\s*nhuan|cau\s*giay|dong\s*da|ba\s*dinh|hoan\s*kiem|hai\s*ba\s*trung|thanh\s*xuan)\b/i;

export interface ShippingQuote {
  feeVnd: number;
  isFree: boolean;
  reason: string;
}

export function calculateShippingFee(subtotalVnd: number, shippingAddress: string): ShippingQuote {
  if (subtotalVnd <= 0) {
    return { feeVnd: 0, isFree: true, reason: 'Chưa có sản phẩm được chọn' };
  }
  if (subtotalVnd >= FREE_SHIPPING_THRESHOLD_VND) {
    return {
      feeVnd: 0,
      isFree: true,
      reason: 'Miễn phí giao hàng cho đơn từ 5.000.000 ₫',
    };
  }
  const normalized = stripDiacritics(shippingAddress || '');
  if (MAJOR_CITY_PATTERN.test(normalized)) {
    return {
      feeVnd: 0,
      isFree: true,
      reason: 'Miễn phí giao hàng nội thành TP.HCM & Hà Nội',
    };
  }
  return {
    feeVnd: PROVINCIAL_SHIPPING_FEE_VND,
    isFree: false,
    reason: 'Phí giao hàng tiêu chuẩn ngoại tỉnh (miễn phí từ 5.000.000 ₫)',
  };
}
