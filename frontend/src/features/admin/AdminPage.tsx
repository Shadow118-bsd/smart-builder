import { useMemo, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowRight,
  Wand2,
  Plus,
  Search,
  Pencil,
  Eye,
  ShieldAlert,
  CheckCircle2,
  Upload,
} from 'lucide-react';
import { apiRequest, ApiClientError } from '../../lib/api-client';
import {
  CATEGORY_SHORT,
  formatVnd,
  friendlyOrderStatus,
  friendlyPaymentStatus,
  getSlotGroup,
  TIER_LABELS,
} from '../../lib/format';
import type { ComponentCategory, ComponentItem, OrderView } from '../../lib/types';
import { useAppStore } from '../../stores/app-store';
import { StatusPill } from '../../components/StatusPill';
import { PartThumbSm } from '../../components/ProductThumb';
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

const SELECT_CLS =
  'h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm text-foreground outline-none transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50';

const ALL_CATEGORIES: ComponentCategory[] = [
  'CPU',
  'MAINBOARD',
  'RAM',
  'GPU',
  'PSU',
  'CASE',
  'COOLER',
  'SSD',
  'HDD',
  'CASE_FAN',
  'EXPANSION_CARD',
  'MONITOR',
  'KEYBOARD',
  'MOUSE',
  'AUDIO',
];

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

const CHART_SERIES = {
  '7d': {
    labels: ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'],
    bundles: [18.4, 24.5, 21.0, 29.8, 34.2, 41.5, 36.8],
    singles: [6.2, 8.1, 7.4, 9.5, 11.2, 13.8, 10.6],
    summary: 'Tổng 7 ngày gần nhất: 273,0 triệu ₫ · 75% đến từ Bộ PC đồng bộ',
  },
  '30d': {
    labels: ['Tuần 1', 'Tuần 2', 'Tuần 3', 'Tuần 4'],
    bundles: [148.0, 182.5, 206.2, 234.0],
    singles: [48.2, 54.0, 62.5, 71.8],
    summary: 'Tổng 30 ngày gần nhất: 1,007 tỷ ₫ · 76% đến từ Bộ PC đồng bộ',
  },
} as const;

function RevenueAreaChart({ period }: { period: '7d' | '30d' }) {
  const data = CHART_SERIES[period];
  const width = 640;
  const height = 180;
  const padX = 28;
  const padY = 18;
  const maxVal = Math.max(...data.bundles, ...data.singles) * 1.15;

  const toPoints = (vals: readonly number[]) =>
    vals.map((v, i) => {
      const x = padX + (i * (width - padX * 2)) / Math.max(1, vals.length - 1);
      const y = height - padY - (v / maxVal) * (height - padY * 2);
      return { x, y, v };
    });

  const bundlePts = toPoints(data.bundles);
  const singlePts = toPoints(data.singles);
  const linePath = (pts: Array<{ x: number; y: number }>) =>
    pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const areaPath = (pts: Array<{ x: number; y: number }>) => {
    const first = pts[0]!;
    const last = pts[pts.length - 1]!;
    return `${linePath(pts)} L ${last.x.toFixed(1)} ${(height - padY).toFixed(1)} L ${first.x.toFixed(1)} ${(height - padY).toFixed(1)} Z`;
  };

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
        <path d={areaPath(bundlePts)} fill="url(#spcRevFill)" />
        <path d={linePath(bundlePts)} fill="none" stroke="var(--primary)" strokeWidth="2.2" />

        {/* Single Components Line */}
        <path
          d={linePath(singlePts)}
          fill="none"
          stroke="var(--muted-foreground)"
          strokeWidth="1.6"
          strokeDasharray="4 3"
        />

        {/* Data Dots & X Axis Labels */}
        {bundlePts.map((pt, idx) => (
          <g key={data.labels[idx]}>
            <circle cx={pt.x} cy={pt.y} r="3.5" fill="var(--card)" stroke="var(--primary)" strokeWidth="2" />
            <text
              x={pt.x}
              y={height + 10}
              textAnchor="middle"
              fill="var(--muted-foreground)"
              fontSize="11"
            >
              {data.labels[idx]}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

export function AdminPage() {
  const queryClient = useQueryClient();
  const { user, adminSection, setAdminSection, setAuthModalOpen, showToast } = useAppStore();

  const [chartPeriod, setChartPeriod] = useState<'7d' | '30d'>('7d');
  const [onlyLowStock, setOnlyLowStock] = useState(false);
  const [catFilter, setCatFilter] = useState<'ALL' | ComponentCategory>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const [orderStatusFilter, setOrderStatusFilter] = useState<string>('ALL');

  const [addDialogOpen, setAddDialogOpen] = useState(false);
  const [importDialogOpen, setImportDialogOpen] = useState(false);
  const [importJsonText, setImportJsonText] = useState('');
  const [editingPart, setEditingPart] = useState<ComponentItem | null>(null);
  const [editPrice, setEditPrice] = useState(0);
  const [editStock, setEditStock] = useState(0);
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);

  const [newSku, setNewSku] = useState('');
  const [newName, setNewName] = useState('');
  const [newBrand, setNewBrand] = useState('');
  const [newCategory, setNewCategory] = useState<ComponentCategory>('GPU');
  const [newPrice, setNewPrice] = useState(8_500_000);
  const [newStock, setNewStock] = useState(10);
  const [rawSpecText, setRawSpecText] = useState('');
  const [extractedSocket, setExtractedSocket] = useState('');
  const [extractedTdp, setExtractedTdp] = useState('');

  const isAdmin = user?.role === 'ADMIN';

  const catalogQuery = useQuery({
    queryKey: ['admin-catalog'],
    queryFn: ({ signal }) => apiRequest<{ items: ComponentItem[] }>('/catalog/components', { signal }),
    enabled: isAdmin,
  });

  const ordersQuery = useQuery({
    queryKey: ['admin-orders'],
    queryFn: ({ signal }) => apiRequest<{ items: OrderView[] }>('/orders', { signal }),
    enabled: isAdmin,
  });

  const orderDetailQuery = useQuery({
    queryKey: ['admin-order-detail', selectedOrderId],
    queryFn: ({ signal }) => apiRequest<OrderView>(`/orders/${selectedOrderId}`, { signal }),
    enabled: isAdmin && Boolean(selectedOrderId),
  });

  const extractMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ extracted: { socket: string | null; tdpWatts: number | null } }>(
        '/catalog/extract-spec',
        {
          method: 'POST',
          body: JSON.stringify({ rawSpecText, category: newCategory }),
        },
      ),
    onSuccess: (res) => {
      if (res.extracted.socket) setExtractedSocket(res.extracted.socket);
      if (res.extracted.tdpWatts) setExtractedTdp(String(res.extracted.tdpWatts));
      showToast('Đã trích xuất thông số từ mô tả, vui lòng kiểm tra trước khi lưu');
    },
    onError: (err) =>
      showToast(err instanceof ApiClientError ? err.message : 'Không trích xuất được thông số'),
  });

  const createPartMutation = useMutation({
    mutationFn: () =>
      apiRequest('/catalog/components', {
        method: 'POST',
        body: JSON.stringify({
          externalSku: newSku.trim(),
          name: newName.trim(),
          brand: newBrand.trim(),
          category: newCategory,
          priceVnd: newPrice,
          stockQuantity: newStock,
          imageUrl: `/assets/parts/${newCategory.toLowerCase()}.svg`,
          specVerified: false,
          ...(extractedSocket.trim() ? { socket: extractedSocket.trim() } : {}),
          ...(extractedTdp ? { tdpWatts: Number(extractedTdp) } : {}),
        }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin-catalog'] });
      void queryClient.invalidateQueries({ queryKey: ['catalog'] });
      setAddDialogOpen(false);
      setNewSku('');
      setNewName('');
      setNewBrand('');
      setNewPrice(8_500_000);
      setNewStock(10);
      setRawSpecText('');
      setExtractedSocket('');
      setExtractedTdp('');
      showToast('Đã thêm linh kiện mới vào kho');
    },
    onError: (err) => showToast(err instanceof ApiClientError ? err.message : 'Thêm linh kiện thất bại'),
  });

  const importBatchMutation = useMutation({
    mutationFn: (payload: unknown) =>
      apiRequest<{ inserted?: number; updated?: number }>('/catalog/import', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin-catalog'] });
      void queryClient.invalidateQueries({ queryKey: ['catalog'] });
      setImportDialogOpen(false);
      setImportJsonText('');
      showToast('Đã nhập danh sách linh kiện vào kho');
    },
    onError: (err) => showToast(err instanceof ApiClientError ? err.message : 'Nhập JSON thất bại'),
  });

  const updatePartMutation = useMutation({
    mutationFn: ({ id, priceVnd, stockQuantity }: { id: string; priceVnd: number; stockQuantity: number }) =>
      apiRequest(`/catalog/components/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ priceVnd, stockQuantity }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin-catalog'] });
      void queryClient.invalidateQueries({ queryKey: ['catalog'] });
      setEditingPart(null);
      showToast('Đã cập nhật giá và tồn kho linh kiện');
    },
    onError: (err) =>
      showToast(err instanceof ApiClientError ? err.message : 'Không thể cập nhật linh kiện'),
  });

  const confirmOrderMutation = useMutation({
    mutationFn: (orderId: string) => apiRequest(`/orders/${orderId}/confirm`, { method: 'POST' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-order-detail'] });
      showToast('Đã xác nhận đóng gói đơn hàng');
    },
    onError: (err) =>
      showToast(err instanceof ApiClientError ? err.message : 'Không thể xác nhận đơn hàng'),
  });

  const allParts = catalogQuery.data?.items ?? [];
  const allOrders = ordersQuery.data?.items ?? [];

  const filteredParts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allParts.filter((p) => {
      if (catFilter !== 'ALL' && p.category !== catFilter) return false;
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
  }, [allParts, catFilter, onlyLowStock, searchQuery]);

  const filteredOrders = useMemo(() => {
    if (orderStatusFilter === 'ALL') return allOrders;
    return allOrders.filter((o) => o.orderStatus === orderStatusFilter);
  }, [allOrders, orderStatusFilter]);

  const lowStockCount = allParts.filter((p) => p.stockQuantity <= 5).length;
  const pendingOrdersCount = allOrders.filter((o) => o.orderStatus === 'PENDING_CONFIRMATION').length;
  const activeOrders = allOrders.filter((o) => o.orderStatus !== 'CANCELLED');
  const activeOrdersRevenue = activeOrders.reduce((sum, o) => sum + o.totalAmountVnd, 0);
  const avgOrderValue = activeOrders.length > 0 ? Math.round(activeOrdersRevenue / activeOrders.length) : 0;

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
    createPartMutation.mutate();
  }

  function handleSaveEdit(e: FormEvent) {
    e.preventDefault();
    if (!editingPart) return;
    updatePartMutation.mutate({
      id: editingPart.id,
      priceVnd: editPrice,
      stockQuantity: editStock,
    });
  }

  function handleImportSubmit(e: FormEvent) {
    e.preventDefault();
    try {
      const parsed = JSON.parse(importJsonText);
      const body = Array.isArray(parsed) ? { sourceName: 'Admin JSON', items: parsed } : parsed;
      importBatchMutation.mutate(body);
    } catch {
      showToast('Nội dung JSON chưa đúng định dạng');
    }
  }

  return (
    <div className="flex flex-col gap-5">
      {/* 4 Uniform KPI Cards Matching preview.html dashboard20 */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-[14px] bg-card p-4">
          <div className="flex items-center justify-between gap-2 text-[12px] text-muted-foreground">
            <span>Doanh thu hiệu lực</span>
            <span className="mono rounded-full bg-[var(--ok-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--ok)]">
              +14,2%
            </span>
          </div>
          <div className="mono mt-2 text-[22px] font-bold tracking-tight text-foreground">
            {formatVnd(activeOrdersRevenue)}
          </div>
          <div className="mt-1 text-[11.5px] text-muted-foreground">Không tính đơn đã hủy</div>
        </div>

        <div className="rounded-[14px] bg-card p-4">
          <div className="flex items-center justify-between gap-2 text-[12px] text-muted-foreground">
            <span>Đơn chờ xác nhận</span>
            <span className="mono rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent-text)]">
              VietQR / COD
            </span>
          </div>
          <div className="mono mt-2 text-[22px] font-bold tracking-tight text-[var(--accent-text)]">
            {pendingOrdersCount}
          </div>
          <div className="mt-1 text-[11.5px] text-muted-foreground">Cần kiểm tra đóng gói</div>
        </div>

        <div className="rounded-[14px] bg-card p-4">
          <div className="flex items-center justify-between gap-2 text-[12px] text-muted-foreground">
            <span>Sắp/hết hàng (≤ 5)</span>
            <span className="mono rounded-full bg-[var(--warn-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--warn)]">
              Cần nhập
            </span>
          </div>
          <div className="mono mt-2 text-[22px] font-bold tracking-tight text-[var(--warn)]">
            {lowStockCount}
          </div>
          <div className="mt-1 text-[11.5px] text-muted-foreground">
            Trên tổng <span className="mono">{allParts.length}</span> SKU 3 tầng
          </div>
        </div>

        <div className="rounded-[14px] bg-card p-4">
          <div className="flex items-center justify-between gap-2 text-[12px] text-muted-foreground">
            <span>Giá trị đơn trung bình</span>
            <span className="mono rounded-full bg-[var(--ok-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--ok)]">
              PC &amp; Lẻ
            </span>
          </div>
          <div className="mono mt-2 text-[22px] font-bold tracking-tight text-foreground">
            {formatVnd(avgOrderValue)}
          </div>
          <div className="mt-1 text-[11.5px] text-muted-foreground">
            Trên {activeOrders.length} đơn hiệu lực
          </div>
        </div>
      </div>

      {/* TAB 1: OVERVIEW (dashboard20 Revenue Flow Chart + Recent Orders) */}
      {adminSection === 'overview' && (
        <div className="flex flex-col gap-5">
          <div className="rounded-[14px] bg-card p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="m-0 text-[15px] font-semibold text-foreground">
                  Biểu đồ dòng doanh thu
                </h2>
                <div className="mono mt-0.5 text-[12px] text-muted-foreground">
                  {CHART_SERIES[chartPeriod].summary}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-3">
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
                <div className="inline-flex gap-0.5 rounded-[8px] border border-border bg-secondary p-[3px]">
                  {(['7d', '30d'] as const).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setChartPeriod(p)}
                      className={`h-[28px] rounded-[6px] px-3 text-[12px] transition-all ${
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
            <RevenueAreaChart period={chartPeriod} />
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
        </div>
      )}

      {/* TAB 2: INVENTORY MANAGEMENT (All 15 Categories Across 3 Tiers) */}
      {adminSection === 'inventory' && (
        <div className="rounded-[14px] bg-card p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="m-0 text-[16px] font-semibold text-foreground">Kho linh kiện 3 tầng</h2>
              <div className="mt-0.5 text-[12px] text-muted-foreground">
                Quản lý toàn bộ {allParts.length} SKU: Lõi PC, Mở rộng nội bộ và Màn hình / Ngoại vi
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                title="Nhập hàng loạt (JSON)"
                aria-label="Nhập hàng loạt (JSON)"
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

            <select
              id="adm-cat-filter"
              aria-label="Lọc theo loại linh kiện"
              className="h-[34px] rounded-full border border-input bg-background px-3.5 text-[12.5px] font-medium text-foreground outline-none hover:border-primary"
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value as 'ALL' | ComponentCategory)}
            >
              <option value="ALL">Tất cả 15 loại</option>
              {ALL_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_SHORT[c]} ({TIER_LABELS[getSlotGroup(c)]})
                </option>
              ))}
            </select>

            <label className="inline-flex h-[34px] cursor-pointer items-center gap-2 rounded-full border border-input bg-background px-3 text-[12px] font-medium text-foreground">
              <Switch checked={onlyLowStock} onCheckedChange={setOnlyLowStock} />
              <span>Chỉ sắp hết (≤ 5)</span>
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
                  <TableHead>Mã SKU &amp; Linh kiện</TableHead>
                  <TableHead>Loại / Phân tầng</TableHead>
                  <TableHead>Tồn kho</TableHead>
                  <TableHead>Dữ liệu</TableHead>
                  <TableHead className="text-right">Giá bán</TableHead>
                  <TableHead className="text-right">Thao tác</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredParts.map((p) => {
                  const tier = getSlotGroup(p.category);
                  return (
                    <TableRow key={p.id}>
                      <TableCell>
                        <div className="flex max-w-[290px] items-center gap-2.5">
                          <PartThumbSm category={p.category} imageUrl={p.imageUrl} alt={p.name} />
                          <div className="min-w-0">
                            <div className="truncate font-medium text-foreground">{p.name}</div>
                            <div className="code-mono truncate text-[11px] text-muted-foreground">
                              {p.externalSku} · {p.brand}
                            </div>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        <div className="text-xs font-semibold text-foreground">
                          {CATEGORY_SHORT[p.category]}
                        </div>
                        <div className="text-[11px] text-muted-foreground">{TIER_LABELS[tier]}</div>
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        <StatusPill
                          tone={p.stockQuantity <= 0 ? 'err' : p.stockQuantity <= 5 ? 'warn' : 'ok'}
                          label={`${p.stockQuantity} chiếc`}
                        />
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        <StatusPill
                          tone={p.isEstimated ? 'warn' : 'ok'}
                          label={p.isEstimated ? 'Ước lượng' : 'Chuẩn'}
                        />
                      </TableCell>
                      <TableCell className="mono whitespace-nowrap text-right font-semibold text-[var(--accent-text)]">
                        {formatVnd(p.priceVnd)}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-right">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-7 rounded-full px-3 text-xs"
                          onClick={() => {
                            setEditingPart(p);
                            setEditPrice(p.priceVnd);
                            setEditStock(p.stockQuantity);
                          }}
                        >
                          <Pencil size={12} aria-hidden="true" />
                          <span>Sửa</span>
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </div>
      )}

      {/* TAB 3: ORDER MANAGEMENT (6-Status Filter + Shipping + Centered Detail Dialog) */}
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
            <div className="flex flex-wrap gap-1.5">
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
                        {ord.orderStatus === 'SHIPPING' || ord.orderStatus === 'DELIVERED'
                          ? 'GHTK Express'
                          : 'Chờ tạo vận đơn'}
                      </TableCell>
                      <TableCell className="mono whitespace-nowrap text-right font-semibold text-[var(--accent-text)]">
                        {formatVnd(ord.totalAmountVnd)}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-right">
                        <div className="flex justify-end gap-1.5">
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
                          {ord.orderStatus === 'PENDING_CONFIRMATION' && (
                            <Button
                              type="button"
                              size="sm"
                              className="h-7 rounded-full px-3 text-xs"
                              disabled={confirmOrderMutation.isPending}
                              onClick={() => confirmOrderMutation.mutate(ord.id)}
                            >
                              <CheckCircle2 size={12} aria-hidden="true" />
                              <span>Xác nhận</span>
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
                <select
                  id="adm-cat"
                  className={SELECT_CLS}
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value as ComponentCategory)}
                >
                  {ALL_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {CATEGORY_SHORT[c]} · {TIER_LABELS[getSlotGroup(c)]}
                    </option>
                  ))}
                </select>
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
                  type="number"
                  min={0}
                  value={newPrice}
                  onChange={(e) => setNewPrice(Number(e.target.value))}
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
                  type="number"
                  min={0}
                  value={newStock}
                  onChange={(e) => setNewStock(Number(e.target.value))}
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

      {/* Centered Dialog 2: Quick Edit Price & Stock */}
      <Dialog open={Boolean(editingPart)} onOpenChange={(open) => !open && setEditingPart(null)}>
        <DialogContent className="border-border bg-card text-card-foreground sm:max-w-[440px]">
          <DialogHeader>
            <DialogTitle>Cập nhật giá &amp; tồn kho</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              {editingPart?.name}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveEdit} className="mt-2 flex flex-col gap-3.5">
            <div>
              <label className="field-label" htmlFor="edit-price">
                Giá niêm yết (VND)
              </label>
              <Input
                id="edit-price"
                type="number"
                min={0}
                step={10_000}
                className="mono bg-background"
                value={editPrice}
                onChange={(e) => setEditPrice(Number(e.target.value))}
                required
              />
            </div>
            <div>
              <label className="field-label" htmlFor="edit-stock">
                Số lượng tồn kho
              </label>
              <Input
                id="edit-stock"
                type="number"
                min={0}
                className="mono bg-background"
                value={editStock}
                onChange={(e) => setEditStock(Number(e.target.value))}
                required
              />
            </div>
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
                        <div className={`h-1.5 w-full rounded-full ${active ? 'bg-primary' : 'bg-secondary'}`} />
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

              <DialogFooter className="gap-2">
                {orderDetailQuery.data.orderStatus === 'PENDING_CONFIRMATION' && (
                  <Button
                    type="button"
                    size="sm"
                    disabled={confirmOrderMutation.isPending}
                    onClick={() => confirmOrderMutation.mutate(orderDetailQuery.data!.id)}
                  >
                    <CheckCircle2 size={14} />
                    <span>Xác nhận đóng gói đơn này</span>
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

      {/* Centered Dialog 4: Batch JSON Import */}
      <Dialog open={importDialogOpen} onOpenChange={setImportDialogOpen}>
        <DialogContent className="border-border bg-card text-card-foreground sm:max-w-[520px]">
          <DialogHeader>
            <DialogTitle>Nhập hàng loạt linh kiện (JSON)</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Dán mảng linh kiện hoặc payload chuẩn của hệ thống để cập nhật kho nhanh.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleImportSubmit} className="mt-2 flex flex-col gap-3">
            <div>
              <label className="field-label" htmlFor="adm-import-json">
                Dữ liệu JSON
              </label>
              <Textarea
                id="adm-import-json"
                rows={9}
                className="code-mono bg-background text-xs"
                placeholder='{"sourceName":"Batch","items":[{"externalSku":"...","name":"...","brand":"...","category":"CPU","priceVnd":3500000,"stockQuantity":10,"imageUrl":"/assets/parts/cpu.svg"}]}'
                value={importJsonText}
                onChange={(e) => setImportJsonText(e.target.value)}
                required
              />
            </div>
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
    </div>
  );
}
