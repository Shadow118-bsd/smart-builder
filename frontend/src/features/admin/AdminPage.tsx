import { useMemo, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowRight,
  Download,
  Wand2,
  Plus,
  Printer,
  Search,
  Pencil,
  Eye,
  EyeOff,
  ShieldAlert,
  CheckCircle2,
  Upload,
  RotateCcw,
  Truck,
  XCircle,
  Wrench,
} from 'lucide-react';
import { apiRequest, ApiClientError } from '../../lib/api-client';
import { downloadCsvFile } from '../../lib/csv-export';
import {
  CATEGORY_SHORT,
  defaultImageUrlForCategory,
  formatVnd,
  friendlyOrderStatus,
  friendlyPaymentStatus,
  getSlotGroup,
  TIER_LABELS,
} from '../../lib/format';
import type { ComponentCategory, ComponentItem, OrderView, SlotGroup } from '../../lib/types';
import { useAppStore } from '../../stores/app-store';
import { StatusPill } from '../../components/StatusPill';
import { PartThumbSm } from '../../components/ProductThumb';
import {
  PrintableDocumentDialog,
  type PrintableDocumentPayload,
} from '../../components/PrintableDocumentDialog';
import { AdminWorkloadsSection } from './AdminWorkloadsSection';
import { AdminUsersSection } from './AdminUsersSection';
import { AdminVouchersSection } from './AdminVouchersSection';
import { AdminTransactionsSection } from './AdminTransactionsSection';
import { AdminAuditLogsSection } from './AdminAuditLogsSection';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

const SELECT_CLS =
  'h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm text-foreground outline-none transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50';

const CATEGORY_GROUPS: Array<{ tier: SlotGroup; categories: ComponentCategory[] }> = [
  {
    tier: 'CORE',
    categories: ['CPU', 'MAINBOARD', 'RAM', 'GPU', 'PSU', 'CASE', 'COOLER', 'SSD'],
  },
  {
    tier: 'EXPANSION',
    categories: ['HDD', 'CASE_FAN', 'EXPANSION_CARD'],
  },
  {
    tier: 'PERIPHERAL',
    categories: ['MONITOR', 'KEYBOARD', 'MOUSE', 'AUDIO'],
  },
];

function formatNumericInput(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  const trimmed = digits.replace(/^0+(?=\d)/, '');
  return trimmed.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

function parseNumericInput(formatted: string): number {
  const digits = formatted.replace(/\D/g, '');
  return digits ? Number(digits) : Number.NaN;
}

const SHIPPING_CARRIERS = [
  'GHTK Express',
  'Giao Hàng Nhanh (GHN)',
  'Viettel Post',
  'J&T Express',
] as const;

function canAdminCancelOrder(status: OrderView['orderStatus']): boolean {
  return (
    status === 'PENDING_CONFIRMATION' ||
    status === 'CONFIRMED' ||
    status === 'ASSEMBLING'
  );
}

const ORDER_STATUS_TABS = [
  { id: 'ALL', label: 'Tất cả' },
  { id: 'PENDING_CONFIRMATION', label: 'Chờ duyệt' },
  { id: 'CONFIRMED', label: 'Đã xác nhận' },
  { id: 'ASSEMBLING', label: 'Đang lắp ráp' },
  { id: 'SHIPPING', label: 'Đang giao' },
  { id: 'DELIVERED', label: 'Đã giao' },
  { id: 'CANCELLED', label: 'Đã hủy' },
] as const;

const ORDER_STEP_LABELS = ['Đặt hàng', 'Xác nhận', 'Lắp ráp', 'Đang giao', 'Đã giao'];

function orderStepIndex(status: string): number {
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

function formatDateInput(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseDateInput(raw: string): Date | null {
  const trimmed = raw.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return null;
  const [yStr, mStr, dStr] = trimmed.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) {
    return null;
  }
  return dt;
}

function shiftDays(date: Date, delta: number): Date {
  const next = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  next.setDate(next.getDate() + delta);
  return next;
}

function formatShortViDate(date: Date): string {
  const d = String(date.getDate()).padStart(2, '0');
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${d}/${m}`;
}

function formatFullViDate(date: Date): string {
  const d = String(date.getDate()).padStart(2, '0');
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${d}/${m}/${date.getFullYear()}`;
}

const MAX_CHART_DAYS = 90;

interface RevenueSeriesResult {
  error: string | null;
  labels: string[];
  bundles: number[];
  singles: number[];
  totalVnd: number;
  orderCount: number;
  summary: string;
}

function buildRevenueSeries(
  orders: OrderView[],
  fromStr: string,
  toStr: string,
): RevenueSeriesResult {
  const emptyBase = { labels: [], bundles: [], singles: [], totalVnd: 0, orderCount: 0, summary: '' };
  if (!fromStr.trim() || !toStr.trim()) {
    return { ...emptyBase, error: 'Vui lòng chọn đầy đủ Từ ngày và Đến ngày để xem biểu đồ.' };
  }
  const fromDate = parseDateInput(fromStr);
  const toDate = parseDateInput(toStr);
  if (!fromDate || !toDate) {
    return { ...emptyBase, error: 'Định dạng ngày không hợp lệ. Vui lòng chọn lại ngày trên lịch.' };
  }
  if (fromDate.getTime() > toDate.getTime()) {
    return {
      ...emptyBase,
      error: 'Ngày bắt đầu không được lớn hơn ngày kết thúc. Vui lòng chọn lại khoảng ngày hợp lệ.',
    };
  }
  const dayCount = Math.round((toDate.getTime() - fromDate.getTime()) / 86_400_000) + 1;
  if (dayCount > MAX_CHART_DAYS) {
    return {
      ...emptyBase,
      error: `Khoảng thời gian tối đa là ${MAX_CHART_DAYS} ngày (hiện đang chọn ${dayCount} ngày). Vui lòng thu hẹp khoảng ngày.`,
    };
  }

  const dayKeys: string[] = [];
  const labels: string[] = [];
  const bundleByDay = new Map<string, number>();
  const singleByDay = new Map<string, number>();

  for (let i = 0; i < dayCount; i++) {
    const cur = shiftDays(fromDate, i);
    const key = formatDateInput(cur);
    dayKeys.push(key);
    labels.push(formatShortViDate(cur));
    bundleByDay.set(key, 0);
    singleByDay.set(key, 0);
  }

  let totalVnd = 0;
  let bundleTotalVnd = 0;
  let orderCount = 0;

  for (const ord of orders) {
    if (ord.orderStatus === 'CANCELLED') continue;
    const created = new Date(ord.createdAt);
    if (Number.isNaN(created.getTime())) continue;
    const key = formatDateInput(created);
    if (!bundleByDay.has(key)) continue;

    orderCount += 1;
    totalVnd += ord.totalAmountVnd;
    if (ord.items.length >= 6) {
      bundleTotalVnd += ord.totalAmountVnd;
      bundleByDay.set(key, (bundleByDay.get(key) ?? 0) + ord.totalAmountVnd / 1_000_000);
    } else {
      singleByDay.set(key, (singleByDay.get(key) ?? 0) + ord.totalAmountVnd / 1_000_000);
    }
  }

  const bundles = dayKeys.map((k) => Number((bundleByDay.get(k) ?? 0).toFixed(2)));
  const singles = dayKeys.map((k) => Number((singleByDay.get(k) ?? 0).toFixed(2)));
  const bundlePct = totalVnd > 0 ? Math.round((bundleTotalVnd / totalVnd) * 100) : 0;

  return {
    error: null,
    labels,
    bundles,
    singles,
    totalVnd,
    orderCount,
    summary:
      orderCount > 0
        ? `Từ ${formatFullViDate(fromDate)} đến ${formatFullViDate(toDate)}: ${formatVnd(totalVnd)} · ${orderCount} đơn hiệu lực (${bundlePct}% từ Bộ PC đồng bộ)`
        : `Từ ${formatFullViDate(fromDate)} đến ${formatFullViDate(toDate)}: 0 ₫ · Chưa có đơn hàng hiệu lực trong khoảng ngày này`,
  };
}

function RevenueAreaChart({
  labels,
  bundles,
  singles,
}: {
  labels: readonly string[];
  bundles: readonly number[];
  singles: readonly number[];
}) {
  const width = 640;
  const height = 180;
  const padX = 28;
  const padY = 18;
  const rawMax = Math.max(0, ...bundles, ...singles);
  const maxVal = rawMax > 0 ? rawMax * 1.15 : 1;

  const toPoints = (vals: readonly number[]) =>
    vals.map((v, i) => {
      const x =
        vals.length <= 1
          ? width / 2
          : padX + (i * (width - padX * 2)) / (vals.length - 1);
      const y = height - padY - (v / maxVal) * (height - padY * 2);
      return { x, y, v };
    });

  const bundlePts = toPoints(bundles);
  const singlePts = toPoints(singles);
  const linePath = (pts: Array<{ x: number; y: number }>) =>
    pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const areaPath = (pts: Array<{ x: number; y: number }>) => {
    if (pts.length === 0) return '';
    const first = pts[0]!;
    const last = pts[pts.length - 1]!;
    return `${linePath(pts)} L ${last.x.toFixed(1)} ${(height - padY).toFixed(1)} L ${first.x.toFixed(1)} ${(height - padY).toFixed(1)} Z`;
  };
  const labelStep = Math.max(1, Math.ceil(labels.length / 8));

  return (
    <div className="w-full overflow-x-auto">
      <svg viewBox={`0 0 ${width} ${height + 24}`} className="h-[195px] w-full" role="img" aria-label="Biểu đồ dòng doanh thu">
        <defs>
          <linearGradient id="spcRevFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--primary)" stopOpacity="0.28" />
            <stop offset="100%" stopColor="var(--primary)" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {/* Subtle Horizontal Hairlines */}
        {[0.25, 0.5, 0.75, 1].map((r) => {
          const y = height - padY - r * (height - padY * 2);
          return (
            <line
              key={r}
              x1={padX}
              x2={width - padX}
              y1={y}
              y2={y}
              stroke="var(--border)"
              strokeDasharray="3 4"
            />
          );
        })}

        {/* Bundle Revenue Smooth Area */}
        {bundlePts.length > 1 && (
          <>
            <path d={areaPath(bundlePts)} fill="url(#spcRevFill)" />
            <path d={linePath(bundlePts)} fill="none" stroke="var(--primary)" strokeWidth="2.2" />
          </>
        )}

        {/* Single Components Line */}
        {singlePts.length > 1 && (
          <path
            d={linePath(singlePts)}
            fill="none"
            stroke="var(--muted-foreground)"
            strokeWidth="1.6"
            strokeDasharray="4 3"
          />
        )}

        {/* Data Dots & X Axis Labels */}
        {bundlePts.map((pt, idx) => {
          const showLabel = idx === 0 || idx === labels.length - 1 || idx % labelStep === 0;
          const singlePt = singlePts[idx];
          return (
            <g key={`${labels[idx]}-${idx}`}>
              {singlePt && singlePt.v > 0 && (
                <circle
                  cx={singlePt.x}
                  cy={singlePt.y}
                  r="2.8"
                  fill="var(--card)"
                  stroke="var(--muted-foreground)"
                  strokeWidth="1.6"
                />
              )}
              {(labels.length <= 14 || pt.v > 0) && (
                <circle cx={pt.x} cy={pt.y} r="3.5" fill="var(--card)" stroke="var(--primary)" strokeWidth="2" />
              )}
              {showLabel && (
                <text
                  x={pt.x}
                  y={height + 10}
                  textAnchor="middle"
                  fill="var(--muted-foreground)"
                  fontSize="11"
                >
                  {labels[idx]}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

const INVENTORY_TIER_SHORT: Record<SlotGroup, string> = {
  CORE: 'Lõi PC',
  EXPANSION: 'Mở rộng',
  PERIPHERAL: 'Ngoại vi',
};

export function AdminPage() {
  const queryClient = useQueryClient();
  const { user, adminSection, setAdminSection, setAuthModalOpen, showToast } = useAppStore();

  const [chartPeriod, setChartPeriod] = useState<'7d' | '30d' | 'custom'>('7d');
  const [chartFromDate, setChartFromDate] = useState<string>(() =>
    formatDateInput(shiftDays(new Date(), -6)),
  );
  const [chartToDate, setChartToDate] = useState<string>(() => formatDateInput(new Date()));
  const [onlyLowStock, setOnlyLowStock] = useState(false);
  const [showInactive, setShowInactive] = useState(false);
  const [tierFilter, setTierFilter] = useState<'ALL' | SlotGroup>('ALL');
  const [catFilter, setCatFilter] = useState<'ALL' | ComponentCategory>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const [orderStatusFilter, setOrderStatusFilter] = useState<string>('ALL');

  const [addDialogOpen, setAddDialogOpen] = useState(false);
  const [importDialogOpen, setImportDialogOpen] = useState(false);
  const [importMode, setImportMode] = useState<'json' | 'csv'>('json');
  const [importJsonText, setImportJsonText] = useState('');
  const [importCsvText, setImportCsvText] = useState('');
  const [editingPart, setEditingPart] = useState<ComponentItem | null>(null);
  const [editName, setEditName] = useState('');
  const [editPrice, setEditPrice] = useState('');
  const [editStock, setEditStock] = useState('');
  const [editImageUrl, setEditImageUrl] = useState('');
  const [editSpecVerified, setEditSpecVerified] = useState(false);
  const [editRamSpeedMhz, setEditRamSpeedMhz] = useState('');
  const [editCasLatency, setEditCasLatency] = useState('');
  const [editIsEcc, setEditIsEcc] = useState(false);
  const [softDeleteTarget, setSoftDeleteTarget] = useState<ComponentItem | null>(null);
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [printDoc, setPrintDoc] = useState<PrintableDocumentPayload | null>(null);
  const [shipCarrier, setShipCarrier] = useState<string>(SHIPPING_CARRIERS[0]);
  const [shipTrackingCode, setShipTrackingCode] = useState('');
  const [shipEta, setShipEta] = useState('2–3 ngày làm việc');
  const [cancelOrderTarget, setCancelOrderTarget] = useState<OrderView | null>(null);
  const [cancelOrderReason, setCancelOrderReason] = useState('');
  const [cancelReasonError, setCancelReasonError] = useState<string | null>(null);
  const [orderConfirmAction, setOrderConfirmAction] = useState<{
    title: string;
    description: string;
    confirmLabel: string;
    destructive?: boolean;
    onConfirm: () => void;
  } | null>(null);

  const [newSku, setNewSku] = useState('');
  const [newName, setNewName] = useState('');
  const [newBrand, setNewBrand] = useState('');
  const [newCategory, setNewCategory] = useState<ComponentCategory>('GPU');
  const [newPrice, setNewPrice] = useState('8.500.000');
  const [newStock, setNewStock] = useState('10');
  const [newImageUrl, setNewImageUrl] = useState('');
  const [newSpecVerified, setNewSpecVerified] = useState(false);
  const [rawSpecText, setRawSpecText] = useState('');
  const [extractedSocket, setExtractedSocket] = useState('');
  const [extractedTdp, setExtractedTdp] = useState('');
  const [extractedSpecs, setExtractedSpecs] = useState<Record<string, unknown>>({});

  const isAdmin = user?.role === 'ADMIN';

  const catalogQuery = useQuery({
    queryKey: ['admin-catalog', showInactive],
    queryFn: ({ signal }) =>
      apiRequest<{ items: ComponentItem[] }>(
        showInactive ? '/catalog/components?includeInactive=true' : '/catalog/components',
        { signal },
      ),
    enabled: isAdmin,
  });

  const ordersQuery = useQuery({
    queryKey: ['admin-orders'],
    queryFn: ({ signal }) => apiRequest<{ items: OrderView[] }>('/admin/orders', { signal }),
    enabled: isAdmin,
  });

  const orderDetailQuery = useQuery({
    queryKey: ['admin-order-detail', selectedOrderId],
    queryFn: ({ signal }) => apiRequest<OrderView>(`/admin/orders/${selectedOrderId}`, { signal }),
    enabled: isAdmin && Boolean(selectedOrderId),
  });

  const extractMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ extracted: Record<string, unknown>; usedLlm?: boolean }>(
        '/catalog/extract-spec',
        {
          method: 'POST',
          body: JSON.stringify({ rawSpecText, category: newCategory }),
        },
      ),
    onSuccess: (res) => {
      const cleaned: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(res.extracted)) {
        if (k === 'specVerified' || v === null || v === undefined) continue;
        cleaned[k] = v;
      }
      setExtractedSpecs(cleaned);
      if (typeof cleaned.socket === 'string') setExtractedSocket(cleaned.socket);
      if (typeof cleaned.tdpWatts === 'number') setExtractedTdp(String(cleaned.tdpWatts));
      setNewSpecVerified(false);
      showToast(
        res.usedLlm
          ? 'Đã trích xuất thông số bằng AI, vui lòng kiểm tra lại trước khi lưu'
          : 'Đã trích xuất thông số tự động từ mô tả, vui lòng kiểm tra trước khi lưu',
      );
    },
    onError: (err) =>
      showToast(err instanceof ApiClientError ? err.message : 'Không trích xuất được thông số'),
  });

  const createPartMutation = useMutation({
    mutationFn: () => {
      const specPayload: Record<string, unknown> = { ...extractedSpecs };
      if (extractedSocket.trim()) specPayload.socket = extractedSocket.trim();
      else delete specPayload.socket;
      if (extractedTdp.trim()) specPayload.tdpWatts = Number(extractedTdp);
      else delete specPayload.tdpWatts;

      return apiRequest('/catalog/components', {
        method: 'POST',
        body: JSON.stringify({
          ...specPayload,
          externalSku: newSku.trim(),
          name: newName.trim(),
          brand: newBrand.trim(),
          category: newCategory,
          priceVnd: parseNumericInput(newPrice),
          stockQuantity: parseNumericInput(newStock),
          imageUrl: newImageUrl.trim() || defaultImageUrlForCategory(newCategory),
          specVerified: newSpecVerified,
        }),
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin-catalog'] });
      void queryClient.invalidateQueries({ queryKey: ['catalog'] });
      setAddDialogOpen(false);
      setNewSku('');
      setNewName('');
      setNewBrand('');
      setNewPrice('8.500.000');
      setNewStock('10');
      setNewImageUrl('');
      setNewSpecVerified(false);
      setRawSpecText('');
      setExtractedSocket('');
      setExtractedTdp('');
      setExtractedSpecs({});
      showToast('Đã thêm linh kiện mới vào kho');
    },
    onError: (err) => showToast(err instanceof ApiClientError ? err.message : 'Thêm linh kiện thất bại'),
  });

  const importBatchMutation = useMutation({
    mutationFn: (payload: unknown) =>
      apiRequest<{ sourceName: string; totalProcessed: number; created: number; updated: number }>(
        '/catalog/import',
        {
          method: 'POST',
          body: JSON.stringify(payload),
        },
      ),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['admin-catalog'] });
      void queryClient.invalidateQueries({ queryKey: ['catalog'] });
      setImportDialogOpen(false);
      setImportJsonText('');
      setImportCsvText('');
      showToast(`Đã nhập ${res.created} mới, cập nhật ${res.updated} linh kiện`);
    },
    onError: (err) => showToast(err instanceof ApiClientError ? err.message : 'Nhập dữ liệu thất bại'),
  });

  const updatePartMutation = useMutation({
    mutationFn: ({
      id,
      payload,
    }: {
      id: string;
      payload: Record<string, unknown>;
    }) =>
      apiRequest(`/catalog/components/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    onSuccess: (_, vars) => {
      void queryClient.invalidateQueries({ queryKey: ['admin-catalog'] });
      void queryClient.invalidateQueries({ queryKey: ['catalog'] });
      setEditingPart(null);
      showToast(
        vars.payload.isActive === true
          ? 'Đã khôi phục linh kiện lên gian hàng'
          : 'Đã cập nhật thông tin linh kiện',
      );
    },
    onError: (err) =>
      showToast(err instanceof ApiClientError ? err.message : 'Không thể cập nhật linh kiện'),
  });

  const softDeleteMutation = useMutation({
    mutationFn: (id: string) =>
      apiRequest<{ id: string; isActive: boolean }>(`/catalog/components/${id}`, {
        method: 'DELETE',
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin-catalog'] });
      void queryClient.invalidateQueries({ queryKey: ['catalog'] });
      setSoftDeleteTarget(null);
      showToast('Đã ẩn linh kiện khỏi gian hàng');
    },
    onError: (err) =>
      showToast(err instanceof ApiClientError ? err.message : 'Không thể ẩn linh kiện'),
  });

  const updateOrderStatusMutation = useMutation({
    mutationFn: ({
      orderId,
      status,
      carrier,
      trackingCode,
      eta,
      note,
    }: {
      orderId: string;
      status: OrderView['orderStatus'];
      carrier?: string;
      trackingCode?: string;
      eta?: string;
      note?: string;
    }) =>
      apiRequest<OrderView>(`/admin/orders/${orderId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          ...(carrier ? { carrier } : {}),
          ...(trackingCode ? { trackingCode } : {}),
          ...(eta ? { eta } : {}),
          ...(note ? { note } : {}),
        }),
      }),
    onSuccess: (updated) => {
      void queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-order-detail'] });
      void queryClient.invalidateQueries({ queryKey: ['orders'] });
      if (updated.orderStatus === 'CANCELLED') {
        void queryClient.invalidateQueries({ queryKey: ['admin-catalog'] });
        void queryClient.invalidateQueries({ queryKey: ['catalog'] });
        setCancelOrderTarget(null);
        setCancelOrderReason('');
        setCancelReasonError(null);
      }
      if (updated.orderStatus === 'SHIPPING') {
        setShipCarrier(SHIPPING_CARRIERS[0]);
        setShipTrackingCode('');
        setShipEta('2–3 ngày làm việc');
      }
      showToast(`Đã cập nhật đơn ${updated.orderCode} sang "${friendlyOrderStatus(updated.orderStatus).label}"`);
    },
    onError: (err) =>
      showToast(err instanceof ApiClientError ? err.message : 'Không thể cập nhật trạng thái đơn hàng'),
  });

  function requestAdminConfirmOrder(ord: OrderView) {
    if (ord.paymentMethod === 'BANK_TRANSFER_SEPAY' && ord.paymentStatus !== 'PAID') {
      setOrderConfirmAction({
        title: `Xác nhận đơn VietQR ${ord.orderCode} khi chưa thanh toán?`,
        description:
          'Đơn hàng này chọn chuyển khoản VietQR nhưng hệ thống chưa ghi nhận đã thanh toán. Bạn vẫn muốn duyệt sang trạng thái Đã xác nhận?',
        confirmLabel: 'Vẫn xác nhận đơn',
        onConfirm: () => {
          updateOrderStatusMutation.mutate({
            orderId: ord.id,
            status: 'CONFIRMED',
            note: 'Quản trị viên xác nhận thủ công đơn VietQR',
          });
          setOrderConfirmAction(null);
        },
      });
      return;
    }
    updateOrderStatusMutation.mutate({
      orderId: ord.id,
      status: 'CONFIRMED',
      note: 'Quản trị viên xác nhận đơn hàng',
    });
  }

  function requestAdminDeliverOrder(ord: OrderView) {
    setOrderConfirmAction({
      title: `Hoàn tất giao đơn ${ord.orderCode}?`,
      description:
        'Xác nhận đơn hàng đã được giao thành công tới khách hàng. Thao tác này không thể hoàn tác.',
      confirmLabel: 'Xác nhận đã giao',
      onConfirm: () => {
        updateOrderStatusMutation.mutate({
          orderId: ord.id,
          status: 'DELIVERED',
          note: 'Quản trị viên xác nhận giao hàng thành công',
        });
        setOrderConfirmAction(null);
      },
    });
  }

  function openAdminCancelDialog(ord: OrderView) {
    if (!canAdminCancelOrder(ord.orderStatus)) {
      showToast('Không thể hủy đơn hàng đang giao hoặc đã giao');
      return;
    }
    setCancelOrderTarget(ord);
    setCancelOrderReason('');
    setCancelReasonError(null);
  }

  function handleConfirmCancelOrder(e: FormEvent) {
    e.preventDefault();
    if (!cancelOrderTarget) return;
    if (!canAdminCancelOrder(cancelOrderTarget.orderStatus)) {
      setCancelReasonError('Đơn hàng này không thể hủy do đã bàn giao vận chuyển hoặc đã giao.');
      return;
    }
    const trimmed = cancelOrderReason.trim();
    if (!trimmed) {
      setCancelReasonError('Vui lòng nhập lý do hủy đơn trước khi xác nhận.');
      return;
    }
    if (trimmed.length < 3) {
      setCancelReasonError('Lý do hủy đơn cần tối thiểu 3 ký tự.');
      return;
    }
    setCancelReasonError(null);
    updateOrderStatusMutation.mutate({
      orderId: cancelOrderTarget.id,
      status: 'CANCELLED',
      note: trimmed,
    });
  }

  const allParts = catalogQuery.data?.items ?? [];
  const allOrders = ordersQuery.data?.items ?? [];

  const filteredParts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allParts.filter((p) => {
      const tier = p.slotGroup ?? getSlotGroup(p.category);
      if (catFilter !== 'ALL') {
        if (p.category !== catFilter) return false;
      } else if (tierFilter !== 'ALL' && tier !== tierFilter) {
        return false;
      }
      if (onlyLowStock && p.stockQuantity > 5) return false;
      if (
        q &&
        !p.name.toLowerCase().includes(q) &&
        !p.brand.toLowerCase().includes(q) &&
        !(p.externalSku ?? '').toLowerCase().includes(q) &&
        !p.category.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [allParts, tierFilter, catFilter, onlyLowStock, searchQuery]);

  const visibleCategoryGroups = useMemo(() => {
    if (tierFilter === 'ALL') return CATEGORY_GROUPS;
    return CATEGORY_GROUPS.filter((g) => g.tier === tierFilter);
  }, [tierFilter]);

  const filteredOrders = useMemo(() => {
    if (orderStatusFilter === 'ALL') return allOrders;
    return allOrders.filter((o) => o.orderStatus === orderStatusFilter);
  }, [allOrders, orderStatusFilter]);

  const lowStockCount = allParts.filter((p) => p.stockQuantity <= 5).length;
  const pendingOrdersCount = allOrders.filter((o) => o.orderStatus === 'PENDING_CONFIRMATION').length;
  const activeOrders = allOrders.filter((o) => o.orderStatus !== 'CANCELLED');
  const activeOrdersRevenue = activeOrders.reduce((sum, o) => sum + o.totalAmountVnd, 0);

  const topSellingProducts = useMemo(() => {
    const map = new Map<string, { name: string; category: string; qty: number; revenueVnd: number }>();
    for (const ord of activeOrders) {
      for (const item of ord.items) {
        const prev = map.get(item.componentId) ?? {
          name: item.componentNameSnapshot,
          category: item.categorySnapshot,
          qty: 0,
          revenueVnd: 0,
        };
        prev.qty += item.quantity;
        prev.revenueVnd += item.unitPriceVnd * item.quantity;
        map.set(item.componentId, prev);
      }
    }
    return [...map.values()].sort((a, b) => b.revenueVnd - a.revenueVnd).slice(0, 5);
  }, [activeOrders]);

  function handleExportOrdersCsv() {
    downloadCsvFile(
      `spc-don-hang-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        'Mã đơn',
        'Ngày đặt',
        'SĐT',
        'Địa chỉ giao hàng',
        'Phương thức',
        'Thanh toán',
        'Trạng thái đơn',
        'Hoàn tiền',
        'Mã giảm giá',
        'Giảm giá (VND)',
        'Phí ship (VND)',
        'Tổng thanh toán (VND)',
        'Vận đơn',
      ],
      filteredOrders.map((o) => [
        o.orderCode,
        new Date(o.createdAt).toLocaleString('vi-VN'),
        o.phone,
        o.shippingAddress,
        o.paymentMethod,
        friendlyPaymentStatus(o.paymentStatus, o.paymentMethod).label,
        friendlyOrderStatus(o.orderStatus).label,
        o.refundStatus ?? 'NONE',
        o.voucherCode ?? '',
        o.discountVnd ?? 0,
        o.shippingFeeVnd ?? 0,
        o.totalAmountVnd,
        o.trackingCode ? `${o.carrier ?? ''} ${o.trackingCode}`.trim() : '',
      ]),
    );
    showToast(`Đã xuất ${filteredOrders.length} đơn hàng ra file CSV`);
  }
  const avgOrderValue = activeOrders.length > 0 ? Math.round(activeOrdersRevenue / activeOrders.length) : 0;

  const revenueSeries = useMemo(
    () => buildRevenueSeries(allOrders, chartFromDate, chartToDate),
    [allOrders, chartFromDate, chartToDate],
  );

  function applyChartPreset(preset: '7d' | '30d') {
    const today = new Date();
    setChartPeriod(preset);
    setChartToDate(formatDateInput(today));
    setChartFromDate(formatDateInput(shiftDays(today, preset === '7d' ? -6 : -29)));
  }

  if (!isAdmin) {
    return (
      <div className="mx-auto max-w-xl rounded-[14px] bg-card p-10 text-center">
        <div className="mb-3 inline-flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-text)]">
          <ShieldAlert size={20} aria-hidden="true" />
        </div>
        <h2 className="mt-0 mb-2 text-[17px] font-semibold text-foreground">
          Khu vực Quản trị SPC Hardware Studio
        </h2>
        <p className="mx-auto mt-0 mb-5 max-w-lg text-[13px] text-muted-foreground">
          {user
            ? 'Tài khoản hiện tại không có quyền Quản trị viên. Vui lòng đăng nhập bằng tài khoản Quản trị.'
            : 'Vui lòng đăng nhập bằng tài khoản Quản trị viên để theo dõi doanh thu, kho linh kiện và đơn hàng.'}
        </p>
        <Button type="button" className="rounded-full" onClick={() => setAuthModalOpen(true)}>
          Đăng nhập Quản trị
        </Button>
      </div>
    );
  }

  function handleSavePart(e: FormEvent) {
    e.preventDefault();
    const parsedPrice = parseNumericInput(newPrice);
    const parsedStock = parseNumericInput(newStock);
    if (!newPrice.trim() || !Number.isInteger(parsedPrice) || parsedPrice <= 0) {
      showToast('Giá sản phẩm phải là số nguyên dương lớn hơn 0');
      return;
    }
    if (!newStock.trim() || !Number.isInteger(parsedStock) || parsedStock < 0) {
      showToast('Số lượng tồn kho phải là số nguyên không âm');
      return;
    }
    createPartMutation.mutate();
  }

  function handleSaveEdit(e: FormEvent) {
    e.preventDefault();
    if (!editingPart) return;
    const parsedPrice = parseNumericInput(editPrice);
    const parsedStock = parseNumericInput(editStock);
    if (!editPrice.trim() || !Number.isInteger(parsedPrice) || parsedPrice <= 0) {
      showToast('Giá niêm yết phải là số nguyên dương lớn hơn 0');
      return;
    }
    if (!editStock.trim() || !Number.isInteger(parsedStock) || parsedStock < 0) {
      showToast('Số lượng tồn kho phải là số nguyên không âm');
      return;
    }
    const payload: Record<string, unknown> = {
      name: editName.trim(),
      priceVnd: parsedPrice,
      stockQuantity: parsedStock,
      specVerified: editSpecVerified,
    };
    if (editImageUrl.trim()) payload.imageUrl = editImageUrl.trim();
    if (editingPart.category === 'RAM') {
      const speedText = editRamSpeedMhz.trim();
      const clText = editCasLatency.trim();
      const parsedSpeed = speedText ? Number(speedText) : null;
      const parsedCl = clText ? Number(clText) : null;
      if (parsedSpeed !== null && (!Number.isInteger(parsedSpeed) || parsedSpeed <= 0)) {
        showToast('Bus RAM (MHz) phải là số nguyên dương');
        return;
      }
      if (parsedCl !== null && (!Number.isInteger(parsedCl) || parsedCl <= 0)) {
        showToast('Độ trễ (CL) phải là số nguyên dương');
        return;
      }
      payload.ramSpeedMhz = parsedSpeed;
      payload.casLatency = parsedCl;
      payload.isEcc = editIsEcc;
    }
    updatePartMutation.mutate({ id: editingPart.id, payload });
  }

  function handleImportSubmit(e: FormEvent) {
    e.preventDefault();
    if (importMode === 'csv') {
      if (!importCsvText.trim()) {
        showToast('Vui lòng dán nội dung CSV hoặc chọn file .csv');
        return;
      }
      importBatchMutation.mutate({ sourceName: 'Admin CSV', csvText: importCsvText });
      return;
    }
    try {
      const parsed = JSON.parse(importJsonText);
      const body = Array.isArray(parsed) ? { sourceName: 'Admin JSON', items: parsed } : parsed;
      importBatchMutation.mutate(body);
    } catch {
      showToast('Nội dung JSON chưa đúng định dạng');
    }
  }

  function handleImportFileChange(file: File | null) {
    if (!file) return;
    const lower = file.name.toLowerCase();
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      if (lower.endsWith('.csv')) {
        setImportMode('csv');
        setImportCsvText(text);
      } else {
        setImportMode('json');
        setImportJsonText(text);
      }
    };
    reader.readAsText(file);
  }

  return (
    <div className="mx-auto flex max-w-[1440px] flex-col gap-6 px-6 py-7 lg:px-10">
      {/* Minimalist Admin Studio Header + 4 Pill Tabs (Matches MinimalAdminScreen 1:1) */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
            Khu vực quản trị viên
          </div>
          <h1 className="mt-1 mb-0 text-[24px] font-semibold tracking-[-0.03em] text-foreground">
            Quản trị SPC Hardware Studio
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ['overview', 'Tổng quan'],
              ['inventory', 'Kho linh kiện'],
              ['workloads', 'Nhu cầu (Workloads)'],
              ['orders', 'Đơn hàng'],
              ['transactions', 'Đối soát & Bảo hành'],
              ['vouchers', 'Mã giảm giá'],
              ['users', 'Khách hàng'],
              ['audit', 'Nhật ký'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setAdminSection(id)}
              className={`h-8 rounded-full px-3.5 text-[12px] font-medium transition-colors ${
                adminSection === id
                  ? 'border-0 bg-primary text-primary-foreground'
                  : 'border border-border bg-transparent text-[var(--fg-2)] hover:text-foreground'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* 4 Flat Hairline KPIs (Matches MinimalAdminScreen 1:1) */}
      <div className="grid grid-cols-2 gap-6 border-y border-border py-5 lg:grid-cols-4">
        <div>
          <div className="text-[11.5px] text-muted-foreground">Doanh thu hiệu lực</div>
          <div className="mono mt-1 text-[22px] font-semibold tracking-tight text-foreground">
            {formatVnd(activeOrdersRevenue)}
          </div>
          <div className="mt-0.5 text-[11px] text-[var(--ok)]">Không tính đơn đã hủy</div>
        </div>

        <div>
          <div className="text-[11.5px] text-muted-foreground">Đơn chờ xác nhận</div>
          <div className="mono mt-1 text-[22px] font-semibold tracking-tight text-foreground">
            {pendingOrdersCount}
          </div>
          <div className="mt-0.5 text-[11px] text-muted-foreground">VietQR / COD</div>
        </div>

        <div>
          <div className="text-[11.5px] text-muted-foreground">Sắp/hết hàng (≤ 5)</div>
          <div className="mono mt-1 text-[22px] font-semibold tracking-tight text-foreground">
            {lowStockCount}
          </div>
          <div className="mt-0.5 flex items-center gap-2 text-[11px] text-muted-foreground">
            <span>Trên {allParts.length} SKU</span>
            <button
              type="button"
              onClick={() => {
                setTierFilter('ALL');
                setCatFilter('ALL');
                setSearchQuery('');
                setOnlyLowStock(true);
                setAdminSection('inventory');
              }}
              className="border-0 bg-transparent p-0 text-[11px] font-semibold text-foreground underline-offset-4 hover:underline"
            >
              Xem chi tiết →
            </button>
          </div>
        </div>

        <div>
          <div className="text-[11.5px] text-muted-foreground">Giá trị đơn trung bình</div>
          <div className="mono mt-1 text-[22px] font-semibold tracking-tight text-foreground">
            {formatVnd(avgOrderValue)}
          </div>
          <div className="mt-0.5 text-[11px] text-muted-foreground">
            Trên {activeOrders.length} đơn hiệu lực
          </div>
        </div>
      </div>

      {/* TAB 1: OVERVIEW (dashboard20 Revenue Flow Chart + Recent Orders) */}
      {adminSection === 'overview' && (
        <div className="flex flex-col gap-5">
          <div className="rounded-[14px] bg-card p-5">
            <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="m-0 text-[15px] font-semibold text-foreground">
                  Biểu đồ dòng doanh thu
                </h2>
                {!revenueSeries.error && (
                  <div className="mono mt-0.5 text-[12px] text-muted-foreground">
                    {revenueSeries.summary}
                  </div>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="flex items-center gap-3 text-[11.5px] text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5">
                    <i className="inline-block h-2.5 w-2.5 rounded-[2px] bg-primary" />
                    Bộ PC đồng bộ
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <i className="inline-block h-2.5 w-2.5 rounded-[2px] bg-muted-foreground" />
                    Linh kiện lẻ
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <label className="inline-flex items-center gap-1.5 text-[11.5px] text-muted-foreground">
                    <span>Từ</span>
                    <input
                      type="date"
                      aria-label="Từ ngày"
                      value={chartFromDate}
                      onChange={(e) => {
                        setChartFromDate(e.target.value);
                        setChartPeriod('custom');
                      }}
                      className="mono h-[30px] rounded-[7px] border border-input bg-background px-2 text-[12px] text-foreground outline-none focus:border-primary"
                    />
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-[11.5px] text-muted-foreground">
                    <span>Đến</span>
                    <input
                      type="date"
                      aria-label="Đến ngày"
                      value={chartToDate}
                      onChange={(e) => {
                        setChartToDate(e.target.value);
                        setChartPeriod('custom');
                      }}
                      className="mono h-[30px] rounded-[7px] border border-input bg-background px-2 text-[12px] text-foreground outline-none focus:border-primary"
                    />
                  </label>
                </div>

                <div className="inline-flex gap-0.5 rounded-[8px] border border-border bg-secondary p-[3px]">
                  {(['7d', '30d'] as const).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => applyChartPreset(p)}
                      className={`h-[26px] rounded-[6px] px-2.5 text-[12px] transition-all ${
                        chartPeriod === p
                          ? 'bg-card font-semibold text-foreground shadow-[var(--shadow-sm)]'
                          : 'font-medium text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      {p === '7d' ? '7 ngày' : '30 ngày'}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {revenueSeries.error ? (
              <div
                role="alert"
                className="rounded-xl border border-[var(--warn)]/45 bg-[var(--warn-soft)] px-4 py-3 text-xs font-medium text-[var(--warn)]"
              >
                {revenueSeries.error}
              </div>
            ) : (
              <RevenueAreaChart
                labels={revenueSeries.labels}
                bundles={revenueSeries.bundles}
                singles={revenueSeries.singles}
              />
            )}
          </div>

          <div className="rounded-[14px] bg-card p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="m-0 text-[15px] font-semibold text-foreground">Đơn hàng gần đây</h2>
              <button
                type="button"
                onClick={() => setAdminSection('orders')}
                className="inline-flex h-[30px] items-center gap-1.5 rounded-full border border-input bg-secondary px-3 text-[12px] font-medium text-foreground transition-colors hover:border-primary"
              >
                <span>Tất cả đơn</span>
                <ArrowRight size={13} />
              </button>
            </div>

            {allOrders.length === 0 ? (
              <div className="py-8 text-center text-[13px] text-muted-foreground">
                Chưa có đơn hàng nào được tạo.
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Mã đơn &amp; SĐT</TableHead>
                    <TableHead>Sản phẩm</TableHead>
                    <TableHead>Thanh toán</TableHead>
                    <TableHead>Trạng thái</TableHead>
                    <TableHead className="text-right">Tổng tiền</TableHead>
                    <TableHead className="text-right">Thao tác</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {allOrders.slice(0, 5).map((ord) => {
                    const os = friendlyOrderStatus(ord.orderStatus);
                    const ps = friendlyPaymentStatus(ord.paymentStatus, ord.paymentMethod);
                    return (
                      <TableRow key={ord.id}>
                        <TableCell>
                          <div className="mono font-semibold text-foreground">{ord.orderCode}</div>
                          <div className="text-[11.5px] text-muted-foreground">{ord.phone}</div>
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {ord.items.length} sản phẩm
                        </TableCell>
                        <TableCell>
                          <StatusPill tone={ps.tone} label={ps.label} />
                        </TableCell>
                        <TableCell>
                          <StatusPill tone={os.tone} label={os.label} />
                        </TableCell>
                        <TableCell className="mono text-right font-semibold text-[var(--accent-text)]">
                          {formatVnd(ord.totalAmountVnd)}
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-7 rounded-full px-3 text-xs"
                            onClick={() => setSelectedOrderId(ord.id)}
                          >
                            <Eye size={12} />
                            <span>Xem</span>
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </div>

          {topSellingProducts.length > 0 && (
            <div className="rounded-[14px] bg-card p-5">
              <div className="mb-3 flex items-center justify-between gap-2">
                <div>
                  <h2 className="m-0 text-[15px] font-semibold text-foreground">
                    Top linh kiện bán chạy
                  </h2>
                  <div className="text-[12px] text-muted-foreground">
                    Tổng hợp theo doanh thu từ các đơn hàng hiệu lực
                  </div>
                </div>
              </div>
              <div className="divide-y divide-border/70 border-t border-border/70 text-[12.5px]">
                {topSellingProducts.map((p, idx) => (
                  <div key={`${p.name}-${idx}`} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <span className="mono mr-2 text-muted-foreground">#{idx + 1}</span>
                      <span className="font-medium text-foreground">{p.name}</span>
                      <span className="ml-2 text-[11px] text-muted-foreground">({p.category})</span>
                    </div>
                    <div className="flex shrink-0 items-center gap-4">
                      <span className="mono text-muted-foreground">SL: {p.qty}</span>
                      <span className="mono font-semibold text-foreground">{formatVnd(p.revenueVnd)}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: INVENTORY MANAGEMENT (All 15 Categories Across 3 Tiers) */}
      {adminSection === 'inventory' && (
        <div className="rounded-[14px] bg-card p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="m-0 text-[16px] font-semibold text-foreground">Kho linh kiện 3 tầng</h2>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                title="Nhập hàng loạt (JSON / CSV)"
                aria-label="Nhập hàng loạt (JSON / CSV)"
                onClick={() => setImportDialogOpen(true)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-input bg-transparent text-foreground transition-colors hover:border-primary hover:bg-secondary"
              >
                <Upload size={14} aria-hidden="true" />
              </button>
              <button
                type="button"
                title="Thêm linh kiện mới"
                aria-label="Thêm linh kiện mới"
                onClick={() => setAddDialogOpen(true)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-primary text-primary-foreground transition-opacity hover:opacity-90"
              >
                <Plus size={15} aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="mb-4 flex flex-wrap items-center gap-2.5">
            <div className="relative min-w-[220px] flex-1">
              <Search
                size={14}
                className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                id="adm-search"
                type="search"
                aria-label="Tìm linh kiện trong kho"
                placeholder="Tìm mã SKU, tên sản phẩm hoặc hãng..."
                className="h-[34px] rounded-full bg-background pl-9 text-[12.5px]"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>

            <Select
              value={tierFilter}
              disabled={catFilter !== 'ALL'}
              onValueChange={(v) => setTierFilter(v as 'ALL' | SlotGroup)}
            >
              <SelectTrigger
                id="adm-tier-filter"
                aria-label="Lọc theo tầng linh kiện"
                title={
                  catFilter !== 'ALL'
                    ? 'Đang tự động khớp theo loại linh kiện đã chọn. Chọn lại "Tất cả" để đổi tầng.'
                    : 'Lọc theo tầng linh kiện'
                }
                className="h-[34px] min-w-[165px] rounded-full border-input bg-background px-3.5 text-[12.5px] font-medium text-foreground hover:border-primary disabled:cursor-not-allowed disabled:opacity-55"
              >
                <SelectValue placeholder="Tất cả 3 tầng" />
              </SelectTrigger>
              <SelectContent className="min-w-[230px]">
                <SelectItem value="ALL">Tất cả 3 tầng</SelectItem>
                <SelectSeparator />
                <SelectItem value="CORE">{TIER_LABELS.CORE}</SelectItem>
                <SelectItem value="EXPANSION">{TIER_LABELS.EXPANSION}</SelectItem>
                <SelectItem value="PERIPHERAL">{TIER_LABELS.PERIPHERAL}</SelectItem>
              </SelectContent>
            </Select>

            <Select
              value={catFilter}
              onValueChange={(v) => setCatFilter(v as 'ALL' | ComponentCategory)}
            >
              <SelectTrigger
                id="adm-cat-filter"
                aria-label="Lọc theo loại linh kiện"
                className="h-[34px] min-w-[165px] rounded-full border-input bg-background px-3.5 text-[12.5px] font-medium text-foreground hover:border-primary"
              >
                <SelectValue
                  placeholder={tierFilter === 'ALL' ? 'Tất cả 15 loại' : 'Tất cả loại trong tầng'}
                />
              </SelectTrigger>
              <SelectContent className="min-w-[230px]">
                <SelectItem value="ALL">
                  {tierFilter === 'ALL' ? 'Tất cả 15 loại' : 'Tất cả loại trong tầng'}
                </SelectItem>
                {visibleCategoryGroups.map((group) => (
                  <div key={group.tier}>
                    <SelectSeparator />
                    <SelectGroup>
                      <SelectLabel>{TIER_LABELS[group.tier]}</SelectLabel>
                      {group.categories.map((c) => (
                        <SelectItem key={c} value={c} className="pl-4">
                          {CATEGORY_SHORT[c]}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </div>
                ))}
              </SelectContent>
            </Select>

            <label className="inline-flex h-[34px] cursor-pointer items-center gap-2 rounded-full border border-input bg-background px-3 text-[12px] font-medium text-foreground">
              <Switch checked={onlyLowStock} onCheckedChange={setOnlyLowStock} />
              <span>Chỉ sắp hết (≤ 5)</span>
            </label>

            <label className="inline-flex h-[34px] cursor-pointer items-center gap-2 rounded-full border border-input bg-background px-3 text-[12px] font-medium text-foreground">
              <Switch checked={showInactive} onCheckedChange={setShowInactive} />
              <span>Hiện món đã ẩn</span>
            </label>
          </div>

          {catalogQuery.isLoading && (
            <div className="py-8 text-center text-sm text-muted-foreground" role="status" aria-busy="true">
              Đang tải dữ liệu kho linh kiện...
            </div>
          )}

          {catalogQuery.isError && (
            <div
              className="rounded-xl border border-[var(--err)]/40 bg-[var(--err-soft)] p-4 text-sm text-[var(--err)]"
              role="alert"
            >
              <p className="mt-0 mb-2.5">Không tải được danh sách linh kiện trong kho.</p>
              <Button type="button" variant="outline" size="sm" onClick={() => void catalogQuery.refetch()}>
                Thử lại
              </Button>
            </div>
          )}

          {!catalogQuery.isLoading && !catalogQuery.isError && filteredParts.length === 0 && (
            <div className="py-8 text-center text-sm text-muted-foreground">
              <p className="mt-0 mb-3">Không có linh kiện nào khớp bộ lọc hiện tại.</p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setOnlyLowStock(false);
                  setShowInactive(false);
                  setTierFilter('ALL');
                  setCatFilter('ALL');
                  setSearchQuery('');
                }}
              >
                Đặt lại bộ lọc
              </Button>
            </div>
          )}

          {!catalogQuery.isLoading && !catalogQuery.isError && filteredParts.length > 0 && (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="px-2">Mã SKU &amp; Linh kiện</TableHead>
                  <TableHead className="px-2">Loại / Phân tầng</TableHead>
                  <TableHead className="px-2">Tồn kho</TableHead>
                  <TableHead className="px-2">Dữ liệu</TableHead>
                  <TableHead className="px-2 text-right">Giá bán</TableHead>
                  <TableHead className="px-2 text-right">Thao tác</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredParts.map((p) => {
                  const tier = getSlotGroup(p.category);
                  return (
                    <TableRow key={p.id}>
                      <TableCell className="px-2">
                        <div className="flex max-w-[235px] items-center gap-2">
                          <PartThumbSm category={p.category} imageUrl={p.imageUrl} alt={p.name} />
                          <div className="min-w-0">
                            <div className="truncate font-medium text-foreground">{p.name}</div>
                            <div className="code-mono truncate text-[11px] text-muted-foreground">
                              {p.externalSku} · {p.brand}
                            </div>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="px-2 whitespace-nowrap">
                        <div className="text-xs font-semibold text-foreground">
                          {CATEGORY_SHORT[p.category]}
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          {INVENTORY_TIER_SHORT[tier]}
                        </div>
                      </TableCell>
                      <TableCell className="px-2 whitespace-nowrap">
                        <StatusPill
                          tone={p.stockQuantity <= 0 ? 'err' : p.stockQuantity <= 5 ? 'warn' : 'ok'}
                          label={`${p.stockQuantity} chiếc`}
                        />
                      </TableCell>
                      <TableCell className="px-2 whitespace-nowrap">
                        <div className="flex flex-wrap gap-1">
                          {p.isActive === false && <StatusPill tone="err" label="Đã ẩn" />}
                          <StatusPill
                            tone={p.isEstimated ? 'warn' : 'ok'}
                            label={p.isEstimated ? 'Ước lượng' : 'Chuẩn'}
                          />
                          {!p.specVerified && <StatusPill tone="warn" label="Chờ duyệt" />}
                        </div>
                      </TableCell>
                      <TableCell className="mono px-2 whitespace-nowrap text-right font-semibold text-[var(--accent-text)]">
                        {formatVnd(p.priceVnd)}
                      </TableCell>
                      <TableCell className="px-2 whitespace-nowrap text-right">
                        <div className="flex justify-end gap-1">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-7 rounded-full px-2.5 text-xs"
                            onClick={() => {
                              setEditingPart(p);
                              setEditName(p.name);
                              setEditPrice(formatNumericInput(String(p.priceVnd)));
                              setEditStock(formatNumericInput(String(p.stockQuantity)));
                              setEditImageUrl(p.imageUrl);
                              setEditSpecVerified(Boolean(p.specVerified));
                              setEditRamSpeedMhz(p.ramSpeedMhz != null ? String(p.ramSpeedMhz) : '');
                              setEditCasLatency(p.casLatency != null ? String(p.casLatency) : '');
                              setEditIsEcc(Boolean(p.isEcc));
                            }}
                          >
                            <Pencil size={12} aria-hidden="true" />
                            <span>Sửa</span>
                          </Button>
                          {p.isActive === false ? (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-7 rounded-full px-2.5 text-xs"
                              disabled={updatePartMutation.isPending}
                              onClick={() =>
                                updatePartMutation.mutate({ id: p.id, payload: { isActive: true } })
                              }
                            >
                              <RotateCcw size={12} aria-hidden="true" />
                              <span>Khôi phục</span>
                            </Button>
                          ) : (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-7 rounded-full px-2.5 text-xs text-[var(--err)] hover:border-[var(--err)]"
                              aria-label={`Ẩn linh kiện ${p.name}`}
                              onClick={() => setSoftDeleteTarget(p)}
                            >
                              <EyeOff size={12} aria-hidden="true" />
                              <span>Ẩn</span>
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </div>
      )}

      {/* TAB 3: DYNAMIC WORKLOADS CRUD */}
      {adminSection === 'workloads' && <AdminWorkloadsSection />}

      {/* TAB 4: ORDER MANAGEMENT (6-Status Filter + Shipping + Centered Detail Dialog) */}
      {adminSection === 'orders' && (
        <div className="rounded-[14px] bg-card p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="m-0 text-[16px] font-semibold text-foreground">
                Quản lý &amp; Điều phối đơn hàng
              </h2>
              <div className="mt-0.5 text-[12px] text-muted-foreground">
                Đồng bộ trực tiếp với tab <strong>Đơn hàng của tôi</strong> của khách hàng.
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={filteredOrders.length === 0}
                onClick={handleExportOrdersCsv}
                className="h-[30px] rounded-full px-3 text-[12px]"
              >
                <Download size={12} aria-hidden="true" />
                <span>Xuất CSV</span>
              </Button>
              {ORDER_STATUS_TABS.map((tab) => {
                const active = orderStatusFilter === tab.id;
                const count =
                  tab.id === 'ALL'
                    ? allOrders.length
                    : allOrders.filter((o) => o.orderStatus === tab.id).length;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setOrderStatusFilter(tab.id)}
                    className={`h-[30px] rounded-full px-3 text-[12px] font-medium transition-colors ${
                      active
                        ? 'bg-primary font-semibold text-primary-foreground'
                        : 'border border-input bg-background text-foreground hover:border-primary'
                    }`}
                  >
                    {tab.label} ({count})
                  </button>
                );
              })}
            </div>
          </div>

          {ordersQuery.isLoading && (
            <div className="py-8 text-center text-sm text-muted-foreground" role="status" aria-busy="true">
              Đang tải danh sách đơn hàng...
            </div>
          )}

          {ordersQuery.isError && (
            <div
              className="rounded-xl border border-[var(--err)]/40 bg-[var(--err-soft)] p-4 text-sm text-[var(--err)]"
              role="alert"
            >
              <p className="mt-0 mb-2.5">Không tải được danh sách đơn hàng lúc này.</p>
              <Button type="button" variant="outline" size="sm" onClick={() => void ordersQuery.refetch()}>
                Thử lại
              </Button>
            </div>
          )}

          {!ordersQuery.isLoading && !ordersQuery.isError && filteredOrders.length === 0 && (
            <div className="py-8 text-center text-sm text-muted-foreground">
              Chưa có đơn hàng nào trong trạng thái đã chọn.
            </div>
          )}

          {!ordersQuery.isLoading && !ordersQuery.isError && filteredOrders.length > 0 && (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Mã đơn</TableHead>
                  <TableHead>Khách &amp; Giao hàng</TableHead>
                  <TableHead>Thanh toán</TableHead>
                  <TableHead>Trạng thái</TableHead>
                  <TableHead>Vận chuyển</TableHead>
                  <TableHead className="text-right">Tổng tiền</TableHead>
                  <TableHead className="text-right">Thao tác</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredOrders.map((ord) => {
                  const os = friendlyOrderStatus(ord.orderStatus);
                  const ps = friendlyPaymentStatus(ord.paymentStatus, ord.paymentMethod);
                  return (
                    <TableRow key={ord.id}>
                      <TableCell className="code-mono whitespace-nowrap font-semibold text-foreground">
                        {ord.orderCode}
                      </TableCell>
                      <TableCell>
                        <div className="text-xs font-medium text-foreground">{ord.phone}</div>
                        <div className="max-w-[160px] truncate text-xs text-muted-foreground">
                          {ord.shippingAddress}
                        </div>
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        <StatusPill tone={ps.tone} label={ps.label} />
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        <StatusPill tone={os.tone} label={os.label} />
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {ord.carrier || ord.trackingCode ? (
                          <div>
                            <div className="font-medium text-foreground">{ord.carrier ?? 'ĐVVC'}</div>
                            {ord.trackingCode && (
                              <div className="code-mono text-[11px] text-muted-foreground">
                                {ord.trackingCode}
                              </div>
                            )}
                          </div>
                        ) : ord.orderStatus === 'CANCELLED' ? (
                          <span>Đã hủy</span>
                        ) : (
                          <span>Chờ tạo vận đơn</span>
                        )}
                      </TableCell>
                      <TableCell className="mono whitespace-nowrap text-right font-semibold text-[var(--accent-text)]">
                        {formatVnd(ord.totalAmountVnd)}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-right">
                        <div className="flex justify-end gap-1.5">
                          {canAdminCancelOrder(ord.orderStatus) && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-7 rounded-full border-[var(--err)]/40 px-3 text-xs text-[var(--err)] hover:bg-[var(--err-soft)]"
                              disabled={updateOrderStatusMutation.isPending}
                              onClick={() => openAdminCancelDialog(ord)}
                            >
                              <XCircle size={12} aria-hidden="true" />
                              <span>Hủy &amp; Hoàn kho</span>
                            </Button>
                          )}
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-7 rounded-full px-3 text-xs"
                            onClick={() => setSelectedOrderId(ord.id)}
                          >
                            <Eye size={12} aria-hidden="true" />
                            <span>Chi tiết</span>
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            title="In phiếu đơn hàng"
                            aria-label={`In phiếu đơn ${ord.orderCode}`}
                            className="h-7 w-7 rounded-full p-0 text-xs"
                            onClick={() => setPrintDoc({ kind: 'invoice', order: ord })}
                          >
                            <Printer size={12} aria-hidden="true" />
                          </Button>
                          {ord.orderStatus === 'PENDING_CONFIRMATION' && (
                            <Button
                              type="button"
                              size="sm"
                              className="h-7 rounded-full px-3 text-xs"
                              disabled={updateOrderStatusMutation.isPending}
                              onClick={() => requestAdminConfirmOrder(ord)}
                            >
                              <CheckCircle2 size={12} aria-hidden="true" />
                              <span>Xác nhận</span>
                            </Button>
                          )}
                          {ord.orderStatus === 'CONFIRMED' && (
                            <Button
                              type="button"
                              size="sm"
                              className="h-7 rounded-full px-3 text-xs"
                              disabled={updateOrderStatusMutation.isPending}
                              onClick={() =>
                                updateOrderStatusMutation.mutate({
                                  orderId: ord.id,
                                  status: 'ASSEMBLING',
                                  note: 'Bắt đầu lắp ráp và kiểm tra phần cứng',
                                })
                              }
                            >
                              <Wrench size={12} aria-hidden="true" />
                              <span>Lắp ráp</span>
                            </Button>
                          )}
                          {ord.orderStatus === 'ASSEMBLING' && (
                            <Button
                              type="button"
                              size="sm"
                              className="h-7 rounded-full px-3 text-xs"
                              onClick={() => setSelectedOrderId(ord.id)}
                            >
                              <Truck size={12} aria-hidden="true" />
                              <span>Giao hàng</span>
                            </Button>
                          )}
                          {ord.orderStatus === 'SHIPPING' && (
                            <Button
                              type="button"
                              size="sm"
                              className="h-7 rounded-full px-3 text-xs"
                              disabled={updateOrderStatusMutation.isPending}
                              onClick={() => requestAdminDeliverOrder(ord)}
                            >
                              <CheckCircle2 size={12} aria-hidden="true" />
                              <span>Đã giao</span>
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </div>
      )}

      {/* TAB 5: PAYMENT RECONCILIATION, REFUNDS & RMA */}
      {adminSection === 'transactions' && (
        <div className="rounded-[14px] bg-card p-5">
          <AdminTransactionsSection orders={allOrders} />
        </div>
      )}

      {/* TAB 6: VOUCHERS MANAGEMENT */}
      {adminSection === 'vouchers' && (
        <div className="rounded-[14px] bg-card p-5">
          <AdminVouchersSection />
        </div>
      )}

      {/* TAB 7: USERS MANAGEMENT */}
      {adminSection === 'users' && (
        <div className="rounded-[14px] bg-card p-5">
          <AdminUsersSection />
        </div>
      )}

      {/* TAB 8: SYSTEM AUDIT LOGS */}
      {adminSection === 'audit' && (
        <div className="rounded-[14px] bg-card p-5">
          <AdminAuditLogsSection />
        </div>
      )}

      {/* Centered Dialog 1: Add New Component */}
      <Dialog open={addDialogOpen} onOpenChange={setAddDialogOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto border-border bg-card text-card-foreground sm:max-w-[540px]">
          <DialogHeader>
            <DialogTitle>Thêm linh kiện mới &amp; Bóc tách thông số</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Hỗ trợ đủ 15 danh mục (Lõi PC, Mở rộng nội bộ, Màn hình &amp; Ngoại vi).
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSavePart} className="mt-2 flex flex-col gap-3">
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="field-label" htmlFor="adm-sku">
                  Mã SKU
                </label>
                <Input
                  id="adm-sku"
                  className="bg-background"
                  value={newSku}
                  onChange={(e) => setNewSku(e.target.value)}
                  required
                />
              </div>
              <div>
                <label className="field-label" htmlFor="adm-cat">
                  Loại linh kiện
                </label>
                <Select
                  value={newCategory}
                  onValueChange={(v) => setNewCategory(v as ComponentCategory)}
                >
                  <SelectTrigger id="adm-cat" className="h-9 w-full rounded-md border-input bg-background px-3 text-sm">
                    <SelectValue placeholder="Chọn loại linh kiện" />
                  </SelectTrigger>
                  <SelectContent className="min-w-[240px]">
                    {CATEGORY_GROUPS.map((group, idx) => (
                      <div key={group.tier}>
                        {idx > 0 && <SelectSeparator />}
                        <SelectGroup>
                          <SelectLabel>{TIER_LABELS[group.tier]}</SelectLabel>
                          {group.categories.map((c) => (
                            <SelectItem key={c} value={c} className="pl-4">
                              {CATEGORY_SHORT[c]}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </div>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div>
              <label className="field-label" htmlFor="adm-name">
                Tên sản phẩm
              </label>
              <Input
                id="adm-name"
                className="bg-background"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                required
              />
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="field-label" htmlFor="adm-brand">
                  Hãng
                </label>
                <Input
                  id="adm-brand"
                  className="bg-background"
                  value={newBrand}
                  onChange={(e) => setNewBrand(e.target.value)}
                  required
                />
              </div>
              <div>
                <label className="field-label" htmlFor="adm-price">
                  Giá (VND)
                </label>
                <Input
                  id="adm-price"
                  className="mono bg-background"
                  type="text"
                  inputMode="numeric"
                  placeholder="vd: 8.500.000"
                  value={newPrice}
                  onChange={(e) => setNewPrice(formatNumericInput(e.target.value))}
                  required
                />
              </div>
              <div>
                <label className="field-label" htmlFor="adm-stock">
                  Tồn kho
                </label>
                <Input
                  id="adm-stock"
                  className="mono bg-background"
                  type="text"
                  inputMode="numeric"
                  placeholder="vd: 10"
                  value={newStock}
                  onChange={(e) => setNewStock(formatNumericInput(e.target.value))}
                  required
                />
              </div>
            </div>

            <div>
              <label className="field-label" htmlFor="adm-raw">
                Dán mô tả thông số thô (tùy chọn)
              </label>
              <Textarea
                id="adm-raw"
                className="bg-background"
                rows={3}
                placeholder="Ví dụ: Socket AM5, TDP 65W, DDR5..."
                value={rawSpecText}
                onChange={(e) => setRawSpecText(e.target.value)}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-2 rounded-full"
                disabled={!rawSpecText.trim() || extractMutation.isPending}
                onClick={() => extractMutation.mutate()}
              >
                <Wand2 size={14} aria-hidden="true" />
                <span>Tự điền thông số từ mô tả</span>
              </Button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="field-label" htmlFor="adm-socket">
                  Socket (nếu có)
                </label>
                <Input
                  id="adm-socket"
                  className="bg-background"
                  value={extractedSocket}
                  onChange={(e) => setExtractedSocket(e.target.value)}
                />
              </div>
              <div>
                <label className="field-label" htmlFor="adm-tdp">
                  Công suất TDP (W)
                </label>
                <Input
                  id="adm-tdp"
                  className="mono bg-background"
                  type="number"
                  min={0}
                  value={extractedTdp}
                  onChange={(e) => setExtractedTdp(e.target.value)}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="field-label" htmlFor="adm-img-url">
                  Đường dẫn ảnh (tùy chọn)
                </label>
                <div className="flex items-center gap-2.5">
                  <PartThumbSm
                    category={newCategory}
                    imageUrl={newImageUrl.trim() || defaultImageUrlForCategory(newCategory)}
                    alt="Xem trước ảnh linh kiện"
                  />
                  <Input
                    id="adm-img-url"
                    className="bg-background text-xs"
                    placeholder={defaultImageUrlForCategory(newCategory)}
                    value={newImageUrl}
                    onChange={(e) => setNewImageUrl(e.target.value)}
                  />
                </div>
              </div>
              <label className="mt-5 inline-flex h-9 cursor-pointer items-center gap-2 rounded-md border border-input bg-background px-3 text-xs font-medium text-foreground">
                <Switch checked={newSpecVerified} onCheckedChange={setNewSpecVerified} />
                <span>Đã kiểm duyệt thông số</span>
              </label>
            </div>

            {Object.keys(extractedSpecs).length > 0 && (
              <div className="rounded-lg border border-border bg-secondary/40 p-2.5 text-[11.5px] text-muted-foreground">
                <div className="mb-1 font-semibold text-foreground">
                  Thông số đã bóc tách (kiểm tra trước khi lưu):
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {Object.entries(extractedSpecs).map(([k, v]) => (
                    <span
                      key={k}
                      className="rounded-full border border-border bg-background px-2 py-0.5 text-[11px] text-foreground"
                    >
                      {k}: <strong>{String(v)}</strong>
                    </span>
                  ))}
                </div>
              </div>
            )}

            <DialogFooter className="mt-2 gap-2">
              <Button type="button" variant="outline" onClick={() => setAddDialogOpen(false)}>
                Hủy
              </Button>
              <Button type="submit" disabled={createPartMutation.isPending}>
                {createPartMutation.isPending ? 'Đang lưu...' : 'Lưu vào kho'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Centered Dialog 2: Edit Component Details */}
      <Dialog open={Boolean(editingPart)} onOpenChange={(open) => !open && setEditingPart(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto border-border bg-card text-card-foreground sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle>Cập nhật thông tin linh kiện</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              {editingPart?.externalSku ?? editingPart?.name}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveEdit} className="mt-2 flex flex-col gap-3">
            <div>
              <label className="field-label" htmlFor="edit-name">
                Tên sản phẩm
              </label>
              <Input
                id="edit-name"
                className="bg-background"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="field-label" htmlFor="edit-price">
                  Giá niêm yết (VND)
                </label>
                <Input
                  id="edit-price"
                  type="text"
                  inputMode="numeric"
                  placeholder="vd: 5.490.000"
                  className="mono bg-background"
                  value={editPrice}
                  onChange={(e) => setEditPrice(formatNumericInput(e.target.value))}
                  required
                />
              </div>
              <div>
                <label className="field-label" htmlFor="edit-stock">
                  Số lượng tồn kho
                </label>
                <Input
                  id="edit-stock"
                  type="text"
                  inputMode="numeric"
                  placeholder="vd: 10"
                  className="mono bg-background"
                  value={editStock}
                  onChange={(e) => setEditStock(formatNumericInput(e.target.value))}
                  required
                />
              </div>
            </div>
            <div className="grid grid-cols-1 gap-2.5">
              <div>
                <label className="field-label" htmlFor="edit-image">
                  Đường dẫn ảnh
                </label>
                <div className="flex items-center gap-2.5">
                  <PartThumbSm
                    category={editingPart?.category ?? 'CPU'}
                    imageUrl={editImageUrl.trim() || defaultImageUrlForCategory(editingPart?.category ?? 'CPU')}
                    alt="Xem trước ảnh linh kiện"
                  />
                  <Input
                    id="edit-image"
                    className="bg-background text-xs"
                    value={editImageUrl}
                    onChange={(e) => setEditImageUrl(e.target.value)}
                  />
                </div>
              </div>
            </div>
            {editingPart?.category === 'RAM' && (
              <div className="grid grid-cols-3 gap-2.5 rounded-lg border border-border bg-secondary/30 p-3">
                <div>
                  <label className="field-label" htmlFor="edit-ram-speed">
                    Bus RAM (MHz)
                  </label>
                  <Input
                    id="edit-ram-speed"
                    type="number"
                    min={1600}
                    max={12000}
                    placeholder="vd: 6000"
                    className="mono bg-background"
                    value={editRamSpeedMhz}
                    onChange={(e) => setEditRamSpeedMhz(e.target.value)}
                  />
                </div>
                <div>
                  <label className="field-label" htmlFor="edit-ram-cl">
                    Độ trễ (CL)
                  </label>
                  <Input
                    id="edit-ram-cl"
                    type="number"
                    min={10}
                    max={60}
                    placeholder="vd: 30"
                    className="mono bg-background"
                    value={editCasLatency}
                    onChange={(e) => setEditCasLatency(e.target.value)}
                  />
                </div>
                <label className="mt-5 inline-flex h-9 cursor-pointer items-center gap-2 rounded-md border border-input bg-background px-2.5 text-xs font-medium text-foreground">
                  <Switch
                    id="edit-ram-ecc"
                    checked={editIsEcc}
                    onCheckedChange={setEditIsEcc}
                  />
                  <span>Hỗ trợ ECC</span>
                </label>
              </div>
            )}
            <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-md border border-input bg-background px-3 text-xs font-medium text-foreground">
              <Switch checked={editSpecVerified} onCheckedChange={setEditSpecVerified} />
              <span>Đã kiểm duyệt thông số</span>
            </label>
            {(editingPart?.category === 'CPU' || editingPart?.category === 'GPU') && (
              <div className="rounded-lg border border-border bg-secondary/40 p-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium text-muted-foreground">
                    Điểm hiệu năng
                  </span>
                  <StatusPill
                    tone={
                      editingPart.benchmarkScore == null
                        ? 'warn'
                        : editingPart.isEstimated
                          ? 'warn'
                          : 'ok'
                    }
                    label={
                      editingPart.benchmarkScore == null
                        ? 'Chưa có dữ liệu'
                        : editingPart.isEstimated
                          ? 'Ước lượng'
                          : 'Chuẩn'
                    }
                  />
                </div>
                <div className="mono mt-1.5 text-[15px] font-semibold text-foreground">
                  {editingPart.benchmarkScore != null
                    ? editingPart.benchmarkScore.toLocaleString('vi-VN')
                    : '—'}
                </div>
              </div>
            )}

            <DialogFooter className="mt-2 gap-2">
              <Button type="button" variant="outline" onClick={() => setEditingPart(null)}>
                Hủy
              </Button>
              <Button type="submit" disabled={updatePartMutation.isPending}>
                {updatePartMutation.isPending ? 'Đang cập nhật...' : 'Lưu thay đổi'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Centered Dialog 3: Order Detail Inspector with 5-Step Progress */}
      <Dialog open={Boolean(selectedOrderId)} onOpenChange={(open) => !open && setSelectedOrderId(null)}>
        <DialogContent className="max-h-[88vh] overflow-y-auto border-border bg-card text-card-foreground sm:max-w-[580px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <span>Chi tiết đơn hàng</span>
              <span className="mono text-[var(--accent-text)]">
                {orderDetailQuery.data?.orderCode ?? ''}
              </span>
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Kiểm tra danh sách linh kiện, tiến độ xử lý và thông tin giao nhận.
            </DialogDescription>
          </DialogHeader>

          {orderDetailQuery.isLoading && (
            <div className="py-6 text-center text-sm text-muted-foreground" role="status" aria-busy="true">
              Đang tải chi tiết đơn hàng...
            </div>
          )}

          {orderDetailQuery.isError && (
            <div
              className="mt-2 rounded-lg border border-[var(--err)]/40 bg-[var(--err-soft)] p-3 text-sm text-[var(--err)]"
              role="alert"
            >
              Không tải được chi tiết đơn hàng.
            </div>
          )}

          {orderDetailQuery.data && (
            <div className="mt-2 flex flex-col gap-4">
              {/* 5-Step Progress Tracker */}
              {orderStepIndex(orderDetailQuery.data.orderStatus) >= 0 && (
                <div className="grid grid-cols-5 gap-2 text-center text-[11px]">
                  {ORDER_STEP_LABELS.map((lbl, idx) => {
                    const active = idx <= orderStepIndex(orderDetailQuery.data!.orderStatus);
                    return (
                      <div key={lbl} className="flex flex-col items-center gap-1">
                        <div className={`h-2 w-full rounded-full ${active ? 'bg-primary' : 'bg-[var(--bar-track)]'}`} />
                        <span className={active ? 'font-semibold text-foreground' : 'text-muted-foreground'}>
                          {lbl}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="rounded-xl bg-secondary/60 p-3.5 text-xs">
                <div className="text-foreground">
                  <strong>SĐT:</strong> {orderDetailQuery.data.phone}
                </div>
                <div className="mt-1 text-muted-foreground">
                  <strong>Địa chỉ:</strong> {orderDetailQuery.data.shippingAddress}
                </div>
                {orderDetailQuery.data.note && (
                  <div className="mt-1 text-muted-foreground">
                    <strong>Ghi chú:</strong> {orderDetailQuery.data.note}
                  </div>
                )}
                <div className="mt-1.5 text-[var(--accent-text)]">
                  <strong>Tổng tiền:</strong>{' '}
                  <span className="mono font-semibold">
                    {formatVnd(orderDetailQuery.data.totalAmountVnd)}
                  </span>
                </div>
              </div>

              <div className="divide-y divide-border border-y border-border">
                {orderDetailQuery.data.items.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2 py-2.5 text-xs"
                  >
                    <div>
                      <div className="font-medium text-foreground">{item.componentNameSnapshot}</div>
                      <div className="text-muted-foreground">Số lượng: {item.quantity}</div>
                    </div>
                    <span className="mono font-semibold text-foreground">
                      {formatVnd(item.unitPriceVnd * item.quantity)}
                    </span>
                  </div>
                ))}
              </div>

              {(orderDetailQuery.data.carrier || orderDetailQuery.data.trackingCode) && (
                <div className="rounded-xl border border-border bg-secondary/40 p-3 text-xs">
                  <div className="font-semibold text-foreground">Thông tin vận chuyển</div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-muted-foreground">
                    <span>
                      ĐVVC: <strong className="text-foreground">{orderDetailQuery.data.carrier ?? '—'}</strong>
                    </span>
                    {orderDetailQuery.data.trackingCode && (
                      <span>
                        Mã vận đơn:{' '}
                        <strong className="code-mono text-foreground">
                          {orderDetailQuery.data.trackingCode}
                        </strong>
                      </span>
                    )}
                    {orderDetailQuery.data.eta && (
                      <span>
                        Dự kiến: <strong className="text-foreground">{orderDetailQuery.data.eta}</strong>
                      </span>
                    )}
                  </div>
                </div>
              )}

              {orderDetailQuery.data.statusHistories &&
                orderDetailQuery.data.statusHistories.length > 0 && (
                  <div className="rounded-xl border border-border bg-secondary/40 p-3 text-xs">
                    <div className="mb-2 font-semibold text-foreground">Nhật ký trạng thái</div>
                    <ol className="m-0 flex list-none flex-col gap-2 border-l border-border pl-3.5">
                      {orderDetailQuery.data.statusHistories.map((h) => {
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

              {orderDetailQuery.data.orderStatus === 'ASSEMBLING' && (
                <div className="rounded-xl border border-border bg-secondary/50 p-3.5 text-xs">
                  <div className="mb-2 font-semibold text-foreground">
                    Thông tin bàn giao vận chuyển (chuyển sang Đang giao)
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <div>
                      <label className="field-label" htmlFor="adm-ship-carrier">
                        Đơn vị vận chuyển
                      </label>
                      <select
                        id="adm-ship-carrier"
                        className="h-8 w-full rounded-md border border-input bg-background px-2.5 text-xs text-foreground outline-none transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                        value={shipCarrier}
                        onChange={(e) => setShipCarrier(e.target.value)}
                      >
                        {SHIPPING_CARRIERS.map((carrier) => (
                          <option key={carrier} value={carrier}>
                            {carrier}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="field-label" htmlFor="adm-ship-code">
                        Mã vận đơn
                      </label>
                      <Input
                        id="adm-ship-code"
                        className="code-mono h-8 bg-background text-xs"
                        value={shipTrackingCode}
                        onChange={(e) => setShipTrackingCode(e.target.value)}
                        placeholder="VD: GHTK889912"
                      />
                    </div>
                    <div>
                      <label className="field-label" htmlFor="adm-ship-eta">
                        Dự kiến giao
                      </label>
                      <Input
                        id="adm-ship-eta"
                        className="h-8 bg-background text-xs"
                        value={shipEta}
                        onChange={(e) => setShipEta(e.target.value)}
                        placeholder="VD: 2–3 ngày"
                      />
                    </div>
                  </div>
                </div>
              )}

              <DialogFooter className="flex-wrap gap-2">
                {orderDetailQuery.data.orderStatus === 'PENDING_CONFIRMATION' && (
                  <Button
                    type="button"
                    size="sm"
                    disabled={updateOrderStatusMutation.isPending}
                    onClick={() => requestAdminConfirmOrder(orderDetailQuery.data!)}
                  >
                    <CheckCircle2 size={14} />
                    <span>Xác nhận đơn</span>
                  </Button>
                )}

                {orderDetailQuery.data.orderStatus === 'CONFIRMED' && (
                  <Button
                    type="button"
                    size="sm"
                    disabled={updateOrderStatusMutation.isPending}
                    onClick={() =>
                      updateOrderStatusMutation.mutate({
                        orderId: orderDetailQuery.data!.id,
                        status: 'ASSEMBLING',
                        note: 'Bắt đầu lắp ráp và kiểm tra phần cứng',
                      })
                    }
                  >
                    <Wrench size={14} />
                    <span>Chuyển đang lắp ráp</span>
                  </Button>
                )}

                {orderDetailQuery.data.orderStatus === 'ASSEMBLING' && (
                  <Button
                    type="button"
                    size="sm"
                    disabled={
                      updateOrderStatusMutation.isPending ||
                      !shipCarrier.trim() ||
                      !shipTrackingCode.trim() ||
                      !shipEta.trim()
                    }
                    onClick={() =>
                      updateOrderStatusMutation.mutate({
                        orderId: orderDetailQuery.data!.id,
                        status: 'SHIPPING',
                        carrier: shipCarrier.trim(),
                        trackingCode: shipTrackingCode.trim(),
                        eta: shipEta.trim(),
                      })
                    }
                  >
                    <Truck size={14} />
                    <span>Bàn giao vận chuyển</span>
                  </Button>
                )}

                {orderDetailQuery.data.orderStatus === 'SHIPPING' && (
                  <Button
                    type="button"
                    size="sm"
                    disabled={updateOrderStatusMutation.isPending}
                    onClick={() => requestAdminDeliverOrder(orderDetailQuery.data!)}
                  >
                    <CheckCircle2 size={14} />
                    <span>Hoàn tất đã giao</span>
                  </Button>
                )}

                <Button type="button" size="sm" variant="outline" onClick={() => setSelectedOrderId(null)}>
                  Đóng
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Centered Dialog 4: Batch JSON / CSV Import */}
      <Dialog open={importDialogOpen} onOpenChange={setImportDialogOpen}>
        <DialogContent className="max-h-[90vh] overflow-x-hidden overflow-y-auto border-border bg-card text-card-foreground sm:max-w-[600px]">
          <DialogHeader className="min-w-0">
            <DialogTitle>Nhập hàng loạt linh kiện (JSON / CSV)</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Dán nội dung hoặc chọn file .json / .csv (tối đa 200 linh kiện mỗi lần). Thông số đã duyệt sẽ được bảo toàn nếu file nhập chưa kiểm duyệt.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleImportSubmit} className="mt-2 flex min-w-0 flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex rounded-full border border-border bg-secondary p-0.5">
                {(['json', 'csv'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setImportMode(mode)}
                    className={`h-7 rounded-full px-3.5 text-xs font-medium transition-colors ${
                      importMode === mode
                        ? 'bg-card font-semibold text-foreground shadow-sm'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {mode.toUpperCase()}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const isCsv = importMode === 'csv';
                    const sample = isCsv
                      ? `externalSku,name,brand,category,priceVnd,stockQuantity,imageUrl\nCPU-INT-12100,Intel Core i3-12100,Intel,CPU,2890000,10,/assets/parts/cpu.svg`
                      : JSON.stringify(
                          {
                            sourceName: 'Sample Batch',
                            items: [
                              {
                                externalSku: 'CPU-INT-12100',
                                name: 'Intel Core i3-12100',
                                brand: 'Intel',
                                category: 'CPU',
                                priceVnd: 2890000,
                                stockQuantity: 10,
                                imageUrl: '/assets/parts/cpu.svg',
                              },
                            ],
                          },
                          null,
                          2,
                        );
                    const blob = new Blob([sample], {
                      type: isCsv ? 'text/csv;charset=utf-8' : 'application/json;charset=utf-8',
                    });
                    const url = URL.createObjectURL(blob);
                    const link = document.createElement('a');
                    link.href = url;
                    link.download = isCsv ? 'mau-linh-kien.csv' : 'mau-linh-kien.json';
                    document.body.appendChild(link);
                    link.click();
                    document.body.removeChild(link);
                    URL.revokeObjectURL(url);
                  }}
                  className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-input bg-background px-3 text-xs font-medium text-foreground hover:border-primary"
                >
                  <Download size={12} aria-hidden="true" />
                  <span>Tải file mẫu (.{importMode})</span>
                </button>
                <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-input bg-background px-3 text-xs font-medium text-foreground hover:border-primary">
                  <Upload size={12} aria-hidden="true" />
                  <span>Chọn file .json / .csv</span>
                  <input
                    type="file"
                    accept=".json,.csv,.txt"
                    className="sr-only"
                    onChange={(e) => handleImportFileChange(e.target.files?.[0] ?? null)}
                  />
                </label>
              </div>
            </div>

            {importMode === 'json' ? (
              <div className="min-w-0">
                <label className="field-label" htmlFor="adm-import-json">
                  Dữ liệu JSON
                </label>
                <Textarea
                  id="adm-import-json"
                  className="code-mono [field-sizing:fixed] h-48 w-full min-w-0 resize-y overflow-auto break-words bg-background text-xs leading-relaxed"
                  placeholder={`{\n  "sourceName": "Batch",\n  "items": [\n    {\n      "externalSku": "CPU-EXAMPLE-01",\n      "name": "Tên linh kiện",\n      "brand": "Intel",\n      "category": "CPU",\n      "priceVnd": 3500000,\n      "stockQuantity": 10,\n      "imageUrl": "/assets/parts/cpu.svg"\n    }\n  ]\n}`}
                  value={importJsonText}
                  onChange={(e) => setImportJsonText(e.target.value)}
                  required
                />
              </div>
            ) : (
              <div className="min-w-0">
                <label className="field-label" htmlFor="adm-import-csv">
                  Dữ liệu CSV (mảng nối bằng dấu |)
                </label>
                <Textarea
                  id="adm-import-csv"
                  className="code-mono [field-sizing:fixed] h-48 w-full min-w-0 resize-y overflow-auto break-words bg-background text-xs leading-relaxed"
                  placeholder={`externalSku,name,brand,category,priceVnd,stockQuantity,imageUrl\nMON-LG-27-144,LG 27 UltraGear,LG,MONITOR,4990000,10,/assets/parts/case.svg`}
                  value={importCsvText}
                  onChange={(e) => setImportCsvText(e.target.value)}
                  required
                />
              </div>
            )}

            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" onClick={() => setImportDialogOpen(false)}>
                Hủy
              </Button>
              <Button type="submit" disabled={importBatchMutation.isPending}>
                {importBatchMutation.isPending ? 'Đang nhập...' : 'Nhập vào kho'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* AlertDialog: Admin Cancel Order with Required Reason (BR-009, BR-010) */}
      <Dialog
        open={Boolean(cancelOrderTarget)}
        onOpenChange={(open) => {
          if (!open) {
            setCancelOrderTarget(null);
            setCancelOrderReason('');
            setCancelReasonError(null);
          }
        }}
      >
        <DialogContent
          role="alertdialog"
          className="border-border bg-card text-card-foreground sm:max-w-[460px]"
        >
          <DialogHeader>
            <DialogTitle className="text-[var(--err)]">
              Hủy đơn {cancelOrderTarget?.orderCode} &amp; Hoàn kho
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Đơn hàng sẽ chuyển sang trạng thái Đã hủy và toàn bộ tồn kho linh kiện đã giữ sẽ được hoàn trả tự động.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleConfirmCancelOrder} className="mt-1 flex flex-col gap-3">
            <div>
              <label className="field-label" htmlFor="adm-cancel-reason">
                Lý do hủy đơn <span className="text-[var(--err)]">*</span>
              </label>
              <Input
                id="adm-cancel-reason"
                className="h-9 bg-background text-xs"
                value={cancelOrderReason}
                onChange={(e) => {
                  setCancelOrderReason(e.target.value);
                  if (cancelReasonError) setCancelReasonError(null);
                }}
                placeholder="VD: Khách yêu cầu đổi cấu hình / tạm hết linh kiện"
                autoFocus
              />
              {cancelReasonError && (
                <p className="mt-1.5 mb-0 text-xs text-[var(--err)]" role="alert">
                  {cancelReasonError}
                </p>
              )}
            </div>
            <DialogFooter className="gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setCancelOrderTarget(null);
                  setCancelOrderReason('');
                  setCancelReasonError(null);
                }}
              >
                Quay lại
              </Button>
              <Button
                type="submit"
                variant="destructive"
                disabled={!cancelOrderReason.trim() || updateOrderStatusMutation.isPending}
              >
                {updateOrderStatusMutation.isPending ? 'Đang xử lý...' : 'Hủy & Hoàn kho'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* AlertDialog: Confirm Admin Order Action (BR-010) */}
      <Dialog
        open={Boolean(orderConfirmAction)}
        onOpenChange={(open) => !open && setOrderConfirmAction(null)}
      >
        <DialogContent
          role="alertdialog"
          className="border-border bg-card text-card-foreground sm:max-w-[440px]"
        >
          <DialogHeader>
            <DialogTitle>{orderConfirmAction?.title}</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              {orderConfirmAction?.description}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="mt-2 gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setOrderConfirmAction(null)}
            >
              Quay lại
            </Button>
            <Button
              type="button"
              variant={orderConfirmAction?.destructive ? 'destructive' : 'default'}
              disabled={updateOrderStatusMutation.isPending}
              onClick={() => orderConfirmAction?.onConfirm()}
            >
              {orderConfirmAction?.confirmLabel}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* AlertDialog: Confirm Soft-Delete / Hide Component (BR-010) */}
      <Dialog
        open={Boolean(softDeleteTarget)}
        onOpenChange={(open) => !open && setSoftDeleteTarget(null)}
      >
        <DialogContent
          role="alertdialog"
          className="border-border bg-card text-card-foreground sm:max-w-[440px]"
        >
          <DialogHeader>
            <DialogTitle>Xác nhận ẩn linh kiện</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Bạn có chắc muốn ẩn <strong>{softDeleteTarget?.name}</strong> khỏi gian hàng và công cụ tư vấn? Lịch sử cấu hình và đơn hàng cũ vẫn được bảo toàn; bạn có thể khôi phục bất cứ lúc nào.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="mt-2 gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setSoftDeleteTarget(null)}
            >
              Hủy
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={softDeleteMutation.isPending}
              onClick={() => softDeleteTarget && softDeleteMutation.mutate(softDeleteTarget.id)}
            >
              {softDeleteMutation.isPending ? 'Đang ẩn...' : 'Xác nhận ẩn'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <PrintableDocumentDialog document={printDoc} onClose={() => setPrintDoc(null)} />
    </div>
  );
}
