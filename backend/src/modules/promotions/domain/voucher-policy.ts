import { ConflictAppError, UnprocessableAppError, ValidationAppError } from '../../../shared/errors/app-error.js';

export interface VoucherDomainEntity {
  id: string;
  code: string;
  description: string;
  discountType: 'PERCENT' | 'FIXED_AMOUNT';
  discountValue: number;
  minOrderVnd: number;
  maxDiscountVnd: number | null;
  usageLimit: number;
  usedCount: number;
  perUserLimit: number;
  startsAt: Date;
  expiresAt: Date | null;
  isActive: boolean;
}

export function normalizeVoucherCode(code: string): string {
  return code.trim().toUpperCase();
}

export function assertValidVoucherConfig(input: {
  code: string;
  discountType: 'PERCENT' | 'FIXED_AMOUNT';
  discountValue: number;
  minOrderVnd: number;
  maxDiscountVnd?: number | null;
  usageLimit: number;
  perUserLimit: number;
  startsAt?: Date;
  expiresAt?: Date | null;
}): void {
  const code = normalizeVoucherCode(input.code);
  if (!/^[A-Z0-9_-]{3,32}$/.test(code)) {
    throw new ValidationAppError(
      'INVALID_VOUCHER_CODE',
      'Mã giảm giá chỉ gồm chữ cái in hoa, chữ số, dấu gạch ngang/dưới (3–32 ký tự)',
    );
  }
  if (input.discountType === 'PERCENT' && (input.discountValue < 1 || input.discountValue > 90)) {
    throw new ValidationAppError('INVALID_DISCOUNT_VALUE', 'Mức giảm theo % phải nằm trong khoảng 1% – 90%');
  }
  if (input.discountType === 'FIXED_AMOUNT' && input.discountValue < 1_000) {
    throw new ValidationAppError('INVALID_DISCOUNT_VALUE', 'Mức giảm cố định tối thiểu là 1.000 ₫');
  }
  if (input.minOrderVnd < 0) {
    throw new ValidationAppError('INVALID_MIN_ORDER', 'Giá trị đơn tối thiểu không được âm');
  }
  if (input.maxDiscountVnd != null && input.maxDiscountVnd < 1_000) {
    throw new ValidationAppError('INVALID_MAX_DISCOUNT', 'Mức giảm tối đa cần tối thiểu 1.000 ₫');
  }
  if (input.usageLimit < 1 || input.perUserLimit < 1) {
    throw new ValidationAppError('INVALID_USAGE_LIMIT', 'Giới hạn lượt sử dụng phải lớn hơn hoặc bằng 1');
  }
  if (input.startsAt && input.expiresAt && input.expiresAt <= input.startsAt) {
    throw new ValidationAppError('INVALID_VOUCHER_DATES', 'Thời gian hết hạn phải lớn hơn thời gian bắt đầu');
  }
}

export function evaluateVoucherEligibility(
  voucher: VoucherDomainEntity,
  params: { subtotalVnd: number; userUsedCount: number; now?: Date },
): { discountVnd: number } {
  const now = params.now ?? new Date();

  if (!voucher.isActive) {
    throw new UnprocessableAppError('VOUCHER_INACTIVE', `Mã giảm giá "${voucher.code}" hiện đã tạm ngưng áp dụng`);
  }
  if (voucher.startsAt > now) {
    throw new UnprocessableAppError('VOUCHER_NOT_STARTED', `Mã giảm giá "${voucher.code}" chưa đến thời gian áp dụng`);
  }
  if (voucher.expiresAt && voucher.expiresAt <= now) {
    throw new UnprocessableAppError('VOUCHER_EXPIRED', `Mã giảm giá "${voucher.code}" đã hết hạn sử dụng`);
  }
  if (voucher.usedCount >= voucher.usageLimit) {
    throw new ConflictAppError('VOUCHER_EXHAUSTED', `Mã giảm giá "${voucher.code}" đã hết lượt sử dụng`);
  }
  if (params.userUsedCount >= voucher.perUserLimit) {
    throw new UnprocessableAppError(
      'VOUCHER_USER_LIMIT_REACHED',
      `Bạn đã sử dụng tối đa số lượt cho phép của mã "${voucher.code}"`,
    );
  }
  if (params.subtotalVnd < voucher.minOrderVnd) {
    throw new UnprocessableAppError(
      'VOUCHER_MIN_ORDER_NOT_MET',
      `Mã "${voucher.code}" áp dụng cho đơn tối thiểu ${voucher.minOrderVnd.toLocaleString('vi-VN')} ₫`,
    );
  }

  let rawDiscount =
    voucher.discountType === 'PERCENT'
      ? Math.round((params.subtotalVnd * voucher.discountValue) / 100)
      : voucher.discountValue;

  if (voucher.discountType === 'PERCENT' && voucher.maxDiscountVnd != null) {
    rawDiscount = Math.min(rawDiscount, voucher.maxDiscountVnd);
  }

  const discountVnd = Math.max(0, Math.min(rawDiscount, params.subtotalVnd));
  return { discountVnd };
}
