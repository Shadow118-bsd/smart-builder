import { ConflictAppError, ValidationAppError } from '../../../shared/errors/app-error.js';
import type { OrderStatusValue } from './order-lifecycle.js';

export type RefundStatusValue = 'NONE' | 'REFUND_PENDING' | 'REFUNDED';
export type RmaTypeValue = 'RETURN_REFUND' | 'WARRANTY';
export type RmaStatusValue = 'REQUESTED' | 'APPROVED' | 'REJECTED' | 'COMPLETED';

const ALLOWED_RMA_TRANSITIONS: Record<RmaStatusValue, ReadonlySet<RmaStatusValue>> = {
  REQUESTED: new Set(['APPROVED', 'REJECTED']),
  APPROVED: new Set(['COMPLETED']),
  REJECTED: new Set(),
  COMPLETED: new Set(),
};

export function resolveRefundStatusOnCancel(paymentStatus: string): RefundStatusValue {
  return paymentStatus === 'PAID' ? 'REFUND_PENDING' : 'NONE';
}

export function assertCanConfirmRefund(params: {
  orderStatus: string;
  paymentStatus: string;
  refundStatus: string;
}): void {
  if (params.orderStatus !== 'CANCELLED') {
    throw new ConflictAppError('REFUND_REQUIRES_CANCELLED', 'Chỉ có thể hoàn tiền cho đơn hàng đã hủy');
  }
  if (params.paymentStatus !== 'PAID') {
    throw new ConflictAppError('ORDER_NOT_PAID', 'Đơn hàng này chưa thanh toán nên không cần hoàn tiền');
  }
  if (params.refundStatus === 'REFUNDED') {
    throw new ConflictAppError('ALREADY_REFUNDED', 'Đơn hàng này đã được xác nhận hoàn tiền trước đó');
  }
  if (params.refundStatus !== 'REFUND_PENDING') {
    throw new ConflictAppError('REFUND_NOT_PENDING', 'Đơn hàng không ở trạng thái chờ hoàn tiền');
  }
}

export function assertCanCreateRma(orderStatus: OrderStatusValue): void {
  if (orderStatus !== 'DELIVERED') {
    throw new ConflictAppError(
      'RMA_REQUIRES_DELIVERED',
      'Chỉ có thể gửi yêu cầu bảo hành hoặc đổi trả sau khi đơn hàng đã giao thành công',
    );
  }
}

export function assertValidRmaTransition(from: RmaStatusValue, to: RmaStatusValue): void {
  if (from === to) {
    throw new ConflictAppError('INVALID_RMA_TRANSITION', 'Yêu cầu bảo hành/đổi trả đã ở trạng thái này');
  }
  const allowed = ALLOWED_RMA_TRANSITIONS[from];
  if (!allowed || !allowed.has(to)) {
    throw new ConflictAppError(
      'INVALID_RMA_TRANSITION',
      `Không thể chuyển trạng thái yêu cầu từ ${from} sang ${to}`,
    );
  }
}

export function assertValidRmaInput(input: { reason: string; description: string }): {
  reason: string;
  description: string;
} {
  const reason = input.reason.trim();
  const description = input.description.trim();
  if (reason.length < 3 || reason.length > 150) {
    throw new ValidationAppError('INVALID_RMA_REASON', 'Lý do yêu cầu cần từ 3 đến 150 ký tự');
  }
  if (description.length < 10 || description.length > 1000) {
    throw new ValidationAppError('INVALID_RMA_DESCRIPTION', 'Mô tả chi tiết tình trạng cần từ 10 đến 1000 ký tự');
  }
  return { reason, description };
}
