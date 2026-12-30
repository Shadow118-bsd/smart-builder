import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  Check,
  Eye,
  EyeOff,
  Lock,
  Mail,
  MapPin,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Truck,
  User,
  Wrench,
  X,
} from 'lucide-react';
import { formatVnd } from '../../lib/format';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import type {
  ConfigHistoryVersion,
  DirectionATokens,
  PreviewProduct,
  PreviewUser,
  SavedBuildSample,
} from './PreviewMinimalTypes';

/* Shared token helper for clean modal surfaces matching Direction A Light/Dark */
function modalStyle(t: DirectionATokens): React.CSSProperties {
  return {
    backgroundColor: t.bg,
    color: t.fg,
    borderColor: t.line,
  };
}

/* 1. PRODUCT DETAIL DIALOG (Specs above Packaging, shared by Storefront & Workbench) */
export function PreviewProductDetailDialog({
  t,
  product,
  onClose,
  onAddToCart,
  onSendToWorkbench,
}: {
  t: DirectionATokens;
  product: PreviewProduct | null;
  onClose: () => void;
  onAddToCart: (p: PreviewProduct, qty: number) => void;
  onSendToWorkbench?: (p: PreviewProduct) => void;
}) {
  const [packaging, setPackaging] = useState<'box' | 'build'>('box');
  const [qty, setQty] = useState(1);

  useEffect(() => {
    setQty(1);
    setPackaging('box');
  }, [product?.sku]);

  return (
    <Dialog open={Boolean(product)} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        style={modalStyle(t)}
        className="max-h-[90vh] overflow-y-auto p-0 sm:max-w-[780px]"
      >
        {product && (
          <div className="grid grid-cols-1 md:grid-cols-12">
            <div
              className="flex flex-col items-center justify-center p-8 md:col-span-5"
              style={{ backgroundColor: t.imgPedestal }}
            >
              <img
                src={product.img}
                alt={product.name}
                className="max-h-60 w-auto object-contain"
              />
            </div>

            <div className="flex flex-col justify-between p-6 md:col-span-7">
              <div>
                <div className="text-[11px] font-medium uppercase tracking-wider" style={{ color: t.muted }}>
                  {product.brand} · {product.categoryLabel}
                </div>
                <DialogTitle className="mt-1 text-[20px] font-semibold tracking-[-0.02em]" style={{ color: t.fg }}>
                  {product.name}
                </DialogTitle>
                <div className="mt-2 flex items-center gap-3">
                  <span className="mono text-[20px] font-semibold" style={{ color: t.fg }}>
                    {formatVnd(product.price)}
                  </span>
                  <span className="text-[12px] font-medium" style={{ color: t.ok }}>
                    Sẵn kho: {product.stock}
                  </span>
                </div>

                {/* Specs ABOVE Packaging Options (as previously requested) */}
                <div className="mt-5" style={{ borderTop: `1px solid ${t.line}` }}>
                  <div className="pt-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wider" style={{ color: t.muted }}>
                    Thông số kỹ thuật chính
                  </div>
                  {product.specs.map(([k, v]) => (
                    <div
                      key={k}
                      className="flex items-baseline justify-between gap-4 py-2 text-[12.5px]"
                      style={{ borderBottom: `1px solid ${t.line}` }}
                    >
                      <span style={{ color: t.muted }}>{k}</span>
                      <span className="text-right font-medium" style={{ color: t.fg }}>{v}</span>
                    </div>
                  ))}
                </div>

                <div className="mt-3 rounded-xl px-3.5 py-2.5 text-[12px]" style={{ backgroundColor: t.surface, color: t.fg2 }}>
                  <strong style={{ color: t.fg }}>Kiểm tra tương thích:</strong> {product.compatibleNote}
                </div>

                {/* Packaging Options BELOW Specs */}
                <div className="mt-4">
                  <div className="mb-1.5 text-[11.5px] font-medium" style={{ color: t.muted }}>
                    Tùy chọn đóng gói
                  </div>
                  <div className="flex flex-wrap gap-2 text-[12px]">
                    <button
                      type="button"
                      onClick={() => setPackaging('box')}
                      className="rounded-full px-3.5 py-1.5 font-medium"
                      style={
                        packaging === 'box'
                          ? { backgroundColor: t.ctaBg, color: t.ctaFg }
                          : { color: t.fg2, border: `1px solid ${t.line}` }
                      }
                    >
                      Nguyên hộp chính hãng
                    </button>
                    <button
                      type="button"
                      onClick={() => setPackaging('build')}
                      className="rounded-full px-3.5 py-1.5 font-medium"
                      style={
                        packaging === 'build'
                          ? { backgroundColor: t.ctaBg, color: t.ctaFg }
                          : { color: t.fg2, border: `1px solid ${t.line}` }
                      }
                    >
                      Kèm lắp ráp &amp; kiểm tra vận hành
                    </button>
                  </div>
                </div>
              </div>

              <div className="mt-6 flex flex-wrap items-center gap-2.5 pt-4" style={{ borderTop: `1px solid ${t.line}` }}>
                <div
                  className="inline-flex h-9 items-center rounded-full px-1.5"
                  style={{ border: `1px solid ${t.line}` }}
                >
                  <button
                    type="button"
                    onClick={() => setQty((q) => Math.max(1, q - 1))}
                    className="h-7 w-7 border-0 bg-transparent text-sm"
                    style={{ color: t.fg }}
                  >
                    −
                  </button>
                  <span className="mono w-6 text-center text-xs font-medium">{qty}</span>
                  <button
                    type="button"
                    onClick={() => setQty((q) => Math.min(product.stock, q + 1))}
                    className="h-7 w-7 border-0 bg-transparent text-sm"
                    style={{ color: t.fg }}
                  >
                    +
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => onAddToCart(product, qty)}
                  className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-full px-4 text-[12.5px] font-semibold"
                  style={{ backgroundColor: t.ctaBg, color: t.ctaFg }}
                >
                  <ShoppingBag size={13} />
                  <span>Thêm vào giỏ hàng</span>
                </button>

                {onSendToWorkbench && (
                  <button
                    type="button"
                    onClick={() => onSendToWorkbench(product)}
                    title="Lắp thử vào Tự lắp"
                    className="inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-[12.5px] font-medium"
                    style={{ color: t.fg, border: `1px solid ${t.line}` }}
                  >
                    <Wrench size={13} />
                    <span>Lắp thử</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/* 2. SAVED BUILD DETAIL DIALOG (Shows every part across 3 tiers + Revalidate + Inline Edit) */
export function PreviewSavedDetailDialog({
  t,
  item,
  onClose,
  onUpdate,
  onAddToCart,
  onOpenWorkbench,
}: {
  t: DirectionATokens;
  item: SavedBuildSample | null;
  onClose: () => void;
  onUpdate: (id: string, name: string, notes: string) => void;
  onAddToCart: (item: SavedBuildSample) => void;
  onOpenWorkbench: () => void;
}) {
  const [name, setName] = useState('');
  const [notes, setNotes] = useState('');
  const [revalidated, setRevalidated] = useState(false);

  useEffect(() => {
    if (item) {
      setName(item.name);
      setNotes(item.notes);
      setRevalidated(false);
    }
  }, [item]);

  return (
    <Dialog open={Boolean(item)} onOpenChange={(o) => !o && onClose()}>
      <DialogContent style={modalStyle(t)} className="max-h-[90vh] overflow-y-auto sm:max-w-[740px]">
        {item && (
          <>
            <DialogHeader>
              <div className="flex flex-wrap items-start justify-between gap-3 pr-6">
                <div>
                  <DialogTitle className="text-[19px] font-semibold" style={{ color: t.fg }}>
                    {item.name}
                  </DialogTitle>
                  <DialogDescription className="mt-1 text-[12.5px]" style={{ color: t.muted }}>
                    Lưu ngày {item.date} · {item.fps}
                  </DialogDescription>
                </div>
                <div className="text-right">
                  <div className="mono text-[20px] font-semibold" style={{ color: t.fg }}>
                    {formatVnd(item.price)}
                  </div>
                  <button
                    type="button"
                    onClick={() => setRevalidated(true)}
                    className="mt-1 inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11.5px] font-medium"
                    style={{ backgroundColor: t.surface, color: t.fg, border: `1px solid ${t.line}` }}
                  >
                    <RefreshCw size={11} />
                    <span>Kiểm tra giá hôm nay</span>
                  </button>
                </div>
              </div>
            </DialogHeader>

            {revalidated && (
              <div className="rounded-xl px-3.5 py-2.5 text-[12.5px]" style={{ backgroundColor: t.okBg, color: t.ok }}>
                Giá và tồn kho toàn bộ {item.slots.length} linh kiện trong cấu hình vẫn khớp hoàn toàn hôm nay.
              </div>
            )}

            {/* Complete Parts Breakdown */}
            <div style={{ borderTop: `1px solid ${t.line}` }}>
              {item.slots.map((s) => (
                <div
                  key={`${s.cat}-${s.name}`}
                  className="grid grid-cols-[110px_minmax(0,1fr)_auto] items-baseline gap-3 py-2.5 text-[13px]"
                  style={{ borderBottom: `1px solid ${t.line}` }}
                >
                  <span style={{ color: t.muted }}>{s.cat}</span>
                  <span className="truncate font-medium" style={{ color: t.fg }}>{s.name}</span>
                  <span className="mono font-medium" style={{ color: t.fg }}>{formatVnd(s.price)}</span>
                </div>
              ))}
            </div>

            {/* Inline Name & Notes Edit */}
            <div className="rounded-xl p-4" style={{ backgroundColor: t.surface }}>
              <div className="mb-2 text-[11.5px] font-semibold uppercase tracking-wider" style={{ color: t.muted }}>
                Sửa tên &amp; ghi chú cấu hình
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="h-9 rounded-lg px-3 text-[12.5px] outline-none"
                  style={{ backgroundColor: t.bg, color: t.fg, border: `1px solid ${t.line}` }}
                />
                <div className="flex gap-2">
                  <input
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Ghi chú thêm..."
                    className="h-9 flex-1 rounded-lg px-3 text-[12.5px] outline-none"
                    style={{ backgroundColor: t.bg, color: t.fg, border: `1px solid ${t.line}` }}
                  />
                  <button
                    type="button"
                    onClick={() => onUpdate(item.id, name, notes)}
                    className="h-9 rounded-lg px-3 text-[12px] font-medium"
                    style={{ backgroundColor: t.ctaBg, color: t.ctaFg }}
                  >
                    Lưu
                  </button>
                </div>
              </div>
            </div>

            <DialogFooter className="mt-2 flex flex-wrap justify-between gap-2 sm:justify-between">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenWorkbench();
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-[12.5px] font-medium"
                style={{ color: t.fg, border: `1px solid ${t.line}` }}
              >
                <Wrench size={13} />
                <span>Mở sửa ở Tự lắp</span>
              </button>
              <button
                type="button"
                onClick={() => onAddToCart(item)}
                className="inline-flex h-9 items-center gap-1.5 rounded-full px-5 text-[12.5px] font-semibold"
                style={{ backgroundColor: t.ctaBg, color: t.ctaFg }}
              >
                <ShoppingBag size={13} />
                <span>Thêm trọn bộ vào giỏ</span>
              </button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

/* 3. COMPARE 2–3 SAVED BUILDS DIALOG (Never pushes saved list down) */
export function PreviewCompareBuildsDialog({
  t,
  open,
  builds,
  onClose,
}: {
  t: DirectionATokens;
  open: boolean;
  builds: SavedBuildSample[];
  onClose: () => void;
}) {
  const [onlyDiff, setOnlyDiff] = useState(false);
  const allCats = Array.from(new Set(builds.flatMap((b) => b.slots.map((s) => s.cat))));
  const diffCats = allCats.filter((cat) => {
    const names = builds.map((b) => b.slots.find((s) => s.cat === cat)?.name ?? '—');
    return new Set(names).size > 1;
  });
  const visibleCats = onlyDiff ? diffCats : allCats;

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent style={modalStyle(t)} className="max-h-[90vh] overflow-y-auto sm:max-w-[860px]">
        <DialogHeader>
          <div className="flex flex-wrap items-center justify-between gap-3 pr-6">
            <div>
              <DialogTitle className="text-[19px] font-semibold">
                So sánh {builds.length} cấu hình đã lưu
              </DialogTitle>
              <DialogDescription className="text-[12.5px]" style={{ color: t.muted }}>
                Đối chiếu giá, điểm hiệu năng và khác biệt từng khe linh kiện.
              </DialogDescription>
            </div>
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-full px-3 py-1.5 text-[12px]" style={{ backgroundColor: t.surface }}>
              <button
                type="button"
                role="checkbox"
                aria-checked={onlyDiff}
                onClick={() => setOnlyDiff((v) => !v)}
                className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] p-0 transition-colors"
                style={{
                  backgroundColor: onlyDiff ? t.ctaBg : t.bg,
                  border: `1px solid ${onlyDiff ? t.ctaBg : '#C7C7CC'}`,
                  color: t.ctaFg,
                }}
              >
                {onlyDiff && <Check size={11} strokeWidth={3} />}
              </button>
              <span>Chỉ hiện điểm khác biệt ({diffCats.length}/{allCats.length})</span>
            </label>
          </div>
        </DialogHeader>

        {builds.length >= 2 && (
          <div className="space-y-5">
            {/* Typographic Score Overview */}
            <div className={`grid gap-4 ${builds.length === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>
              {builds.map((b) => (
                <div key={b.id} className="rounded-xl p-4" style={{ backgroundColor: t.surface }}>
                  <div className="truncate text-[14px] font-semibold">{b.name}</div>
                  <div className="mono mt-1 text-[20px] font-semibold">{formatVnd(b.price)}</div>
                  <div className="mt-1 text-[12px]" style={{ color: t.ok }}>{b.fps}</div>
                  <div className="mono mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11.5px]" style={{ color: t.muted }}>
                    <span>Tổng: {b.scores.sOverall}/100</span>
                    <span>Hiệu năng: {b.scores.sPerf}</span>
                    <span>Êm ái: {b.scores.sQuiet}</span>
                  </div>
                </div>
              ))}
            </div>

            {/* Clean Hairline Matrix */}
            <div className="overflow-x-auto" style={{ borderTop: `1px solid ${t.line}` }}>
              <table className="w-full border-collapse text-left text-[12.5px]">
                <thead>
                  <tr style={{ borderBottom: `1px solid ${t.line}`, color: t.muted }}>
                    <th className="w-28 py-2.5 pr-3 font-medium">Linh kiện</th>
                    {builds.map((b) => (
                      <th key={b.id} className="py-2.5 pr-3 font-semibold" style={{ color: t.fg }}>
                        {b.name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {visibleCats.map((cat) => {
                    const isDiff = diffCats.includes(cat);
                    return (
                      <tr
                        key={cat}
                        style={{
                          borderBottom: `1px solid ${t.line}`,
                          backgroundColor: isDiff ? t.surface : 'transparent',
                        }}
                      >
                        <td className="py-2.5 pr-3 font-medium" style={{ color: t.muted }}>
                          {cat}
                        </td>
                        {builds.map((b) => {
                          const slot = b.slots.find((s) => s.cat === cat);
                          return (
                            <td key={b.id} className="py-2.5 pr-3">
                              {slot ? (
                                <div>
                                  <div className="font-medium" style={{ color: t.fg }}>{slot.name}</div>
                                  <div className="mono text-[11.5px]" style={{ color: t.muted }}>
                                    {formatVnd(slot.price)}
                                  </div>
                                </div>
                              ) : (
                                <span style={{ color: t.muted }}>—</span>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/* 4. COMPARE 2 PARTS DIALOG (Opened from Workbench checkbox selection) */
export function PreviewComparePartsDialog({
  t,
  open,
  parts,
  onClose,
  onSelectPart,
}: {
  t: DirectionATokens;
  open: boolean;
  parts: Array<{ name: string; brand: string; spec: string; specs: Array<[string, string]>; price: number; img: string }>;
  onClose: () => void;
  onSelectPart: (name: string) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent style={modalStyle(t)} className="sm:max-w-[680px]">
        <DialogHeader>
          <DialogTitle className="text-[18px] font-semibold">So sánh 2 linh kiện đang chọn</DialogTitle>
          <DialogDescription className="text-[12.5px]" style={{ color: t.muted }}>
            Đối chiếu thông số kỹ thuật và giá bán để chọn món phù hợp cho bộ máy.
          </DialogDescription>
        </DialogHeader>

        {parts.length === 2 && (
          <div className="grid grid-cols-2 gap-6 pt-2">
            {parts.map((p) => (
              <div key={p.name} className="flex flex-col justify-between rounded-xl p-4" style={{ backgroundColor: t.surface }}>
                <div>
                  <div className="mb-3 flex h-28 items-center justify-center rounded-lg p-3" style={{ backgroundColor: t.imgPedestal }}>
                    <img src={p.img} alt={p.name} className="max-h-full w-auto object-contain" />
                  </div>
                  <div className="text-[11px]" style={{ color: t.muted }}>{p.brand}</div>
                  <div className="text-[14px] font-semibold" style={{ color: t.fg }}>{p.name}</div>
                  <div className="mono mt-1 text-[16px] font-semibold">{formatVnd(p.price)}</div>
                  <div className="mt-3" style={{ borderTop: `1px solid ${t.line}` }}>
                    {p.specs.map(([k, v]) => (
                      <div key={k} className="flex justify-between gap-2 py-2 text-[12px]" style={{ borderBottom: `1px solid ${t.line}` }}>
                        <span style={{ color: t.muted }}>{k}</span>
                        <span className="text-right font-medium">{v}</span>
                      </div>
                    ))}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onSelectPart(p.name);
                    onClose();
                  }}
                  className="mt-4 h-9 w-full rounded-full text-[12.5px] font-semibold"
                  style={{ backgroundColor: t.ctaBg, color: t.ctaFg }}
                >
                  Lắp linh kiện này
                </button>
              </div>
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/* 5. COMPATIBILITY WARNING & MULTI-CONFLICT DIALOG (Replaces multi-line bottom banners) */
export function PreviewConflictDialog({
  t,
  open,
  items,
  onClose,
}: {
  t: DirectionATokens;
  open: boolean;
  items: Array<{ id: string; level: 'error' | 'warn'; slotLabel: string; message: string; suggestion: string }>;
  onClose: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent style={modalStyle(t)} className="sm:max-w-[540px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-[18px] font-semibold">
            <AlertTriangle size={18} style={{ color: t.warn }} />
            <span>Chi tiết cảnh báo &amp; tương thích ({items.length})</span>
          </DialogTitle>
          <DialogDescription className="text-[12.5px]" style={{ color: t.muted }}>
            Danh sách toàn bộ xung đột phần cứng hoặc lưu ý kỹ thuật của cấu hình đang lắp.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 py-1">
          {items.map((it) => (
            <div
              key={it.id}
              className="rounded-xl p-3.5 text-[12.5px]"
              style={{
                backgroundColor: it.level === 'error' ? t.errBg : t.warnBg,
                color: it.level === 'error' ? t.err : t.warn,
              }}
            >
              <div className="font-semibold">
                {it.slotLabel} · {it.level === 'error' ? 'Xung đột bắt buộc sửa' : 'Lưu ý tối ưu'}
              </div>
              <p className="mt-1 mb-1">{it.message}</p>
              <div className="text-[11.5px] opacity-90">
                <strong>Hướng xử lý:</strong> {it.suggestion}
              </div>
            </div>
          ))}
        </div>

        <DialogFooter>
          <button
            type="button"
            onClick={onClose}
            className="h-9 rounded-full px-5 text-[12.5px] font-semibold"
            style={{ backgroundColor: t.ctaBg, color: t.ctaFg }}
          >
            Đã hiểu
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* 6. AUTH MODAL (Equal-height Login / Register + Quick Demo Fill — Google & Forgot PW deferred B1/B2) */
export function PreviewAuthDialog({
  t,
  open,
  onClose,
  onLoginSuccess,
}: {
  t: DirectionATokens;
  open: boolean;
  onClose: () => void;
  onLoginSuccess: (user: PreviewUser) => void;
}) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('user@smartpc.example');
  const [password, setPassword] = useState('123456');
  const [fullName, setFullName] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const isAdmin = email.trim().toLowerCase().includes('admin');
    onLoginSuccess({
      id: isAdmin ? 'admin-1' : 'user-1',
      fullName: fullName.trim() || (isAdmin ? 'Quản trị Kho PC' : 'Nguyễn Minh Phúc'),
      email: email.trim() || 'user@smartpc.example',
      role: isAdmin ? 'ADMIN' : 'USER',
      phone: '0909 123 456',
      defaultAddress: '268 Lý Thường Kiệt, Quận 10, TP.HCM',
    });
    onClose();
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        showCloseButton={false}
        style={modalStyle(t)}
        className="overflow-hidden p-0 sm:max-w-[820px]"
      >
        <div className="grid grid-cols-1 md:h-[500px] md:grid-cols-[1.05fr_0.95fr]">
          <div className="flex h-full flex-col justify-center px-8 py-6">
            <div className="w-full">
              <div className="text-[11px] font-semibold uppercase tracking-[0.14em]" style={{ color: t.muted }}>
                SPC Hardware Studio
              </div>
              <DialogTitle className="mt-1 text-[22px] font-semibold tracking-[-0.02em]" style={{ color: t.fg }}>
                {mode === 'login' ? 'Đăng nhập tài khoản' : 'Tạo tài khoản mới'}
              </DialogTitle>

              <div className="mt-3.5 grid grid-cols-2 gap-1 rounded-full p-1 text-[12.5px]" style={{ backgroundColor: t.surface }}>
                <button
                  type="button"
                  onClick={() => setMode('login')}
                  className="h-8 rounded-full font-medium"
                  style={mode === 'login' ? { backgroundColor: t.bg, color: t.fg } : { color: t.muted }}
                >
                  Đăng nhập
                </button>
                <button
                  type="button"
                  onClick={() => setMode('register')}
                  className="h-8 rounded-full font-medium"
                  style={mode === 'register' ? { backgroundColor: t.bg, color: t.fg } : { color: t.muted }}
                >
                  Đăng ký
                </button>
              </div>

              <form id="previewAuthForm" onSubmit={submit} className="mt-4 space-y-3 text-[13px]">
                {mode === 'register' && (
                  <div>
                    <label className="mb-1 block text-[12px] font-medium" style={{ color: t.muted }}>
                      Họ và tên
                    </label>
                    <div className="relative">
                      <User
                        size={14}
                        className="pointer-events-none absolute top-2.5 left-3"
                        style={{ color: t.muted }}
                      />
                      <input
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Nguyễn Văn An"
                        className="h-9 w-full rounded-lg pr-3 pl-9 outline-none"
                        style={{ backgroundColor: t.surface, color: t.fg, border: `1px solid ${t.line}` }}
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label className="mb-1 block text-[12px] font-medium" style={{ color: t.muted }}>
                    Email
                  </label>
                  <div className="relative">
                    <Mail
                      size={14}
                      className="pointer-events-none absolute top-2.5 left-3"
                      style={{ color: t.muted }}
                    />
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="h-9 w-full rounded-lg pr-3 pl-9 outline-none"
                      style={{ backgroundColor: t.surface, color: t.fg, border: `1px solid ${t.line}` }}
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-[12px] font-medium" style={{ color: t.muted }}>
                    Mật khẩu
                  </label>
                  <div className="relative">
                    <Lock
                      size={14}
                      className="pointer-events-none absolute top-2.5 left-3"
                      style={{ color: t.muted }}
                    />
                    <input
                      type={showPw ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="h-9 w-full rounded-lg pr-9 pl-9 outline-none"
                      style={{ backgroundColor: t.surface, color: t.fg, border: `1px solid ${t.line}` }}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPw((v) => !v)}
                      className="absolute top-2.5 right-2.5 border-0 bg-transparent p-0"
                      style={{ color: t.muted }}
                    >
                      {showPw ? <EyeOff size={14} /> : <Eye size={14} />}
                    </button>
                  </div>
                </div>

                {mode === 'login' && (
                  <label className="inline-flex cursor-pointer items-center gap-2 pt-0.5 text-[12px]" style={{ color: t.fg2 }}>
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={rememberMe}
                      onClick={() => setRememberMe((v) => !v)}
                      className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] p-0 transition-colors"
                      style={{
                        backgroundColor: rememberMe ? t.ctaBg : t.bg,
                        border: `1px solid ${rememberMe ? t.ctaBg : '#C7C7CC'}`,
                        color: t.ctaFg,
                      }}
                    >
                      {rememberMe && <Check size={11} strokeWidth={3} />}
                    </button>
                    <span>Ghi nhớ đăng nhập</span>
                  </label>
                )}

                {mode === 'register' && (
                  <div>
                    <label className="mb-1 block text-[12px] font-medium" style={{ color: t.muted }}>
                      Xác nhận mật khẩu
                    </label>
                    <div className="relative">
                      <Lock
                        size={14}
                        className="pointer-events-none absolute top-2.5 left-3"
                        style={{ color: t.muted }}
                      />
                      <input
                        type={showPw ? 'text' : 'password'}
                        value={confirmPw}
                        onChange={(e) => setConfirmPw(e.target.value)}
                        placeholder="Nhập lại mật khẩu"
                        className="h-9 w-full rounded-lg pr-3 pl-9 outline-none"
                        style={{ backgroundColor: t.surface, color: t.fg, border: `1px solid ${t.line}` }}
                      />
                    </div>
                  </div>
                )}
              </form>

              <div className="mt-5">
                <button
                  type="submit"
                  form="previewAuthForm"
                  className="h-10 w-full rounded-full text-[13px] font-semibold"
                  style={{ backgroundColor: t.ctaBg, color: t.ctaFg }}
                >
                  {mode === 'login' ? 'Đăng nhập ngay' : 'Hoàn tất đăng ký'}
                </button>
              </div>
            </div>
          </div>

          <div className="relative flex h-full min-h-[360px] flex-col justify-between overflow-hidden bg-[#0A0A0C] p-6 text-white">
            {/* Full-bleed dark studio PC hero image */}
            <img
              src="/assets/hero-pc.jpg"
              alt="SPC Hardware Studio PC"
              className="pointer-events-none absolute inset-0 h-full w-full scale-[1.04] object-cover object-[72%_center]"
            />
            {/* Top & bottom gradient scrims for crisp readability while keeping the PC prominent */}
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/70 via-black/10 to-black/90" />

            {/* Top bar: Minimal brand mark + glass close button */}
            <div className="relative z-10 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className="text-[15px] font-bold tracking-[-0.03em] text-white">SPC.</span>
                <span className="h-3 w-[1px] bg-white/25" />
                <span className="mono inline-flex items-center gap-1.5 text-[10px] font-semibold tracking-[0.14em] text-white/80">
                  <span className="inline-block h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  STUDIO VERIFIED
                </span>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Đóng hộp thoại"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white/85 backdrop-blur-md transition-colors hover:bg-white/20"
              >
                <X size={14} />
              </button>
            </div>

            {/* Bottom editorial block: Headline + 3-column frosted commitments */}
            <div className="relative z-10 space-y-4">
              <div>
                <h3 className="m-0 text-[20px] font-semibold leading-[1.22] tracking-[-0.025em] text-white">
                  Không gian cấu hình riêng.
                  <br />
                  Đồng hành trọn vẹn cùng SPC.
                </h3>
              </div>

              <div className="grid grid-cols-3 divide-x divide-white/15 rounded-xl border border-white/15 bg-white/[0.07] py-2.5 text-center backdrop-blur-md">
                <div className="flex flex-col items-center gap-1 px-1.5">
                  <ShieldCheck size={14} className="text-white/90" />
                  <div className="text-[11px] font-semibold leading-tight text-white">Khớp tuyệt đối</div>
                  <div className="text-[10px] leading-tight text-white/60">Kiểm chứng từng món</div>
                </div>
                <div className="flex flex-col items-center gap-1 px-1.5">
                  <Sparkles size={14} className="text-white/90" />
                  <div className="text-[11px] font-semibold leading-tight text-white">Tối ưu ngân sách</div>
                  <div className="text-[10px] leading-tight text-white/60">Không thừa, không nghẽn</div>
                </div>
                <div className="flex flex-col items-center gap-1 px-1.5">
                  <Truck size={14} className="text-white/90" />
                  <div className="text-[11px] font-semibold leading-tight text-white">Lắp ráp trọn vẹn</div>
                  <div className="text-[10px] leading-tight text-white/60">Kiểm thử trước khi giao</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/* 7. USER PROFILE MODAL (View & Edit Delivery Info + Password) */
export function PreviewProfileDialog({
  t,
  open,
  user,
  onClose,
  onSave,
}: {
  t: DirectionATokens;
  open: boolean;
  user: PreviewUser | null;
  onClose: () => void;
  onSave: (patch: Pick<PreviewUser, 'fullName' | 'phone' | 'defaultAddress'>) => void;
}) {
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    if (user) {
      setFullName(user.fullName);
      setPhone(user.phone);
      setAddress(user.defaultAddress);
      setSavedNotice(false);
    }
  }, [user, open]);

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent style={modalStyle(t)} className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle className="text-[19px] font-semibold">Thông tin tài khoản &amp; Giao hàng</DialogTitle>
          <DialogDescription className="text-[12.5px]" style={{ color: t.muted }}>
            Thông tin này được tự động điền mặc định khi bạn xác nhận đặt đơn tại Giỏ hàng.
          </DialogDescription>
        </DialogHeader>

        {user && (
          <div className="space-y-3.5 py-2 text-[13px]">
            <div className="flex items-center justify-between rounded-xl px-3.5 py-2.5" style={{ backgroundColor: t.surface }}>
              <span style={{ color: t.muted }}>Email đăng nhập</span>
              <span className="mono font-medium">{user.email}</span>
            </div>

            <div>
              <label className="mb-1 block text-[12px] font-medium" style={{ color: t.muted }}>
                Họ và tên người nhận
              </label>
              <input
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="h-9 w-full rounded-lg px-3 outline-none"
                style={{ backgroundColor: t.surface, color: t.fg, border: `1px solid ${t.line}` }}
              />
            </div>

            <div>
              <label className="mb-1 block text-[12px] font-medium" style={{ color: t.muted }}>
                Số điện thoại liên hệ
              </label>
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="h-9 w-full rounded-lg px-3 outline-none"
                style={{ backgroundColor: t.surface, color: t.fg, border: `1px solid ${t.line}` }}
              />
            </div>

            <div>
              <label className="mb-1 block text-[12px] font-medium" style={{ color: t.muted }}>
                Địa chỉ giao hàng mặc định
              </label>
              <input
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="h-9 w-full rounded-lg px-3 outline-none"
                style={{ backgroundColor: t.surface, color: t.fg, border: `1px solid ${t.line}` }}
              />
            </div>

            {savedNotice && (
              <div className="flex items-center gap-1.5 text-[12px] font-medium" style={{ color: t.ok }}>
                <Check size={14} />
                <span>Đã cập nhật hồ sơ và đồng bộ sang Giỏ hàng.</span>
              </div>
            )}
          </div>
        )}

        <DialogFooter className="gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-9 rounded-full px-4 text-[12.5px] font-medium"
            style={{ color: t.fg2, border: `1px solid ${t.line}` }}
          >
            Đóng
          </button>
          <button
            type="button"
            onClick={() => {
              onSave({ fullName, phone, defaultAddress: address });
              setSavedNotice(true);
            }}
            className="h-9 rounded-full px-5 text-[12.5px] font-semibold"
            style={{ backgroundColor: t.ctaBg, color: t.ctaFg }}
          >
            Lưu thay đổi
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* 9. BUILD REVIEW & XAI RATIONALE DIALOG (Keeps Configurator clean & uncluttered) */
export function PreviewBuildReviewDialog({
  t,
  open,
  version,
  onClose,
}: {
  t: DirectionATokens;
  open: boolean;
  version: ConfigHistoryVersion;
  onClose: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent style={modalStyle(t)} className="max-h-[90vh] overflow-y-auto sm:max-w-[600px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-[18px] font-semibold">
            <Sparkles size={16} style={{ color: t.fg }} />
            <span>Nhận xét &amp; Đánh giá cấu hình</span>
          </DialogTitle>
          <DialogDescription className="text-[12.5px]" style={{ color: t.muted }}>
            {version.title} · {version.bottleneckNote}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-1 text-[13px]">
          <div
            className="flex items-start gap-2.5 rounded-xl px-4 py-3 leading-relaxed"
            style={{ backgroundColor: t.surface, color: t.fg2 }}
          >
            <Sparkles size={14} className="mt-1 shrink-0" style={{ color: t.muted }} />
            <span>{version.rationale}</span>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="rounded-xl p-3.5" style={{ border: `1px solid ${t.line}` }}>
              <div className="mb-1.5 text-[12.5px] font-semibold" style={{ color: t.ok }}>
                Điểm mạnh cấu hình
              </div>
              <ul className="m-0 space-y-1.5 pl-4 text-[12.5px] leading-relaxed" style={{ color: t.fg2 }}>
                {version.pros.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            </div>
            <div className="rounded-xl p-3.5" style={{ border: `1px solid ${t.line}` }}>
              <div className="mb-1.5 text-[12.5px] font-semibold" style={{ color: t.warn }}>
                Lưu ý &amp; Giới hạn
              </div>
              <ul className="m-0 space-y-1.5 pl-4 text-[12.5px] leading-relaxed" style={{ color: t.fg2 }}>
                {version.tradeoffs.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            </div>
          </div>

          <div>
            <div className="mb-2 text-[12px] font-semibold" style={{ color: t.fg }}>
              Phân bổ ngân sách chi tiết
            </div>
            <div style={{ borderTop: `1px solid ${t.line}` }}>
              {version.budgetSegments.map((seg) => (
                <div
                  key={seg.key}
                  className="grid grid-cols-[minmax(0,1fr)_52px_auto] items-baseline gap-3 py-2 text-[12.5px]"
                  style={{ borderBottom: `1px solid ${t.line}` }}
                >
                  <span style={{ color: t.fg2 }}>{seg.label}</span>
                  <span className="mono text-right font-semibold" style={{ color: t.fg }}>
                    {seg.pct}%
                  </span>
                  <span className="mono w-28 text-right" style={{ color: t.muted }}>
                    {formatVnd(seg.vnd)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <DialogFooter>
          <button
            type="button"
            onClick={onClose}
            className="h-9 rounded-full px-5 text-[12.5px] font-semibold"
            style={{ backgroundColor: t.ctaBg, color: t.ctaFg }}
          >
            Đã hiểu
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* 8. CONFIRM ALERT DIALOG (Mandatory for all destructive actions per BR-010) */
export function PreviewConfirmDialog({
  t,
  open,
  title,
  description,
  confirmLabel,
  onCancel,
  onConfirm,
}: {
  t: DirectionATokens;
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onCancel()}>
      <DialogContent role="alertdialog" style={modalStyle(t)} className="sm:max-w-[440px]">
        <DialogHeader>
          <DialogTitle className="text-[17px] font-semibold">{title}</DialogTitle>
          <DialogDescription className="text-[13px]" style={{ color: t.muted }}>
            {description}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="mt-2 gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex h-9 items-center gap-1 rounded-full px-4 text-[12.5px] font-medium"
            style={{ color: t.fg2, border: `1px solid ${t.line}` }}
          >
            <X size={13} />
            <span>Quay lại</span>
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="h-9 rounded-full px-4 text-[12.5px] font-semibold text-white"
            style={{ backgroundColor: t.err }}
          >
            {confirmLabel}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
