import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Eye,
  LogIn,
  MapPin,
  Minus,
  PackageCheck,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Star,
  Tag,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import { apiRequest, ApiClientError } from '../../lib/api-client';
import {
  CATEGORY_SHORT,
  formatVnd,
  friendlyOrderStatus,
  friendlyPaymentStatus,
} from '../../lib/format';
import type {
  CartItemView,
  CartView,
  OrderView,
  UserAddressItem,
  VoucherItem,
  VoucherValidationResult,
} from '../../lib/types';
import { useAppStore } from '../../stores/app-store';
import { StatusPill } from '../../components/StatusPill';
import { PartThumbSm } from '../../components/ProductThumb';
import {
  PrintableDocumentDialog,
  type PrintableDocumentPayload,
} from '../../components/PrintableDocumentDialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

const ORDER_FILTER_TABS = [
  { id: 'ALL', label: 'Tất cả' },
  { id: 'PENDING_CONFIRMATION', label: 'Chờ xác nhận' },
  { id: 'CONFIRMED', label: 'Đã xác nhận' },
  { id: 'ASSEMBLING', label: 'Đang lắp ráp' },
  { id: 'SHIPPING', label: 'Đang giao' },
  { id: 'DELIVERED', label: 'Đã giao' },
  { id: 'CANCELLED', label: 'Đã hủy' },
] as const;

const TRACKING_STEPS = [
  'Đặt hàng',
  'Xác nhận',
  'Lắp ráp & Test',
  'Đang giao',
  'Đã nhận',
];

const CUSTOMER_CANCEL_REASONS = [
  'Muốn thay đổi cấu hình / linh kiện khác',
  'Muốn thay đổi địa chỉ hoặc số điện thoại nhận hàng',
  'Muốn áp dụng thêm / thay đổi mã giảm giá',
  'Muốn đổi phương thức thanh toán (VietQR / COD)',
  'Tìm thấy mức giá hoặc ưu đãi phù hợp hơn',
  'Đổi ý, không còn nhu cầu mua nữa',
] as const;

const OTHER_CANCEL_REASON_VALUE = '__OTHER__';

const VIETQR_TTL_SECONDS = 600;
const FREE_SHIPPING_THRESHOLD_VND = 5_000_000;
const PROVINCIAL_SHIPPING_FEE_VND = 35_000;

function estimateShippingFeeClient(subtotalVnd: number, address: string): {
  feeVnd: number;
  reason: string;
} {
  if (subtotalVnd <= 0) return { feeVnd: 0, reason: '' };
  if (subtotalVnd >= FREE_SHIPPING_THRESHOLD_VND) {
    return { feeVnd: 0, reason: 'Miễn phí cho đơn từ 5.000.000 ₫' };
  }
  const norm = (address || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();
  if (
    /\b(tp\.?\s*hcm|tphcm|hcm|ho\s*chi\s*minh|sai\s*gon|ha\s*noi|hanoi|q\.?\s*\d{1,2}|quan\s*\d{1,2}|thu\s*duc|binh\s*thanh|tan\s*binh|go\s*vap|phu\s*nhuan|cau\s*giay|dong\s*da|ba\s*dinh|hoan\s*kiem|hai\s*ba\s*trung|thanh\s*xuan)\b/i.test(
      norm,
    )
  ) {
    return { feeVnd: 0, reason: 'Miễn phí nội thành TP.HCM & Hà Nội' };
  }
  return { feeVnd: PROVINCIAL_SHIPPING_FEE_VND, reason: 'Phí chuẩn ngoại tỉnh (miễn phí từ 5 triệu)' };
}

function friendlyRmaStatus(status: string): { label: string; tone: 'info' | 'ok' | 'warn' | 'err' } {
  if (status === 'APPROVED') return { label: 'Đã duyệt xử lý', tone: 'info' };
  if (status === 'COMPLETED') return { label: 'Đã hoàn tất', tone: 'ok' };
  if (status === 'REJECTED') return { label: 'Từ chối', tone: 'err' };
  return { label: 'Đang chờ tiếp nhận', tone: 'warn' };
}

function computeVietQrRemainingSeconds(createdAt?: string): number {
  if (!createdAt) return VIETQR_TTL_SECONDS;
  const createdMs = new Date(createdAt).getTime();
  if (!Number.isFinite(createdMs)) return VIETQR_TTL_SECONDS;
  const elapsedSec = Math.floor((Date.now() - createdMs) / 1000);
  return Math.max(0, VIETQR_TTL_SECONDS - Math.max(0, elapsedSec));
}

function getOrderStepIndex(status: string): number {
  switch (status) {
    case 'PENDING_CONFIRMATION':
      return 0;
    case 'CONFIRMED':
      return 1;
    case 'ASSEMBLING':
      return 2;
    case 'SHIPPING':
      return 3;
    case 'DELIVERED':
      return 4;
    default:
      return -1;
  }
}

export function CartCheckoutPage() {
  const queryClient = useQueryClient();
  const {
    user,
    cartTab,
    setCartTab,
    setAuthModalOpen,
    setActivePage,
    setAdminSection,
    setPolicyDialogTopic,
    openStorefrontPart,
    showToast,
  } = useAppStore();

  const [recipientName, setRecipientName] = useState(user?.fullName || '');
  const [shippingAddress, setShippingAddress] = useState(user?.defaultAddress || '');
  const [selectedAddressId, setSelectedAddressId] = useState<string>('');
  const [phone, setPhone] = useState(user?.phone || '');
  const [note, setNote] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'COD' | 'BANK_TRANSFER_SEPAY'>('BANK_TRANSFER_SEPAY');
  const [voucherInput, setVoucherInput] = useState('');
  const [appliedVoucher, setAppliedVoucher] = useState<VoucherValidationResult | null>(null);
  const [voucherError, setVoucherError] = useState<string | null>(null);
  const [acceptedTerms, setAcceptedTerms] = useState(true);
  const [activeQrOrder, setActiveQrOrder] = useState<OrderView | null>(null);
  const [qrCountdown, setQrCountdown] = useState(VIETQR_TTL_SECONDS);
  const [checkingSepay, setCheckingSepay] = useState(false);
  const [expandedBundles, setExpandedBundles] = useState<Record<string, boolean>>({});
  const [uncheckedKeys, setUncheckedKeys] = useState<Record<string, boolean>>({});
  const [orderFilter, setOrderFilter] = useState<string>('ALL');
  const [orderSearch, setOrderSearch] = useState('');
  const [detailOrder, setDetailOrder] = useState<OrderView | null>(null);
  const [printDoc, setPrintDoc] = useState<PrintableDocumentPayload | null>(null);
  const [rmaTargetOrder, setRmaTargetOrder] = useState<OrderView | null>(null);
  const [rmaType, setRmaType] = useState<'WARRANTY' | 'RETURN_REFUND'>('WARRANTY');
  const [rmaReason, setRmaReason] = useState('');
  const [rmaDescription, setRmaDescription] = useState('');
  const [cancelOrderTarget, setCancelOrderTarget] = useState<OrderView | null>(null);
  const [selectedCancelReason, setSelectedCancelReason] = useState('');
  const [customCancelReason, setCustomCancelReason] = useState('');
  const [cancelReasonError, setCancelReasonError] = useState<string | null>(null);
  const checkoutIdempotencyKeyRef = useRef<string | null>(null);

  function openCancelOrderDialog(order: OrderView) {
    setCancelOrderTarget(order);
    setSelectedCancelReason('');
    setCustomCancelReason('');
    setCancelReasonError(null);
  }

  function handleConfirmCancelOrder(e: FormEvent) {
    e.preventDefault();
    if (!cancelOrderTarget) return;
    if (!selectedCancelReason) {
      setCancelReasonError('Vui lòng chọn lý do hủy đơn trước khi xác nhận.');
      return;
    }
    const finalReason =
      selectedCancelReason === OTHER_CANCEL_REASON_VALUE
        ? customCancelReason.trim()
        : selectedCancelReason;
    if (selectedCancelReason === OTHER_CANCEL_REASON_VALUE && finalReason.length < 5) {
      setCancelReasonError('Vui lòng nhập lý do hủy cụ thể (tối thiểu 5 ký tự).');
      return;
    }
    setCancelReasonError(null);
    cancelOrderMutation.mutate({
      orderId: cancelOrderTarget.id,
      reason: finalReason,
    });
  }

  // Confirm AlertDialog states (BR-010)
  const [confirmAction, setConfirmAction] = useState<{
    title: string;
    description: string;
    confirmLabel: string;
    onConfirm: () => void;
  } | null>(null);

  // Sync checkout fields with user's Profile edits
  useEffect(() => {
    if (user?.fullName) setRecipientName(user.fullName);
    if (user?.phone) setPhone(user.phone);
    if (user?.defaultAddress) setShippingAddress(user.defaultAddress);
    if (!user) setActiveQrOrder(null);
  }, [user]);

  useEffect(() => {
    if (!activeQrOrder || activeQrOrder.paymentStatus === 'PAID') return;
    setQrCountdown(computeVietQrRemainingSeconds(activeQrOrder.createdAt));
    const timer = setInterval(() => {
      setQrCountdown(computeVietQrRemainingSeconds(activeQrOrder.createdAt));
    }, 1000);

    // Poll SePay payment status every 5 seconds while VietQR screen is open
    const poller = setInterval(() => {
      apiRequest<OrderView>(`/orders/${activeQrOrder.id}/payment-status`)
        .then((updated) => {
          if (updated.paymentStatus === 'PAID') {
            setActiveQrOrder(null);
            setCartTab('orders');
            void queryClient.invalidateQueries({ queryKey: ['orders'] });
            void queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
            showToast(`Đã nhận thanh toán VietQR cho đơn ${updated.orderCode}!`);
          } else if (updated.orderStatus === 'CANCELLED') {
            setActiveQrOrder(null);
            setCartTab('orders');
            void queryClient.invalidateQueries({ queryKey: ['orders'] });
            void queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
            void queryClient.invalidateQueries({ queryKey: ['catalog'] });
            showToast(`Đơn ${updated.orderCode} đã hết thời gian giữ chỗ và bị hủy tự động.`);
          }
        })
        .catch(() => {
          // Ignore transient polling errors
        });
    }, 5000);

    return () => {
      clearInterval(timer);
      clearInterval(poller);
    };
  }, [activeQrOrder?.id, activeQrOrder?.paymentStatus, activeQrOrder?.createdAt]);

  const cartQuery = useQuery({
    queryKey: ['cart', user?.id ?? 'guest'],
    queryFn: ({ signal }) => apiRequest<CartView>('/cart', { signal }),
  });

  const ordersQuery = useQuery({
    queryKey: ['orders', user?.id],
    queryFn: ({ signal }) => apiRequest<{ items: OrderView[] }>('/orders', { signal }),
    enabled: Boolean(user),
  });

  const addressesQuery = useQuery({
    queryKey: ['user-addresses', user?.id],
    queryFn: ({ signal }) => apiRequest<{ items: UserAddressItem[] }>('/auth/addresses', { signal }),
    enabled: Boolean(user),
    retry: false,
  });

  const publicVouchersQuery = useQuery({
    queryKey: ['public-vouchers'],
    queryFn: ({ signal }) => apiRequest<{ items: VoucherItem[] }>('/vouchers/public', { signal }),
    staleTime: 60_000,
    retry: false,
  });

  const validateVoucherMutation = useMutation({
    mutationFn: ({ code, subtotalVnd }: { code: string; subtotalVnd: number }) =>
      apiRequest<VoucherValidationResult>('/vouchers/validate', {
        method: 'POST',
        body: JSON.stringify({ code: code.trim().toUpperCase(), subtotalVnd }),
      }),
    onSuccess: (res) => {
      setAppliedVoucher(res);
      setVoucherInput(res.code);
      setVoucherError(null);
      showToast(`Đã áp dụng mã ${res.code} (giảm ${formatVnd(res.discountVnd)})`);
    },
    onError: (err) => {
      setAppliedVoucher(null);
      setVoucherError(err instanceof ApiClientError ? err.message : 'Mã giảm giá không hợp lệ');
    },
  });

  const reorderMutation = useMutation({
    mutationFn: (orderId: string) =>
      apiRequest<{ cart: CartView; addedCount: number; skippedItems: Array<{ name: string; reason: string }> }>(
        `/orders/${orderId}/reorder`,
        { method: 'POST' },
      ),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['cart'] });
      setCartTab('cart');
      if (res.skippedItems.length > 0) {
        showToast(
          `Đã thêm ${res.addedCount} sản phẩm vào giỏ (${res.skippedItems.length} món tạm hết hàng đã bỏ qua)`,
        );
      } else {
        showToast(`Đã thêm lại ${res.addedCount} sản phẩm từ đơn cũ vào giỏ hàng`);
      }
    },
    onError: (err) =>
      showToast(err instanceof ApiClientError ? err.message : 'Không thể mua lại đơn hàng này'),
  });

  const createRmaMutation = useMutation({
    mutationFn: ({
      orderId,
      type,
      reason,
      description,
    }: {
      orderId: string;
      type: 'WARRANTY' | 'RETURN_REFUND';
      reason: string;
      description: string;
    }) =>
      apiRequest(`/orders/${orderId}/rma`, {
        method: 'POST',
        body: JSON.stringify({ type, reason, description }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['orders'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-rma'] });
      setRmaTargetOrder(null);
      setRmaReason('');
      setRmaDescription('');
      showToast('Đã gửi yêu cầu bảo hành / đổi trả thành công!');
    },
    onError: (err) =>
      showToast(err instanceof ApiClientError ? err.message : 'Không thể gửi yêu cầu bảo hành/đổi trả'),
  });

  const updateQtyMutation = useMutation({
    mutationFn: ({ itemId, quantity }: { itemId: string; quantity: number }) =>
      apiRequest<CartView>(`/cart/items/${itemId}`, {
        method: 'PATCH',
        body: JSON.stringify({ quantity }),
      }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['cart'] }),
    onError: (err) => showToast(err instanceof ApiClientError ? err.message : 'Không cập nhật được số lượng'),
  });

  const removeMutation = useMutation({
    mutationFn: (itemId: string) => apiRequest(`/cart/items/${itemId}`, { method: 'DELETE' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['cart'] });
      showToast('Đã xóa sản phẩm khỏi giỏ hàng');
    },
  });

  const removeBundleMutation = useMutation({
    mutationFn: (bundleBuildId: string) =>
      apiRequest(`/cart/bundles/${bundleBuildId}`, { method: 'DELETE' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['cart'] });
      showToast('Đã xóa bộ PC đồng bộ khỏi giỏ hàng');
    },
  });

  const checkoutMutation = useMutation({
    mutationFn: (selectedCartItemIds: string[]) => {
      if (!checkoutIdempotencyKeyRef.current) {
        checkoutIdempotencyKeyRef.current = crypto.randomUUID();
      }
      const trimmedRecipient = recipientName.trim();
      const baseNote = note.trim();
      const mergedNote =
        trimmedRecipient && trimmedRecipient !== (user?.fullName ?? '').trim()
          ? `[Người nhận: ${trimmedRecipient}]${baseNote ? ` ${baseNote}` : ''}`
          : baseNote;
      return apiRequest<OrderView>('/orders', {
        method: 'POST',
        headers: { 'Idempotency-Key': checkoutIdempotencyKeyRef.current },
        body: JSON.stringify({
          shippingAddress: shippingAddress.trim(),
          phone: phone.trim(),
          paymentMethod,
          ...(mergedNote ? { note: mergedNote } : {}),
          ...(appliedVoucher ? { voucherCode: appliedVoucher.code } : {}),
          acceptedTerms,
          ...(selectedCartItemIds.length > 0 && selectedCartItemIds.length < items.length
            ? { selectedCartItemIds }
            : {}),
        }),
      });
    },
    onSuccess: (order) => {
      checkoutIdempotencyKeyRef.current = null;
      setAppliedVoucher(null);
      setVoucherInput('');
      setVoucherError(null);
      setUncheckedKeys({});
      void queryClient.invalidateQueries({ queryKey: ['cart'] });
      void queryClient.invalidateQueries({ queryKey: ['orders'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
      if (order.paymentMethod === 'BANK_TRANSFER_SEPAY') {
        setActiveQrOrder(order);
      } else {
        setCartTab('orders');
      }
      showToast(`Đặt đơn ${order.orderCode} thành công!`);
    },
    onError: (err) => {
      // Only reset idempotency key on client/business errors (4xx); keep it on network/5xx retry
      if (
        err instanceof ApiClientError &&
        err.statusCode >= 400 &&
        err.statusCode < 500 &&
        err.code !== 'DUPLICATE_IDEMPOTENCY'
      ) {
        checkoutIdempotencyKeyRef.current = null;
      }
      showToast(err instanceof ApiClientError ? err.message : 'Đặt hàng thất bại');
    },
  });

  const simulatePaidMutation = useMutation({
    mutationFn: (orderId: string) =>
      apiRequest<OrderView>(`/orders/${orderId}/simulate-paid`, { method: 'POST' }),
    onSuccess: () => {
      setActiveQrOrder(null);
      setCartTab('orders');
      void queryClient.invalidateQueries({ queryKey: ['orders'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
      showToast('Đã ghi nhận thanh toán VietQR thành công');
    },
    onError: (err) => {
      showToast(err instanceof ApiClientError ? err.message : 'Không thể xác nhận thanh toán lúc này');
    },
  });

  const cancelOrderMutation = useMutation({
    mutationFn: ({ orderId, reason }: { orderId: string; reason: string }) =>
      apiRequest<OrderView>(`/orders/${orderId}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason }),
      }),
    onSuccess: (cancelled) => {
      void queryClient.invalidateQueries({ queryKey: ['orders'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
      void queryClient.invalidateQueries({ queryKey: ['catalog'] });
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
      setDetailOrder(null);
      setCancelOrderTarget(null);
      setSelectedCancelReason('');
      setCustomCancelReason('');
      setCancelReasonError(null);
      if (activeQrOrder?.id === cancelled.id) {
        setActiveQrOrder(null);
        setCartTab('orders');
      }
      showToast('Đã hủy đơn và hoàn lại tồn kho');
    },
    onError: (err) => {
      const msg = err instanceof ApiClientError ? err.message : 'Không thể hủy đơn hàng này';
      setCancelReasonError(msg);
      showToast(msg);
    },
  });

  const confirmDeliveryMutation = useMutation({
    mutationFn: (orderId: string) =>
      apiRequest<OrderView>(`/orders/${orderId}/confirm-delivery`, { method: 'POST' }),
    onSuccess: (updated) => {
      void queryClient.invalidateQueries({ queryKey: ['orders'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
      setDetailOrder(updated);
      showToast(`Đã xác nhận nhận đơn ${updated.orderCode} thành công!`);
    },
    onError: (err) => {
      showToast(err instanceof ApiClientError ? err.message : 'Không thể xác nhận đã nhận hàng');
    },
  });

  const items = cartQuery.data?.items ?? [];

  const { bundles, singles } = useMemo(() => {
    const bundleMap = new Map<string, CartItemView[]>();
    const loose: CartItemView[] = [];
    for (const item of items) {
      if (item.bundleBuildId) {
        const list = bundleMap.get(item.bundleBuildId) ?? [];
        list.push(item);
        bundleMap.set(item.bundleBuildId, list);
      } else {
        loose.push(item);
      }
    }
    return {
      bundles: Array.from(bundleMap.entries()).map(([bundleId, list]) => ({
        bundleId,
        items: list,
        totalVnd: list.reduce((s, i) => s + i.lineTotalVnd, 0),
      })),
      singles: loose,
    };
  }, [items]);

  const orders = ordersQuery.data?.items ?? [];
  const filteredOrders = useMemo(() => {
    return orders.filter((o) => {
      if (orderFilter !== 'ALL' && o.orderStatus !== orderFilter) return false;
      if (orderSearch.trim()) {
        const q = orderSearch.trim().toLowerCase();
        const matchCode = o.orderCode.toLowerCase().includes(q);
        const matchTracking = (o.trackingCode ?? '').toLowerCase().includes(q);
        const matchItem = o.items.some((i) => i.componentNameSnapshot.toLowerCase().includes(q));
        return matchCode || matchTracking || matchItem;
      }
      return true;
    });
  }, [orders, orderFilter, orderSearch]);

  const currentCheckoutStep = activeQrOrder ? 2 : cartTab === 'orders' ? 3 : items.length > 0 ? 1 : 0;

  const selectedCartItemIds = useMemo(() => {
    const ids: string[] = [];
    for (const b of bundles) {
      if (!uncheckedKeys[`b:${b.bundleId}`]) {
        for (const item of b.items) ids.push(item.id);
      }
    }
    for (const s of singles) {
      if (!uncheckedKeys[`s:${s.id}`]) {
        ids.push(s.id);
      }
    }
    return ids;
  }, [bundles, singles, uncheckedKeys]);

  const selectedIdsSignature = selectedCartItemIds.join(',');
  useEffect(() => {
    checkoutIdempotencyKeyRef.current = null;
  }, [paymentMethod, selectedIdsSignature]);

  function handlePlaceOrder(e: FormEvent) {
    e.preventDefault();
    if (!user) {
      setAuthModalOpen(true);
      showToast('Vui lòng đăng nhập tài khoản trước khi xác nhận đặt hàng');
      return;
    }
    if (items.length === 0 || selectedCartItemIds.length === 0) {
      showToast('Vui lòng chọn ít nhất một sản phẩm trong giỏ để đặt hàng');
      return;
    }
    const trimmedPhone = phone.trim();
    const phoneDigits = trimmedPhone.replace(/\D/g, '').length;
    if (!/^[0-9+\-\s().]{8,20}$/.test(trimmedPhone) || phoneDigits < 8 || phoneDigits > 15) {
      showToast('Số điện thoại nhận hàng chưa hợp lệ (cần 8–15 chữ số)');
      return;
    }
    if (shippingAddress.trim().length < 5) {
      showToast('Địa chỉ giao hàng cần tối thiểu 5 ký tự');
      return;
    }
    if (!acceptedTerms) {
      showToast('Vui lòng đồng ý với Điều khoản mua hàng & Chính sách bảo hành trước khi đặt đơn');
      return;
    }
    checkoutMutation.mutate(selectedCartItemIds);
  }

  const savedAddresses = addressesQuery.data?.items ?? [];
  const publicVouchers = publicVouchersQuery.data?.items ?? [];

  // Auto-select default saved address into the single Address combobox (no placeholder row)
  useEffect(() => {
    if (savedAddresses.length === 0) {
      if (selectedAddressId && selectedAddressId !== '__custom__') {
        setSelectedAddressId('');
      }
      return;
    }
    if (selectedAddressId === '__custom__') return;
    const stillValid = savedAddresses.find((a) => a.id === selectedAddressId);
    if (stillValid) return;
    const preferred = savedAddresses.find((a) => a.isDefault) ?? savedAddresses[0]!;
    setSelectedAddressId(preferred.id);
    setRecipientName(preferred.recipientName);
    setPhone(preferred.phone);
    setShippingAddress(preferred.address);
  }, [savedAddresses, selectedAddressId]);

  const mins = String(Math.floor(qrCountdown / 60)).padStart(2, '0');
  const secs = String(qrCountdown % 60).padStart(2, '0');
  const timerPct = Math.max(0, Math.min(100, (qrCountdown / VIETQR_TTL_SECONDS) * 100));

  const selectableKeys = [
    ...bundles.map((b) => `b:${b.bundleId}`),
    ...singles.map((s) => `s:${s.id}`),
  ];
  const allChecked =
    selectableKeys.length > 0 && selectableKeys.every((k) => !uncheckedKeys[k]);
  const selectedTotalVnd =
    bundles
      .filter((b) => !uncheckedKeys[`b:${b.bundleId}`])
      .reduce((sum, b) => sum + b.totalVnd, 0) +
    singles
      .filter((s) => !uncheckedKeys[`s:${s.id}`])
      .reduce((sum, s) => sum + s.lineTotalVnd, 0);
  const selectedLineCount =
    bundles
      .filter((b) => !uncheckedKeys[`b:${b.bundleId}`])
      .reduce((sum, b) => sum + b.items.length, 0) +
    singles
      .filter((s) => !uncheckedKeys[`s:${s.id}`])
      .reduce((sum, s) => sum + s.quantity, 0);

  const shippingQuote = useMemo(
    () => estimateShippingFeeClient(selectedTotalVnd, shippingAddress),
    [selectedTotalVnd, shippingAddress],
  );
  const effectiveDiscountVnd = appliedVoucher
    ? Math.min(appliedVoucher.discountVnd, selectedTotalVnd)
    : 0;
  const finalPayableVnd = Math.max(0, selectedTotalVnd - effectiveDiscountVnd + shippingQuote.feeVnd);

  // Clear applied voucher if cart subtotal drops below previous discount
  useEffect(() => {
    if (appliedVoucher && selectedTotalVnd === 0) {
      setAppliedVoucher(null);
    }
  }, [selectedTotalVnd, appliedVoucher]);

  function toggleAllChecked(checked: boolean) {
    if (checked) {
      setUncheckedKeys({});
    } else {
      const next: Record<string, boolean> = {};
      for (const k of selectableKeys) next[k] = true;
      setUncheckedKeys(next);
    }
  }

  function copyText(label: string, val: string) {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(val);
    }
    showToast(`Đã sao chép ${label}: ${val}`);
  }

  return (
    <div className="mx-auto flex max-w-[1440px] flex-col gap-6 px-6 py-7 lg:px-10">
      {/* Minimalist Underline Tabs (Matches MinimalCartOrdersScreen 1:1 — removed 4-circle stepper) */}
      <div className="flex items-center gap-6 border-b border-border pb-4 text-[14px]">
        <button
          type="button"
          onClick={() => {
            setActiveQrOrder(null);
            setCartTab('cart');
          }}
          className={`border-0 bg-transparent p-0 font-semibold transition-colors ${
            cartTab === 'cart' && !activeQrOrder
              ? 'text-foreground'
              : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          Giỏ hàng hiện tại ({items.reduce((s, i) => s + i.quantity, 0)})
        </button>
        <button
          type="button"
          onClick={() => {
            setActiveQrOrder(null);
            setCartTab('orders');
          }}
          className={`border-0 bg-transparent p-0 font-semibold transition-colors ${
            cartTab === 'orders' && !activeQrOrder
              ? 'text-foreground'
              : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          Đơn hàng của tôi ({orders.length})
        </button>
      </div>

      {/* Dedicated VietQR 10:00 Payment Screen */}
      {activeQrOrder ? (
        <div className="mx-auto w-full max-w-3xl overflow-hidden rounded-2xl border border-border bg-card">
          {/* Depleting Timer Progress Bar (.vietqr-timer-track) */}
          <div className="h-1 w-full bg-secondary">
            <div
              className="h-full bg-primary transition-[width] duration-700 ease-linear"
              style={{ width: `${timerPct}%` }}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 px-6 py-4">
            <div>
              <h2 className="m-0 text-[17px] font-semibold text-foreground">
                Thanh toán chuyển khoản VietQR
              </h2>
              <p className="mt-0.5 mb-0 text-[12.5px] text-muted-foreground">
                Mã đơn <span className="mono font-semibold text-foreground">{activeQrOrder.orderCode}</span> · Kho đã tạm giữ linh kiện cho bạn trong 10 phút
              </p>
            </div>
            <span
              className={`mono inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-semibold ${
                qrCountdown > 0
                  ? 'bg-[var(--warn-soft)] text-[var(--warn)]'
                  : 'bg-[var(--err-soft)] text-[var(--err)]'
              }`}
            >
              <Clock size={13} />
              <span>{qrCountdown > 0 ? `Giữ chỗ ${mins}:${secs}` : 'Hết thời gian giữ chỗ'}</span>
            </span>
          </div>

          <div className="grid grid-cols-1 items-center gap-6 p-6 md:grid-cols-[230px_minmax(0,1fr)]">
            <div className="rounded-[12px] border border-black/10 bg-white p-3.5 text-center text-[#111]">
              {activeQrOrder.vietQrUrl ? (
                <img
                  src={activeQrOrder.vietQrUrl}
                  alt="Mã thanh toán VietQR"
                  className="mx-auto h-48 w-48 object-contain"
                />
              ) : (
                <QrCode size={144} className="mx-auto text-neutral-900" />
              )}
              <div className="mt-2 text-[11px] font-medium text-neutral-600">
                Quét bằng App Ngân hàng bất kỳ
              </div>
            </div>

            <div className="flex flex-col gap-4">
              {(() => {
                const bank = activeQrOrder.sepayBankInfo;
                const bankRows: Array<{
                  label: string;
                  value: string;
                  copyVal: string;
                  mono?: boolean;
                  accent?: boolean;
                }> = [
                  {
                    label: 'Ngân hàng thụ hưởng',
                    value: bank?.bankCode || 'MBBank',
                    copyVal: bank?.bankCode || 'MBBank',
                  },
                  {
                    label: 'Số tài khoản',
                    value: bank?.accountNumber || 'Chưa cấu hình SEPAY_ACCOUNT_NUMBER',
                    copyVal: bank?.accountNumber || '',
                    mono: Boolean(bank?.accountNumber),
                  },
                  ...(bank?.accountName
                    ? [
                        {
                          label: 'Chủ tài khoản',
                          value: bank.accountName,
                          copyVal: bank.accountName,
                        },
                      ]
                    : []),
                  {
                    label: 'Số tiền chính xác',
                    value: formatVnd(activeQrOrder.totalAmountVnd),
                    copyVal: String(activeQrOrder.totalAmountVnd),
                    mono: true,
                    accent: true,
                  },
                  {
                    label: 'Nội dung chuyển khoản',
                    value: activeQrOrder.orderCode,
                    copyVal: activeQrOrder.orderCode,
                    mono: true,
                  },
                ];
                return (
                  <div className="divide-y divide-border/70 border-y border-border/70 text-[13px]">
                    {bankRows.map((row) => (
                      <div key={row.label} className="flex items-center justify-between gap-3 py-2.5">
                        <span className="text-muted-foreground">{row.label}</span>
                        <div className="flex items-center gap-2">
                          <span
                            className={`${row.mono ? 'mono' : ''} ${
                              row.accent
                                ? 'text-[15px] font-bold text-foreground'
                                : 'font-semibold text-foreground'
                            }`}
                          >
                            {row.value}
                          </span>
                          {row.copyVal && (
                            <button
                              type="button"
                              onClick={() => copyText(row.label, row.copyVal)}
                              className="inline-flex h-6 items-center gap-1 rounded-[6px] border border-border bg-secondary px-2 text-[11px] font-medium text-foreground transition-colors hover:border-primary"
                            >
                              <Copy size={11} />
                              <span>Sao chép</span>
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                );
              })()}

              <div className="flex items-center gap-2.5 rounded-xl bg-secondary px-3.5 py-2.5 text-[12px] text-[var(--fg-2)]">
                <span className="inline-block h-2 w-2 shrink-0 animate-pulse rounded-full bg-[var(--ok)]" />
                <span>Đang lắng nghe thông báo từ SePay (tự động kiểm tra mỗi 5 giây)...</span>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <Button
                  type="button"
                  variant={activeQrOrder.sepayBankInfo?.configured ? 'default' : 'outline'}
                  disabled={checkingSepay}
                  className="rounded-full"
                  onClick={async () => {
                    setCheckingSepay(true);
                    try {
                      const updated = await apiRequest<OrderView>(
                        `/orders/${activeQrOrder.id}/payment-status`,
                      );
                      if (updated.paymentStatus === 'PAID') {
                        setActiveQrOrder(null);
                        setCartTab('orders');
                        void queryClient.invalidateQueries({ queryKey: ['orders'] });
                        showToast(`Đã nhận thanh toán VietQR cho đơn ${updated.orderCode}!`);
                      } else if (updated.orderStatus === 'CANCELLED') {
                        setActiveQrOrder(null);
                        setCartTab('orders');
                        void queryClient.invalidateQueries({ queryKey: ['orders'] });
                        void queryClient.invalidateQueries({ queryKey: ['catalog'] });
                        showToast(`Đơn ${updated.orderCode} đã hết thời gian giữ chỗ và bị hủy tự động.`);
                      } else {
                        showToast('Chưa ghi nhận giao dịch mới từ SePay, vui lòng thử lại sau vài giây.');
                      }
                    } catch {
                      showToast('Không thể kiểm tra trạng thái thanh toán lúc này.');
                    } finally {
                      setCheckingSepay(false);
                    }
                  }}
                >
                  <RotateCcw size={14} className={checkingSepay ? 'animate-spin' : ''} />
                  <span>{checkingSepay ? 'Đang kiểm tra...' : 'Kiểm tra thanh toán ngay'}</span>
                </Button>

                {!activeQrOrder.sepayBankInfo?.configured && (
                  <Button
                    type="button"
                    disabled={simulatePaidMutation.isPending}
                    onClick={() => simulatePaidMutation.mutate(activeQrOrder.id)}
                    className="flex-1 rounded-full font-semibold"
                  >
                    <CheckCircle2 size={15} />
                    <span>Xác nhận đã chuyển khoản (Giả lập Dev)</span>
                  </Button>
                )}

                <Button
                  type="button"
                  variant="outline"
                  className="rounded-full"
                  onClick={() => openCancelOrderDialog(activeQrOrder)}
                >
                  <ArrowLeft size={14} />
                  <span>Hủy phiên QR</span>
                </Button>
              </div>
            </div>
          </div>
        </div>
      ) : cartTab === 'cart' ? (
        /* CART & CHECKOUT VIEW (.cart-grid) */
        items.length === 0 ? (
          <div className="mx-auto max-w-xl rounded-[14px] bg-card p-12 text-center">
            <ShoppingBag size={28} className="mx-auto mb-3 text-muted-foreground" />
            <h2 className="m-0 text-base font-semibold text-foreground">Giỏ hàng của bạn đang trống</h2>
            <p className="mt-1 mb-5 text-[13px] text-muted-foreground">
              Chọn linh kiện lẻ ở Gian hàng hoặc nhận bộ cấu hình tối ưu từ Tư vấn cấu hình.
            </p>
            <div className="flex flex-wrap justify-center gap-2.5">
              <Button type="button" className="rounded-full" onClick={() => setActivePage('storefront')}>
                Khám phá Gian hàng
              </Button>
              <Button type="button" variant="outline" className="rounded-full" onClick={() => setActivePage('configurator')}>
                Mở Tư vấn cấu hình
              </Button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-12">
            {/* Left 7/12: Flat Hairline Cart List */}
            <div className="overflow-hidden lg:col-span-7">
              <div className="flex items-center justify-between gap-3 border-b border-border/70 px-[18px] py-3.5 text-[13px]">
                <label className="inline-flex cursor-pointer items-center gap-2.5 font-medium text-foreground">
                  <input
                    type="checkbox"
                    checked={allChecked}
                    onChange={(e) => toggleAllChecked(e.target.checked)}
                    className="h-4 w-4 rounded accent-primary"
                  />
                  <span>
                    Chọn tất cả ({items.reduce((s, i) => s + i.quantity, 0)} sản phẩm)
                  </span>
                </label>
                <span className="mono text-[12px] text-muted-foreground">
                  Đang chọn {selectedLineCount} món
                </span>
              </div>

              <div className="divide-y divide-border/70">
                {bundles.map((bundle, idx) => {
                  const expanded = Boolean(expandedBundles[bundle.bundleId]);
                  const key = `b:${bundle.bundleId}`;
                  const checked = !uncheckedKeys[key];
                  return (
                    <div
                      key={bundle.bundleId}
                      className={`px-[18px] py-4 transition-opacity ${!checked ? 'opacity-55' : ''}`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-start gap-3">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              setUncheckedKeys((prev) => ({
                                ...prev,
                                [key]: !e.target.checked,
                              }))
                            }
                            aria-label={`Chọn Bộ PC đồng bộ #${idx + 1}`}
                            className="mt-1 h-4 w-4 shrink-0 rounded accent-primary"
                          />
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="rounded-[6px] bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent-text)]">
                                Bộ PC đồng bộ #{idx + 1}
                              </span>
                              <span className="text-[12px] text-muted-foreground">
                                {bundle.items.length} linh kiện
                              </span>
                            </div>
                            <div className="mono mt-1.5 text-[16px] font-bold text-[var(--accent-text)]">
                              {formatVnd(bundle.totalVnd)}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedBundles((prev) => ({
                                ...prev,
                                [bundle.bundleId]: !prev[bundle.bundleId],
                              }))
                            }
                            className="inline-flex h-8 items-center gap-1 rounded-full border border-input bg-transparent px-3 text-[12px] font-medium text-foreground transition-colors hover:bg-secondary"
                          >
                            {expanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                            <span>{expanded ? 'Thu gọn' : 'Xem linh kiện'}</span>
                          </button>

                          <button
                            type="button"
                            aria-label={`Xóa Bộ PC đồng bộ #${idx + 1}`}
                            onClick={() =>
                              setConfirmAction({
                                title: 'Xóa cả Bộ PC đồng bộ khỏi giỏ hàng?',
                                description: `Toàn bộ ${bundle.items.length} linh kiện trong bộ này sẽ bị gỡ khỏi giỏ hàng.`,
                                confirmLabel: 'Xác nhận xóa bộ PC',
                                onConfirm: () => {
                                  removeBundleMutation.mutate(bundle.bundleId);
                                  setConfirmAction(null);
                                },
                              })
                            }
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-transparent bg-transparent text-muted-foreground transition-colors hover:border-[var(--err)]/30 hover:bg-[var(--err-soft)] hover:text-[var(--err)]"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>

                      {expanded && (
                        <div className="mt-3 ml-7 space-y-2 rounded-xl bg-secondary/50 p-3">
                          {bundle.items.map((item) => (
                            <div
                              key={item.id}
                              className="flex items-center justify-between gap-2 text-xs"
                            >
                              <div className="flex min-w-0 items-center gap-2">
                                {item.component && (
                                  <PartThumbSm
                                    category={item.component.category}
                                    imageUrl={item.component.imageUrl}
                                    alt={item.component.name}
                                  />
                                )}
                                <div className="min-w-0">
                                  <span className="font-semibold text-[var(--accent-text)]">
                                    {item.component ? CATEGORY_SHORT[item.component.category] : ''}:{' '}
                                  </span>
                                  <span className="truncate text-foreground">
                                    {item.component?.name ?? item.componentId}
                                  </span>
                                  {item.quantity > 1 && (
                                    <span className="mono ml-1.5 inline-flex items-center rounded bg-card px-1.5 py-0.5 text-[10.5px] font-semibold text-foreground">
                                      ×{item.quantity}
                                    </span>
                                  )}
                                </div>
                              </div>
                              <span className="mono shrink-0 text-muted-foreground">
                                {formatVnd(item.lineTotalVnd)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}

                {singles.map((item) => {
                  const key = `s:${item.id}`;
                  const checked = !uncheckedKeys[key];
                  return (
                    <div
                      key={item.id}
                      className={`flex flex-wrap items-center justify-between gap-3 px-[18px] py-4 transition-opacity ${
                        !checked ? 'opacity-55' : ''
                      }`}
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-3">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            setUncheckedKeys((prev) => ({
                              ...prev,
                              [key]: !e.target.checked,
                            }))
                          }
                          aria-label={`Chọn ${item.component?.name ?? 'sản phẩm'}`}
                          className="h-4 w-4 shrink-0 rounded accent-primary"
                        />
                        {item.component && (
                          <PartThumbSm
                            category={item.component.category}
                            imageUrl={item.component.imageUrl}
                            alt={item.component.name}
                          />
                        )}
                        <div className="min-w-0">
                          <div className="truncate text-[13px] font-semibold text-foreground">
                            {item.component?.name ?? item.componentId}
                          </div>
                          <div className="mono text-[11.5px] text-muted-foreground">
                            {formatVnd(item.currentPriceVnd)} / món
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-3">
                        <div className="inline-flex h-[30px] items-center rounded-full border border-input bg-secondary px-1">
                          <button
                            type="button"
                            aria-label="Giảm số lượng"
                            onClick={() => {
                              if (item.quantity <= 1) {
                                setConfirmAction({
                                  title: 'Xóa sản phẩm khỏi giỏ hàng?',
                                  description: `Gỡ "${item.component?.name ?? 'sản phẩm'}" khỏi giỏ hàng của bạn?`,
                                  confirmLabel: 'Xác nhận xóa',
                                  onConfirm: () => {
                                    removeMutation.mutate(item.id);
                                    setConfirmAction(null);
                                  },
                                });
                              } else {
                                updateQtyMutation.mutate({ itemId: item.id, quantity: item.quantity - 1 });
                              }
                            }}
                            className="grid h-6 w-6 place-items-center rounded-full border-0 bg-transparent text-foreground hover:bg-card"
                          >
                            <Minus size={12} />
                          </button>
                          <span className="mono min-w-[26px] text-center text-[12.5px] font-semibold">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            aria-label="Tăng số lượng"
                            onClick={() =>
                              updateQtyMutation.mutate({ itemId: item.id, quantity: item.quantity + 1 })
                            }
                            className="grid h-6 w-6 place-items-center rounded-full border-0 bg-transparent text-foreground hover:bg-card"
                          >
                            <Plus size={12} />
                          </button>
                        </div>

                        <span className="mono min-w-[92px] text-right text-[13px] font-semibold text-foreground">
                          {formatVnd(item.lineTotalVnd)}
                        </span>

                        <button
                          type="button"
                          aria-label={`Xóa ${item.component?.name ?? 'sản phẩm'}`}
                          onClick={() =>
                            setConfirmAction({
                              title: 'Xóa sản phẩm khỏi giỏ hàng?',
                              description: `Gỡ "${item.component?.name ?? 'sản phẩm'}" khỏi giỏ hàng của bạn?`,
                              confirmLabel: 'Xác nhận xóa',
                              onConfirm: () => {
                                removeMutation.mutate(item.id);
                                setConfirmAction(null);
                              },
                            })
                          }
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-transparent bg-transparent text-muted-foreground transition-colors hover:border-[var(--err)]/30 hover:bg-[var(--err-soft)] hover:text-[var(--err)]"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Right 5/12 Sticky Checkout Surface */}
            <form
              onSubmit={handlePlaceOrder}
              className="flex flex-col gap-4 rounded-2xl bg-secondary p-6 lg:sticky lg:top-20 lg:col-span-5"
            >
              <div className="flex items-center justify-between border-b border-border/70 pb-3">
                <h2 className="m-0 text-[15px] font-semibold text-foreground">
                  Tóm tắt &amp; Thanh toán
                </h2>
                <span className="rounded-full bg-[var(--ok-soft)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--ok)]">
                  Miễn phí lắp ráp
                </span>
              </div>

              <div className="space-y-2 text-[12.5px]">
                <div className="flex justify-between text-muted-foreground">
                  <span>Tạm tính ({selectedLineCount} món)</span>
                  <span className="mono text-foreground">{formatVnd(selectedTotalVnd)}</span>
                </div>
                {effectiveDiscountVnd > 0 && appliedVoucher && (
                  <div className="flex justify-between text-[var(--ok)]">
                    <span>Mã giảm giá ({appliedVoucher.code})</span>
                    <span className="mono font-medium">-{formatVnd(effectiveDiscountVnd)}</span>
                  </div>
                )}
                <div className="flex justify-between text-muted-foreground">
                  <span>Phí lắp ráp &amp; giao hàng</span>
                  <span className={shippingQuote.feeVnd === 0 ? 'font-medium text-[var(--ok)]' : 'mono text-foreground'}>
                    {shippingQuote.feeVnd === 0 ? 'Miễn phí' : formatVnd(shippingQuote.feeVnd)}
                  </span>
                </div>
                {shippingQuote.reason && (
                  <div className="text-[11px] text-muted-foreground">{shippingQuote.reason}</div>
                )}
                <div className="flex items-baseline justify-between border-t border-border/70 pt-2.5 text-[14px] font-semibold">
                  <span className="text-foreground">Tổng thanh toán</span>
                  <span className="mono text-[20px] font-bold text-[var(--accent-text)]">
                    {formatVnd(finalPayableVnd)}
                  </span>
                </div>
              </div>

              {/* Voucher Input & Quick Suggestions */}
              <div className="space-y-1.5 border-y border-border/70 py-3">
                <label className="field-label !flex items-center gap-1.5" htmlFor="chk-voucher">
                  <Tag size={12} aria-hidden="true" />
                  <span>Mã giảm giá (tùy chọn)</span>
                </label>
                <div className="flex gap-2">
                  <Input
                    id="chk-voucher"
                    value={voucherInput}
                    onChange={(e) => {
                      setVoucherInput(e.target.value.toUpperCase());
                      setVoucherError(null);
                    }}
                    placeholder="VD: SPC500K, WELCOME5"
                    className="code-mono h-8 flex-1 bg-background text-[12.5px]"
                  />
                  {appliedVoucher ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setAppliedVoucher(null);
                        setVoucherInput('');
                        setVoucherError(null);
                      }}
                      className="h-8 rounded-full px-3 text-[12px]"
                    >
                      <X size={12} />
                      <span>Bỏ mã</span>
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={!voucherInput.trim() || validateVoucherMutation.isPending || selectedTotalVnd <= 0}
                      onClick={() => {
                        if (!user) {
                          setAuthModalOpen(true);
                          showToast('Vui lòng đăng nhập để áp dụng mã giảm giá');
                          return;
                        }
                        validateVoucherMutation.mutate({
                          code: voucherInput,
                          subtotalVnd: selectedTotalVnd,
                        });
                      }}
                      className="h-8 rounded-full px-3 text-[12px]"
                    >
                      {validateVoucherMutation.isPending ? 'Kiểm tra...' : 'Áp dụng'}
                    </Button>
                  )}
                </div>
                {voucherError && (
                  <div role="alert" className="text-[11.5px] text-[var(--err)]">
                    {voucherError}
                  </div>
                )}
                {!appliedVoucher && publicVouchers.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {publicVouchers.slice(0, 3).map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => {
                          setVoucherInput(v.code);
                          if (user && selectedTotalVnd > 0) {
                            validateVoucherMutation.mutate({
                              code: v.code,
                              subtotalVnd: selectedTotalVnd,
                            });
                          }
                        }}
                        title={v.description}
                        className="code-mono rounded-full border border-border bg-background px-2.5 py-0.5 text-[10.5px] font-medium text-foreground transition-colors hover:border-primary"
                      >
                        {v.code}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-2.5">
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div>
                    <label className="field-label" htmlFor="chk-recipient">
                      Họ tên người nhận
                    </label>
                    <Input
                      id="chk-recipient"
                      value={recipientName}
                      onChange={(e) => setRecipientName(e.target.value)}
                      placeholder="Họ và tên người nhận"
                      required
                      className="h-9 bg-background text-[13px]"
                    />
                  </div>
                  <div>
                    <label className="field-label" htmlFor="chk-phone">
                      Số điện thoại nhận hàng
                    </label>
                    <Input
                      id="chk-phone"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      required
                      className="h-9 bg-background text-[13px]"
                    />
                  </div>
                </div>
                <div>
                  <label className="field-label !flex items-center gap-1.5" htmlFor="chk-address">
                    <MapPin size={12} aria-hidden="true" />
                    <span>Địa chỉ giao hàng</span>
                  </label>
                  {savedAddresses.length > 0 ? (
                    <div className="space-y-2">
                      <select
                        id="chk-address"
                        value={selectedAddressId || savedAddresses[0]!.id}
                        onChange={(e) => {
                          const nextVal = e.target.value;
                          setSelectedAddressId(nextVal);
                          if (nextVal === '__custom__') {
                            setShippingAddress('');
                            return;
                          }
                          const found = savedAddresses.find((a) => a.id === nextVal);
                          if (found) {
                            setRecipientName(found.recipientName);
                            setPhone(found.phone);
                            setShippingAddress(found.address);
                          }
                        }}
                        className="h-9 w-full rounded-md border border-input bg-background px-3 text-[13px] text-foreground outline-none"
                      >
                        {savedAddresses.map((addr) => (
                          <option key={addr.id} value={addr.id}>
                            {addr.label} — {addr.address}
                          </option>
                        ))}
                        <option value="__custom__">+ Nhập địa chỉ giao hàng khác...</option>
                      </select>
                      {selectedAddressId === '__custom__' && (
                        <Input
                          id="chk-address-custom"
                          aria-label="Nhập địa chỉ giao hàng mới"
                          value={shippingAddress}
                          onChange={(e) => setShippingAddress(e.target.value)}
                          placeholder="Số nhà, đường, phường/xã, quận/huyện, tỉnh/thành"
                          required
                          className="h-9 bg-background text-[13px]"
                        />
                      )}
                    </div>
                  ) : (
                    <Input
                      id="chk-address"
                      value={shippingAddress}
                      onChange={(e) => setShippingAddress(e.target.value)}
                      placeholder="Số nhà, đường, phường/xã, quận/huyện, tỉnh/thành"
                      required
                      className="h-9 bg-background text-[13px]"
                    />
                  )}
                </div>
                <div>
                  <label className="field-label" htmlFor="chk-note">
                    Ghi chú đơn hàng (tùy chọn)
                  </label>
                  <Input
                    id="chk-note"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="VD: Cài sẵn Windows, giao giờ hành chính"
                    className="h-9 bg-background text-[13px]"
                  />
                </div>
              </div>

              {/* Compact 2-Column Payment Method Selector (.u443-ls) */}
              <div>
                <div className="field-label">Phương thức thanh toán</div>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    {
                      id: 'BANK_TRANSFER_SEPAY' as const,
                      badge: 'QR',
                      title: 'VietQR',
                      sub: 'Giữ kho 10 phút',
                    },
                    {
                      id: 'COD' as const,
                      badge: 'COD',
                      title: 'Nhận hàng',
                      sub: 'Kiểm tra trả tiền',
                    },
                  ].map((m) => {
                    const active = paymentMethod === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setPaymentMethod(m.id)}
                        className={`flex items-center gap-2 rounded-[10px] border p-2.5 text-left transition-all ${
                          active
                            ? 'border-primary bg-secondary ring-2 ring-[var(--accent-soft)]'
                            : 'border-border bg-secondary/50 hover:border-input'
                        }`}
                      >
                        <span
                          className={`grid h-4 w-4 shrink-0 place-items-center rounded-full border transition-colors ${
                            active
                              ? 'border-primary bg-primary'
                              : 'border-input bg-transparent'
                          }`}
                        >
                          {active && <span className="h-1.5 w-1.5 rounded-full bg-primary-foreground" />}
                        </span>
                        <div className="min-w-0">
                          <div className="text-[12.5px] font-semibold text-foreground">
                            {m.badge} · {m.title}
                          </div>
                          <div className="truncate text-[11px] text-muted-foreground">{m.sub}</div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <label className="flex cursor-pointer items-start gap-2 text-[11.5px] leading-relaxed text-[var(--fg-2)]">
                <input
                  type="checkbox"
                  checked={acceptedTerms}
                  onChange={(e) => setAcceptedTerms(e.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0 rounded accent-primary"
                />
                <span>
                  Tôi đồng ý với{' '}
                  <button
                    type="button"
                    onClick={() => setPolicyDialogTopic('privacy')}
                    className="border-0 bg-transparent p-0 font-semibold text-foreground underline underline-offset-2"
                  >
                    Điều khoản mua hàng
                  </button>
                  ,{' '}
                  <button
                    type="button"
                    onClick={() => setPolicyDialogTopic('warranty')}
                    className="border-0 bg-transparent p-0 font-semibold text-foreground underline underline-offset-2"
                  >
                    Chính sách bảo hành
                  </button>{' '}
                  và{' '}
                  <button
                    type="button"
                    onClick={() => setPolicyDialogTopic('returns')}
                    className="border-0 bg-transparent p-0 font-semibold text-foreground underline underline-offset-2"
                  >
                    Chính sách đổi trả / hoàn tiền
                  </button>
                  .
                </span>
              </label>

              {!user ? (
                <Button
                  type="button"
                  className="h-10 w-full rounded-full font-semibold"
                  onClick={() => setAuthModalOpen(true)}
                >
                  <LogIn size={15} />
                  <span>Đăng nhập để xác nhận đặt đơn</span>
                </Button>
              ) : (
                <Button
                  type="submit"
                  className="h-10 w-full rounded-full font-semibold"
                  disabled={checkoutMutation.isPending || selectedCartItemIds.length === 0}
                >
                  {paymentMethod === 'BANK_TRANSFER_SEPAY' ? (
                    <QrCode size={15} />
                  ) : (
                    <PackageCheck size={15} />
                  )}
                  <span>
                    {checkoutMutation.isPending
                      ? 'Đang tạo đơn...'
                      : paymentMethod === 'BANK_TRANSFER_SEPAY'
                        ? 'Tiếp tục thanh toán VietQR (10:00) →'
                        : 'Xác nhận đặt đơn COD →'}
                  </span>
                </Button>
              )}

              {/* Trust Highlights (.cart-trust-list) */}
              <div className="flex flex-col gap-1.5 border-t border-border/70 pt-3 text-[11.5px] text-muted-foreground">
                <div className="flex items-center gap-2">
                  <ShieldCheck size={13} className="shrink-0 text-[var(--ok)]" />
                  <span>Linh kiện chính hãng 100%, bảo hành theo seri nhà phân phối</span>
                </div>
                <div className="flex items-center gap-2">
                  <Truck size={13} className="shrink-0 text-[var(--accent-text)]" />
                  <span>Kiểm tra tương thích &amp; test ổn định nhiệt độ trước khi bàn giao</span>
                </div>
              </div>
            </form>
          </div>
        )
      ) : /* MY ORDERS & 6-STATUS TRACKING VIEW */
      !user ? (
        <div className="mx-auto max-w-xl rounded-[14px] bg-card p-10 text-center">
          <h2 className="m-0 text-base font-semibold text-foreground">
            Đăng nhập để theo dõi đơn hàng của bạn
          </h2>
          <p className="mt-1 mb-5 text-[13px] text-muted-foreground">
            Xem tiến độ lắp ráp, kiểm thử, mã vận đơn và lịch sử giao hàng chi tiết.
          </p>
          <Button type="button" className="rounded-full" onClick={() => setAuthModalOpen(true)}>
            <LogIn size={15} />
            <span>Đăng nhập ngay</span>
          </Button>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {user.role === 'ADMIN' && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-secondary/60 px-4 py-2.5 text-[12.5px] text-muted-foreground">
              <span>
                Đang hiển thị <strong className="text-foreground">đơn hàng cá nhân</strong> do tài khoản của bạn tự đặt. Để quản lý toàn bộ đơn của khách hàng, vào mục Quản trị.
              </span>
              <button
                type="button"
                onClick={() => {
                  setAdminSection('orders');
                  setActivePage('admin');
                }}
                className="inline-flex h-7 items-center gap-1 rounded-full border border-input bg-card px-3 text-[12px] font-medium text-foreground transition-colors hover:border-primary"
              >
                <span>Mở Quản trị → Đơn hàng</span>
              </button>
            </div>
          )}

          {/* Borderless Search & 6-Status Filter Pills */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto">
              {ORDER_FILTER_TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setOrderFilter(t.id)}
                  className={`h-[30px] shrink-0 rounded-full px-3.5 text-[12px] font-medium transition-colors ${
                    orderFilter === t.id
                      ? 'bg-primary font-semibold text-primary-foreground'
                      : 'border border-input bg-card text-foreground hover:border-primary'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-72">
              <Search
                size={14}
                className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                value={orderSearch}
                onChange={(e) => setOrderSearch(e.target.value)}
                placeholder="Tìm mã đơn hoặc tên linh kiện..."
                className="h-[34px] rounded-full border-input bg-card pl-9 text-[12.5px]"
              />
            </div>
          </div>

          {filteredOrders.length === 0 ? (
            <div className="rounded-[14px] bg-card p-10 text-center text-[13px] text-muted-foreground">
              {orders.length === 0
                ? 'Bạn chưa có đơn hàng cá nhân nào.'
                : 'Chưa có đơn hàng nào khớp bộ lọc hiện tại.'}
            </div>
          ) : (
            <div className="flex flex-col gap-3.5">
              {filteredOrders.map((order) => {
                const st = friendlyOrderStatus(order.orderStatus);
                const pay = friendlyPaymentStatus(order.paymentStatus, order.paymentMethod);
                const stepIdx = getOrderStepIndex(order.orderStatus);
                const canCancel =
                  order.orderStatus === 'PENDING_CONFIRMATION' ||
                  order.orderStatus === 'CONFIRMED' ||
                  order.orderStatus === 'ASSEMBLING';
                const canConfirmDelivery = order.orderStatus === 'SHIPPING';
                const canResumeVietQr =
                  order.paymentMethod === 'BANK_TRANSFER_SEPAY' &&
                  order.paymentStatus === 'UNPAID' &&
                  order.orderStatus === 'PENDING_CONFIRMATION';

                return (
                  <div key={order.id} className="rounded-[14px] bg-card p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="mono text-[14px] font-bold text-foreground">
                          {order.orderCode}
                        </span>
                        <StatusPill tone={st.tone} label={st.label} />
                        <StatusPill tone={pay.tone} label={pay.label} />
                        {order.refundStatus === 'REFUND_PENDING' && (
                          <StatusPill tone="warn" label="Chờ hoàn tiền" />
                        )}
                        {order.refundStatus === 'REFUNDED' && (
                          <StatusPill tone="ok" label="Đã hoàn tiền" />
                        )}
                      </div>
                      <span className="mono text-[16px] font-bold text-[var(--accent-text)]">
                        {formatVnd(order.totalAmountVnd)}
                      </span>
                    </div>

                    {/* 5-Step Progress Stepper */}
                    {stepIdx >= 0 && (
                      <div className="mt-4 grid grid-cols-5 gap-2 text-center text-[11px]">
                        {TRACKING_STEPS.map((label, i) => {
                          const active = i <= stepIdx;
                          return (
                            <div key={label} className="flex flex-col items-center gap-1.5">
                              <div
                                className={`h-2 w-full rounded-full ${
                                  active ? 'bg-primary' : 'bg-[var(--bar-track)]'
                                }`}
                              />
                              <span
                                className={
                                  active ? 'font-medium text-foreground' : 'text-muted-foreground'
                                }
                              >
                                {label}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Shipping tracking strip when carrier/trackingCode available */}
                    {(order.carrier || order.trackingCode) && (
                      <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-secondary/55 px-3 py-2 text-[12px] text-muted-foreground">
                        <Truck size={13} className="shrink-0 text-[var(--accent-text)]" />
                        <span>
                          ĐVVC: <strong className="text-foreground">{order.carrier ?? 'Đang cập nhật'}</strong>
                        </span>
                        {order.trackingCode && (
                          <span className="inline-flex items-center gap-1.5">
                            · Mã vận đơn:{' '}
                            <strong className="mono text-foreground">{order.trackingCode}</strong>
                            <button
                              type="button"
                              onClick={() => copyText('mã vận đơn', order.trackingCode!)}
                              className="inline-flex items-center rounded border border-border px-1.5 py-0.5 text-[11px] text-foreground hover:border-primary"
                            >
                              <Copy size={11} />
                            </button>
                          </span>
                        )}
                        {order.eta && (
                          <span>
                            · Dự kiến giao: <strong className="text-foreground">{order.eta}</strong>
                          </span>
                        )}
                      </div>
                    )}

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-[12.5px]">
                      <div className="text-muted-foreground">
                        {order.items.length} sản phẩm · Giao tới{' '}
                        <span className="text-foreground">{order.shippingAddress}</span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {canResumeVietQr && (
                          <button
                            type="button"
                            onClick={() => setActiveQrOrder(order)}
                            className="inline-flex h-8 items-center gap-1.5 rounded-full bg-primary px-3 text-[12px] font-semibold text-primary-foreground transition-opacity hover:opacity-90"
                          >
                            <QrCode size={13} />
                            <span>Thanh toán VietQR</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setDetailOrder(order)}
                          className="inline-flex h-8 items-center gap-1.5 rounded-full border border-input bg-transparent px-3 text-[12px] font-medium text-foreground transition-colors hover:border-primary hover:bg-secondary"
                        >
                          <Eye size={13} />
                          <span>Theo dõi &amp; Chi tiết</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setPrintDoc({ kind: 'invoice', order })}
                          className="inline-flex h-8 items-center gap-1.5 rounded-full border border-input bg-transparent px-3 text-[12px] font-medium text-foreground transition-colors hover:border-primary hover:bg-secondary"
                        >
                          <Printer size={13} />
                          <span>Hóa đơn</span>
                        </button>
                        {(order.orderStatus === 'DELIVERED' || order.orderStatus === 'CANCELLED') && (
                          <button
                            type="button"
                            disabled={reorderMutation.isPending}
                            onClick={() => reorderMutation.mutate(order.id)}
                            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-input bg-transparent px-3 text-[12px] font-medium text-foreground transition-colors hover:border-primary hover:bg-secondary"
                          >
                            <RefreshCw size={12} />
                            <span>Mua lại</span>
                          </button>
                        )}
                        {order.orderStatus === 'DELIVERED' && (
                          <button
                            type="button"
                            onClick={() => {
                              setRmaTargetOrder(order);
                              setRmaType('WARRANTY');
                              setRmaReason('');
                              setRmaDescription('');
                            }}
                            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-input bg-transparent px-3 text-[12px] font-medium text-foreground transition-colors hover:border-primary hover:bg-secondary"
                          >
                            <ShieldAlert size={13} />
                            <span>Bảo hành / Đổi trả</span>
                          </button>
                        )}
                        {canConfirmDelivery && (
                          <button
                            type="button"
                            disabled={confirmDeliveryMutation.isPending}
                            onClick={() =>
                              setConfirmAction({
                                title: `Xác nhận đã nhận đơn ${order.orderCode}?`,
                                description:
                                  'Xác nhận bạn đã kiểm tra và nhận đầy đủ linh kiện. Đơn hàng sẽ chuyển sang trạng thái Đã giao.',
                                confirmLabel: 'Đã nhận được hàng',
                                onConfirm: () => {
                                  confirmDeliveryMutation.mutate(order.id);
                                  setConfirmAction(null);
                                },
                              })
                            }
                            className="inline-flex h-8 items-center gap-1.5 rounded-full bg-primary px-3 text-[12px] font-semibold text-primary-foreground transition-opacity hover:opacity-90"
                          >
                            <Check size={13} />
                            <span>Đã nhận được hàng</span>
                          </button>
                        )}
                        {canCancel && (
                          <button
                            type="button"
                            onClick={() => openCancelOrderDialog(order)}
                            className="inline-flex h-8 items-center rounded-full border border-[var(--err)]/40 bg-transparent px-3 text-[12px] font-medium text-[var(--err)] transition-colors hover:bg-[var(--err-soft)]"
                          >
                            Hủy đơn
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Order Tracking Detail Dialog */}
      <Dialog open={Boolean(detailOrder)} onOpenChange={(o) => !o && setDetailOrder(null)}>
        <DialogContent className="max-h-[88vh] overflow-y-auto border-border bg-card text-card-foreground sm:max-w-[560px]">
          {detailOrder && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <span>Chi tiết đơn hàng</span>
                  <span className="mono text-[var(--accent-text)]">{detailOrder.orderCode}</span>
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground">
                  Đặt lúc {new Date(detailOrder.createdAt).toLocaleString('vi-VN')} · Giao tới{' '}
                  {detailOrder.shippingAddress} ({detailOrder.phone})
                </DialogDescription>
              </DialogHeader>

              <div className="mt-2 space-y-2 rounded-xl border border-border bg-secondary/40 p-3.5 text-xs">
                {detailOrder.items.map((item) => (
                  <div key={item.id} className="flex items-center justify-between gap-2">
                    <span className="text-foreground">
                      {item.componentNameSnapshot} ×{item.quantity}
                    </span>
                    <div className="flex items-center gap-2">
                      {detailOrder.orderStatus === 'DELIVERED' && (
                        <button
                          type="button"
                          onClick={() => {
                            setDetailOrder(null);
                            openStorefrontPart(item.componentId);
                          }}
                          className="inline-flex items-center gap-1 rounded-full border border-border bg-background px-2 py-0.5 text-[11px] font-medium text-foreground hover:border-primary"
                        >
                          <Star size={10} className="text-[var(--warn)]" />
                          <span>Đánh giá</span>
                        </button>
                      )}
                      <span className="mono font-medium text-foreground">
                        {formatVnd(item.unitPriceVnd * item.quantity)}
                      </span>
                    </div>
                  </div>
                ))}
                {(detailOrder.discountVnd ?? 0) > 0 && (
                  <div className="flex justify-between text-[var(--ok)]">
                    <span>Giảm giá {detailOrder.voucherCode ? `(${detailOrder.voucherCode})` : ''}</span>
                    <span className="mono">-{formatVnd(detailOrder.discountVnd ?? 0)}</span>
                  </div>
                )}
                {(detailOrder.shippingFeeVnd ?? 0) > 0 && (
                  <div className="flex justify-between text-muted-foreground">
                    <span>Phí vận chuyển</span>
                    <span className="mono">{formatVnd(detailOrder.shippingFeeVnd ?? 0)}</span>
                  </div>
                )}
                <div className="flex justify-between border-t border-border pt-2 text-sm font-semibold">
                  <span>Tổng cộng</span>
                  <span className="mono text-[var(--accent-text)]">
                    {formatVnd(detailOrder.totalAmountVnd)}
                  </span>
                </div>
              </div>

              {detailOrder.refundStatus && detailOrder.refundStatus !== 'NONE' && (
                <div className="mt-3 rounded-xl border border-border bg-secondary/40 p-3 text-xs">
                  <div className="font-semibold text-foreground">
                    Hoàn tiền VietQR:{' '}
                    {detailOrder.refundStatus === 'REFUNDED' ? 'Đã hoàn tiền' : 'Đang chờ kế toán hoàn tiền'}
                  </div>
                  {detailOrder.refundNote && (
                    <div className="mt-1 text-muted-foreground">Ghi chú: {detailOrder.refundNote}</div>
                  )}
                </div>
              )}

              {detailOrder.returnRequests && detailOrder.returnRequests.length > 0 && (
                <div className="mt-3 rounded-xl border border-border bg-secondary/40 p-3 text-xs">
                  <div className="mb-2 font-semibold text-foreground">Yêu cầu Bảo hành / Đổi trả</div>
                  <div className="space-y-2">
                    {detailOrder.returnRequests.map((rma) => {
                      const rs = friendlyRmaStatus(rma.status);
                      return (
                        <div key={rma.id} className="border-b border-border/60 pb-2 last:border-b-0 last:pb-0">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium text-foreground">
                              {rma.type === 'WARRANTY' ? 'Bảo hành' : 'Đổi trả / Hoàn tiền'} — {rma.reason}
                            </span>
                            <StatusPill tone={rs.tone} label={rs.label} />
                          </div>
                          <div className="mt-0.5 text-muted-foreground">{rma.description}</div>
                          {rma.adminNote && (
                            <div className="mt-0.5 text-foreground">Phản hồi CSKH: {rma.adminNote}</div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {(detailOrder.carrier || detailOrder.trackingCode) && (
                <div className="mt-3 rounded-xl border border-border bg-secondary/40 p-3 text-xs">
                  <div className="font-semibold text-foreground">Thông tin vận chuyển</div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-muted-foreground">
                    <span>
                      Đơn vị: <strong className="text-foreground">{detailOrder.carrier ?? '—'}</strong>
                    </span>
                    {detailOrder.trackingCode && (
                      <span className="inline-flex items-center gap-1">
                        Mã vận đơn: <strong className="mono text-foreground">{detailOrder.trackingCode}</strong>
                      </span>
                    )}
                    {detailOrder.eta && (
                      <span>
                        Dự kiến: <strong className="text-foreground">{detailOrder.eta}</strong>
                      </span>
                    )}
                  </div>
                </div>
              )}

              {detailOrder.statusHistories && detailOrder.statusHistories.length > 0 && (
                <div className="mt-3 rounded-xl border border-border bg-secondary/40 p-3.5 text-xs">
                  <div className="mb-2.5 font-semibold text-foreground">Nhật ký tiến độ đơn hàng</div>
                  <ol className="m-0 flex list-none flex-col gap-2.5 border-l border-border pl-3.5">
                    {detailOrder.statusHistories.map((h) => {
                      const info = friendlyOrderStatus(h.toStatus);
                      return (
                        <li key={h.id} className="relative">
                          <span className="absolute top-1 -left-[19px] h-2 w-2 rounded-full bg-primary" />
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold text-foreground">{info.label}</span>
                            <span className="text-[11px] text-muted-foreground">
                              {new Date(h.createdAt).toLocaleString('vi-VN')}
                            </span>
                          </div>
                          {h.note && <div className="mt-0.5 text-muted-foreground">{h.note}</div>}
                        </li>
                      );
                    })}
                  </ol>
                </div>
              )}

              <DialogFooter className="mt-3 flex-wrap gap-2">
                {(detailOrder.orderStatus === 'PENDING_CONFIRMATION' ||
                  detailOrder.orderStatus === 'CONFIRMED' ||
                  detailOrder.orderStatus === 'ASSEMBLING') && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="mr-auto border-[var(--err)]/40 text-[var(--err)] hover:bg-[var(--err-soft)]"
                    onClick={() => openCancelOrderDialog(detailOrder)}
                  >
                    Hủy đơn
                  </Button>
                )}
                {detailOrder.paymentMethod === 'BANK_TRANSFER_SEPAY' &&
                  detailOrder.paymentStatus === 'UNPAID' &&
                  detailOrder.orderStatus === 'PENDING_CONFIRMATION' && (
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => {
                        setActiveQrOrder(detailOrder);
                        setDetailOrder(null);
                      }}
                    >
                      <QrCode size={13} />
                      <span>Thanh toán VietQR</span>
                    </Button>
                  )}
                {detailOrder.orderStatus === 'SHIPPING' && (
                  <Button
                    type="button"
                    size="sm"
                    disabled={confirmDeliveryMutation.isPending}
                    onClick={() =>
                      setConfirmAction({
                        title: `Xác nhận đã nhận đơn ${detailOrder.orderCode}?`,
                        description:
                          'Xác nhận bạn đã kiểm tra và nhận đầy đủ linh kiện. Đơn hàng sẽ chuyển sang trạng thái Đã giao.',
                        confirmLabel: 'Đã nhận được hàng',
                        onConfirm: () => {
                          confirmDeliveryMutation.mutate(detailOrder.id);
                          setConfirmAction(null);
                        },
                      })
                    }
                  >
                    <Check size={13} />
                    <span>Đã nhận được hàng</span>
                  </Button>
                )}
                <Button type="button" size="sm" variant="outline" onClick={() => setDetailOrder(null)}>
                  Đóng
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* RMA / Warranty Request Dialog */}
      <Dialog open={Boolean(rmaTargetOrder)} onOpenChange={(o) => !o && setRmaTargetOrder(null)}>
        <DialogContent className="border-border bg-card text-card-foreground sm:max-w-[480px]">
          {rmaTargetOrder && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                createRmaMutation.mutate({
                  orderId: rmaTargetOrder.id,
                  type: rmaType,
                  reason: rmaReason,
                  description: rmaDescription,
                });
              }}
              className="space-y-3"
            >
              <DialogHeader>
                <DialogTitle>
                  Yêu cầu Bảo hành / Đổi trả — {rmaTargetOrder.orderCode}
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground">
                  Mô tả chi tiết tình trạng sản phẩm để kỹ thuật viên hỗ trợ nhanh nhất.
                </DialogDescription>
              </DialogHeader>

              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    ['WARRANTY', 'Bảo hành linh kiện'],
                    ['RETURN_REFUND', 'Đổi trả / Hoàn tiền'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setRmaType(id)}
                    className={`h-9 rounded-lg border text-[12.5px] font-medium transition-colors ${
                      rmaType === id
                        ? 'border-primary bg-secondary text-foreground ring-1 ring-primary'
                        : 'border-border bg-transparent text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div>
                <label className="field-label" htmlFor="rma-reason">
                  Lý do yêu cầu
                </label>
                <Input
                  id="rma-reason"
                  value={rmaReason}
                  onChange={(e) => setRmaReason(e.target.value)}
                  placeholder="VD: Quạt card đồ họa kêu to / Linh kiện không lên hình"
                  required
                  minLength={3}
                  className="bg-background text-[13px]"
                />
              </div>

              <div>
                <label className="field-label" htmlFor="rma-desc">
                  Mô tả chi tiết (tối thiểu 10 ký tự)
                </label>
                <Textarea
                  id="rma-desc"
                  value={rmaDescription}
                  onChange={(e) => setRmaDescription(e.target.value)}
                  placeholder="Ghi rõ tên linh kiện, biểu hiện lỗi và thời điểm phát sinh..."
                  rows={3}
                  required
                  minLength={10}
                  className="bg-background text-[13px]"
                />
              </div>

              <DialogFooter className="gap-2">
                <Button type="button" variant="outline" onClick={() => setRmaTargetOrder(null)}>
                  Hủy
                </Button>
                <Button type="submit" disabled={createRmaMutation.isPending}>
                  {createRmaMutation.isPending ? 'Đang gửi...' : 'Gửi yêu cầu'}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Customer Cancel Order Reason Dialog (Shopee/TikTok-style preset reasons + mandatory custom input) */}
      <Dialog
        open={Boolean(cancelOrderTarget)}
        onOpenChange={(open) => {
          if (!open && !cancelOrderMutation.isPending) {
            setCancelOrderTarget(null);
            setCancelReasonError(null);
          }
        }}
      >
        <DialogContent
          role="alertdialog"
          className="max-h-[88vh] overflow-y-auto border-border bg-card text-card-foreground sm:max-w-[480px]"
        >
          {cancelOrderTarget && (
            <form onSubmit={handleConfirmCancelOrder} className="space-y-3.5">
              <DialogHeader>
                <DialogTitle>Chọn lý do hủy đơn {cancelOrderTarget.orderCode}</DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground">
                  {cancelOrderTarget.paymentStatus === 'PAID'
                    ? 'Đơn hàng đã thanh toán VietQR. Sau khi hủy, tồn kho sẽ hoàn trả tự động và bộ phận CSKH sẽ liên hệ hoàn tiền theo giao dịch gốc.'
                    : 'Vui lòng chọn lý do hủy đơn (bắt buộc). Tồn kho linh kiện và mã giảm giá sẽ được hoàn trả tự động.'}
                </DialogDescription>
              </DialogHeader>

              <fieldset className="m-0 space-y-1.5 border-0 p-0">
                <legend className="sr-only">Lý do hủy đơn hàng</legend>
                {CUSTOMER_CANCEL_REASONS.map((reasonText) => {
                  const checked = selectedCancelReason === reasonText;
                  return (
                    <label
                      key={reasonText}
                      className={`flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-[12.5px] transition-colors ${
                        checked
                          ? 'border-primary bg-secondary font-medium text-foreground'
                          : 'border-border bg-transparent text-[var(--fg-2)] hover:border-input hover:bg-secondary/40'
                      }`}
                    >
                      <input
                        type="radio"
                        name="customer-cancel-reason"
                        value={reasonText}
                        checked={checked}
                        onChange={() => {
                          setSelectedCancelReason(reasonText);
                          setCancelReasonError(null);
                        }}
                        className="h-3.5 w-3.5 shrink-0 accent-primary"
                      />
                      <span>{reasonText}</span>
                    </label>
                  );
                })}

                <label
                  className={`flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-[12.5px] transition-colors ${
                    selectedCancelReason === OTHER_CANCEL_REASON_VALUE
                      ? 'border-primary bg-secondary font-medium text-foreground'
                      : 'border-border bg-transparent text-[var(--fg-2)] hover:border-input hover:bg-secondary/40'
                  }`}
                >
                  <input
                    type="radio"
                    name="customer-cancel-reason"
                    value={OTHER_CANCEL_REASON_VALUE}
                    checked={selectedCancelReason === OTHER_CANCEL_REASON_VALUE}
                    onChange={() => {
                      setSelectedCancelReason(OTHER_CANCEL_REASON_VALUE);
                      setCancelReasonError(null);
                    }}
                    className="h-3.5 w-3.5 shrink-0 accent-primary"
                  />
                  <span>Lý do khác</span>
                </label>
              </fieldset>

              {selectedCancelReason === OTHER_CANCEL_REASON_VALUE && (
                <div>
                  <label className="field-label" htmlFor="cust-cancel-other">
                    Nhập lý do hủy đơn (bắt buộc)
                  </label>
                  <Textarea
                    id="cust-cancel-other"
                    value={customCancelReason}
                    onChange={(e) => {
                      setCustomCancelReason(e.target.value);
                      setCancelReasonError(null);
                    }}
                    placeholder="VD: Cần đặt lại với cấu hình mạnh hơn cho công việc..."
                    rows={2}
                    maxLength={300}
                    className="bg-background text-[12.5px]"
                  />
                </div>
              )}

              {cancelReasonError && (
                <div
                  role="alert"
                  className="rounded-lg bg-[var(--err-soft)] px-3 py-2 text-[12px] text-[var(--err)]"
                >
                  {cancelReasonError}
                </div>
              )}

              <DialogFooter className="mt-2 gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={cancelOrderMutation.isPending}
                  onClick={() => {
                    setCancelOrderTarget(null);
                    setCancelReasonError(null);
                  }}
                >
                  Quay lại
                </Button>
                <Button
                  type="submit"
                  variant="destructive"
                  disabled={cancelOrderMutation.isPending}
                >
                  {cancelOrderMutation.isPending ? 'Đang hủy đơn...' : 'Xác nhận hủy đơn'}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <PrintableDocumentDialog document={printDoc} onClose={() => setPrintDoc(null)} />

      {/* Shared Confirm AlertDialog (BR-010) */}
      <Dialog open={Boolean(confirmAction)} onOpenChange={(o) => !o && setConfirmAction(null)}>
        <DialogContent
          role="alertdialog"
          className="border-border bg-card text-card-foreground sm:max-w-[420px]"
        >
          <DialogHeader>
            <DialogTitle>{confirmAction?.title}</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              {confirmAction?.description}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="mt-2 gap-2">
            <Button type="button" variant="outline" onClick={() => setConfirmAction(null)}>
              Quay lại
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => confirmAction?.onConfirm()}
            >
              {confirmAction?.confirmLabel}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
