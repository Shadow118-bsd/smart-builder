// Implements: BR-009, FR-008
import { ConflictAppError, ValidationAppError } from '../../../shared/errors/app-error.js';

export type OrderStatusValue =
  | 'PENDING_CONFIRMATION'
  | 'CONFIRMED'
  | 'ASSEMBLING'
  | 'SHIPPING'
  | 'DELIVERED'
  | 'CANCELLED';

export const CANCELLABLE_ORDER_STATUSES: ReadonlySet<OrderStatusValue> = new Set([
  'PENDING_CONFIRMATION',
  'CONFIRMED',
  'ASSEMBLING',
]);

const ALLOWED_ADMIN_TRANSITIONS: Record<OrderStatusValue, ReadonlySet<OrderStatusValue>> = {
  PENDING_CONFIRMATION: new Set(['CONFIRMED', 'CANCELLED']),
  CONFIRMED: new Set(['ASSEMBLING', 'CANCELLED']),
  ASSEMBLING: new Set(['SHIPPING', 'CANCELLED']),
  SHIPPING: new Set(['DELIVERED']),
  DELIVERED: new Set(),
  CANCELLED: new Set(),
};

export function assertValidAdminTransition(from: OrderStatusValue, to: OrderStatusValue): void {
  if (from === to) {
    throw new ConflictAppError('INVALID_TRANSITION', `Đơn hàng hiện đã ở trạng thái ${to}`);
  }
  const allowed = ALLOWED_ADMIN_TRANSITIONS[from];
  if (!allowed || !allowed.has(to)) {
    throw new ConflictAppError(
      'INVALID_TRANSITION',
      `Không thể chuyển trạng thái đơn hàng từ ${from} sang ${to}`,
    );
  }
}

export function assertShippingMetadata(input: {
  carrier?: string;
  trackingCode?: string;
  eta?: string;
}): void {
  if (!input.carrier?.trim() || !input.trackingCode?.trim() || !input.eta?.trim()) {
    throw new ValidationAppError(
      'SHIPPING_INFO_REQUIRED',
      'Khi chuyển sang Đang giao hàng bắt buộc nhập đơn vị vận chuyển, mã vận đơn và ngày dự kiến giao',
    );
  }
}

export function assertCanCancelOrder(current: OrderStatusValue): void {
  if (!CANCELLABLE_ORDER_STATUSES.has(current)) {
    throw new ConflictAppError(
      'ORDER_CANNOT_CANCEL',
      'Chỉ có thể hủy đơn hàng trước khi bàn giao vận chuyển (Chờ xác nhận, Đã xác nhận hoặc Đang lắp ráp)',
    );
  }
}

export function assertCanConfirmDelivery(current: OrderStatusValue): void {
  if (current !== 'SHIPPING') {
    throw new ConflictAppError(
      'INVALID_TRANSITION',
      'Chỉ có thể xác nhận đã nhận hàng khi đơn đang ở trạng thái Đang giao hàng',
    );
  }
}
