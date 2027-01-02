export interface VoucherCalculationResult {
  voucherId: string;
  code: string;
  description: string;
  discountType: 'PERCENT' | 'FIXED_AMOUNT';
  discountValue: number;
  discountVnd: number;
}

export interface VoucherPort {
  validateForOrder(
    code: string,
    subtotalVnd: number,
    userId: string,
  ): Promise<VoucherCalculationResult>;
  reserveVoucherAtomic(
    tx: unknown,
    params: { code: string; subtotalVnd: number; userId: string; orderId: string },
  ): Promise<VoucherCalculationResult>;
  releaseVoucher(tx: unknown, orderId: string): Promise<void>;
}
