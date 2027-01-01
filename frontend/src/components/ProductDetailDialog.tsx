import { useEffect, useMemo, useState } from 'react';
import { Minus, Plus, ShoppingCart, Wrench } from 'lucide-react';
import {
  CATEGORY_LABELS,
  CATEGORY_SHORT,
  formatVnd,
  partFullSpecs,
  partSpecLine,
  resolvePartImageUrl,
} from '../lib/format';
import type { ComponentCategory, ComponentItem } from '../lib/types';
import { STUDIO_PART_IMAGES } from './ProductThumb';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

interface ProductDetailDialogProps {
  part: ComponentItem | null;
  onClose: () => void;
  context?: 'storefront' | 'workbench';
  compatStatus?: { ok: boolean; reason: string };
  onAddToCart?: (part: ComponentItem, quantity: number) => void;
  onMountInWorkbench?: (part: ComponentItem) => void;
  onBrowseInStockCategory?: (category: ComponentCategory) => void;
  addingToCart?: boolean;
}

export function ProductDetailDialog({
  part,
  onClose,
  context = 'storefront',
  compatStatus,
  onAddToCart,
  onMountInWorkbench,
  onBrowseInStockCategory,
  addingToCart = false,
}: ProductDetailDialogProps) {
  const [qty, setQty] = useState(1);
  const [packOption, setPackOption] = useState<'retail' | 'install'>('retail');
  const [activeGalleryIdx, setActiveGalleryIdx] = useState(0);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    if (part) {
      setQty(1);
      setPackOption('retail');
      setActiveGalleryIdx(0);
      setImgFailed(false);
    }
  }, [part?.id]);

  useEffect(() => {
    setImgFailed(false);
  }, [activeGalleryIdx]);

  const fallbackStudio = part
    ? (STUDIO_PART_IMAGES[part.category] ?? '/assets/parts/case-studio.jpg')
    : '/assets/parts/case-studio.jpg';

  const gallery = useMemo(() => {
    if (!part) return [];
    const fallback = STUDIO_PART_IMAGES[part.category] ?? '/assets/parts/case-studio.jpg';
    if (part.imageUrl && !part.imageUrl.endsWith('.svg')) {
      return [resolvePartImageUrl(part.imageUrl)];
    }
    return [fallback];
  }, [part]);

  return (
    <Dialog open={Boolean(part)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto border-border bg-card p-6 text-card-foreground sm:max-w-[920px]">
        {part && (
          <div className="grid grid-cols-1 gap-6 md:grid-cols-[1fr_1.08fr]">
            {/* Left Column: Full Rounded Studio Photo (+ optional Gallery Thumbs) */}
            <div className="flex flex-col gap-2.5">
              <div className="flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-[12px] border border-border bg-[var(--img-backdrop)]">
                <img
                  src={imgFailed ? fallbackStudio : (gallery[activeGalleryIdx] ?? fallbackStudio)}
                  alt={part.name}
                  onError={() => setImgFailed(true)}
                  className={`${
                    imgFailed || !part.imageUrl || part.imageUrl.endsWith('.svg')
                      ? 'block h-full w-full object-cover'
                      : 'part-cutout-img block h-full w-full object-contain p-5'
                  }${part.stockQuantity <= 0 ? ' opacity-60 grayscale-[25%]' : ''}`}
                />
              </div>
              {gallery.length > 1 && (
                <div className="grid grid-cols-3 gap-2">
                  {gallery.map((imgSrc, idx) => (
                    <button
                      key={`${imgSrc}-${idx}`}
                      type="button"
                      onClick={() => setActiveGalleryIdx(idx)}
                      className={`aspect-[4/3] overflow-hidden rounded-[8px] border bg-[var(--img-backdrop)] p-0 transition-all ${
                        activeGalleryIdx === idx
                          ? 'border-primary ring-1 ring-primary'
                          : 'border-border opacity-75 hover:opacity-100'
                      }`}
                    >
                      <img
                        src={imgSrc}
                        alt={`${part.name} góc ${idx + 1}`}
                        className="block h-full w-full object-cover"
                      />
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Right Column: Breadcrumb, Title, Price+Stock, 3 Accordions ABOVE Packaging, Action Bar */}
            <div className="flex flex-col justify-between">
              <div>
                <DialogHeader className="text-left">
                  <div className="pr-8 text-[12px] text-muted-foreground">
                    {context === 'workbench' ? 'Tự lắp thủ công' : 'Gian hàng'} /{' '}
                    {CATEGORY_SHORT[part.category]} / {part.brand}
                  </div>
                  <DialogTitle className="mt-1.5 text-[21px] font-bold leading-tight text-foreground">
                    {part.name}
                  </DialogTitle>
                  <DialogDescription className="sr-only">
                    Thông số kỹ thuật chi tiết sản phẩm {part.name}
                  </DialogDescription>
                </DialogHeader>

                {/* Price + Stock Pill (+ Live Compat Pill in Workbench) */}
                <div className="mt-2.5 mb-4 flex flex-wrap items-center gap-2">
                  <span className="mono text-[22px] font-bold text-[var(--accent-text)]">
                    {formatVnd(part.priceVnd)}
                  </span>
                  <span
                    className={`mono rounded-[6px] px-2 py-0.5 text-[11.5px] font-medium ${
                      part.stockQuantity <= 0
                        ? 'bg-[var(--err-soft)] text-[var(--err)]'
                        : part.stockQuantity <= 5
                          ? 'bg-[var(--warn-soft)] text-[var(--warn)]'
                          : 'bg-[var(--ok-soft)] text-[var(--ok)]'
                    }`}
                  >
                    {part.stockQuantity > 0 ? `Sẵn kho: ${part.stockQuantity}` : 'Tạm hết hàng'}
                  </span>
                  {compatStatus && (
                    <span
                      className={`rounded-[6px] px-2 py-0.5 text-[11.5px] font-medium ${
                        compatStatus.ok
                          ? 'bg-[var(--ok-soft)] text-[var(--ok)]'
                          : 'bg-[var(--err-soft)] text-[var(--err)]'
                      }`}
                    >
                      {compatStatus.ok ? 'Phù hợp cấu hình đang lắp' : compatStatus.reason}
                    </span>
                  )}
                </div>

                {/* 3 Hairline Accordions (.po6-acc — Specs ABOVE Packaging) */}
                <div className="border-t border-border">
                  <details open className="group border-b border-border">
                    <summary className="flex cursor-pointer list-none items-center justify-between py-2.5 text-[13px] font-semibold text-foreground">
                      <span>Thông số kỹ thuật chính</span>
                      <span className="text-[15px] text-muted-foreground group-open:hidden">+</span>
                      <span className="hidden text-[15px] text-[var(--accent-text)] group-open:inline">−</span>
                    </summary>
                    <div className="pb-3 text-[12.5px] leading-relaxed text-muted-foreground">
                      <div className="sr-only">Thông số kỹ thuật chi tiết</div>
                      <div>
                        <strong className="text-foreground">Thông số tóm tắt:</strong>{' '}
                        {partSpecLine(part)}
                      </div>
                      <div className="mt-1 grid grid-cols-1 gap-x-4 gap-y-0.5 sm:grid-cols-2">
                        {partFullSpecs(part).map((row) => (
                          <div key={row.label}>
                            <span>{row.label}: </span>
                            <span className="font-medium text-foreground">{row.value}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </details>

                  <details className="group border-b border-border">
                    <summary className="flex cursor-pointer list-none items-center justify-between py-2.5 text-[13px] font-semibold text-foreground">
                      <span>Kiểm tra tương thích tự động trước khi lắp</span>
                      <span className="text-[15px] text-muted-foreground group-open:hidden">+</span>
                      <span className="hidden text-[15px] text-[var(--accent-text)] group-open:inline">−</span>
                    </summary>
                    <div className="pb-3 text-[12.5px] leading-relaxed text-muted-foreground">
                      {compatStatus
                        ? compatStatus.ok
                          ? 'Khớp toàn bộ các linh kiện đang gắn trên bàn Tự lắp hiện tại.'
                          : `Cảnh báo: ${compatStatus.reason}.`
                        : 'Bấm biểu tượng cờ lê bên dưới để lắp thử sản phẩm này trực tiếp lên bàn Tự lắp — hệ thống sẽ tự đối chiếu chân cắm, kích thước và công suất nguồn.'}
                    </div>
                  </details>

                  <details className="group border-b border-border">
                    <summary className="flex cursor-pointer list-none items-center justify-between py-2.5 text-[13px] font-semibold text-foreground">
                      <span>Bảo hành &amp; Đổi trả</span>
                      <span className="text-[15px] text-muted-foreground group-open:hidden">+</span>
                      <span className="hidden text-[15px] text-[var(--accent-text)] group-open:inline">−</span>
                    </summary>
                    <div className="pb-3 text-[12.5px] leading-relaxed text-muted-foreground">
                      Hàng chính hãng {part.brand} · Bảo hành 36 tháng theo serial, đổi mới trong 15 ngày đầu nếu lỗi nhà sản xuất.
                    </div>
                  </details>
                </div>

                {/* Tùy chọn đóng gói (Same 1-Line Pill Buttons Across Both Storefront & Workbench) */}
                <div className="mt-4">
                  <div className="mb-2 text-[12px] font-medium text-muted-foreground">
                    Tùy chọn đóng gói
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setPackOption('retail')}
                      className={`rounded-[8px] border px-3 py-1.5 text-[12.5px] font-medium transition-colors ${
                        packOption === 'retail'
                          ? 'border-primary bg-secondary text-[var(--accent-text)] ring-1 ring-primary'
                          : 'border-border bg-secondary/50 text-foreground hover:border-input'
                      }`}
                    >
                      Nguyên hộp chính hãng
                    </button>
                    <button
                      type="button"
                      onClick={() => setPackOption('install')}
                      className={`rounded-[8px] border px-3 py-1.5 text-[12.5px] font-medium transition-colors ${
                        packOption === 'install'
                          ? 'border-primary bg-secondary text-[var(--accent-text)] ring-1 ring-primary'
                          : 'border-border bg-secondary/50 text-foreground hover:border-input'
                      }`}
                    >
                      Kèm lắp ráp &amp; kiểm tra vận hành
                    </button>
                  </div>
                </div>
              </div>

              {/* Bottom CTA Row */}
              {context === 'workbench' ? (
                <div className="mt-5 flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      onMountInWorkbench?.(part);
                      onClose();
                    }}
                    className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-full bg-primary px-5 text-[13.5px] font-semibold text-primary-foreground transition-opacity hover:opacity-90"
                  >
                    <Wrench size={15} aria-hidden="true" />
                    <span>Chọn lắp vào khe {CATEGORY_LABELS[part.category]}</span>
                  </button>
                  {onAddToCart && (
                    <button
                      type="button"
                      disabled={part.stockQuantity <= 0 || addingToCart}
                      onClick={() => {
                        onAddToCart(part, 1);
                        onClose();
                      }}
                      title={part.stockQuantity <= 0 ? 'Sản phẩm tạm hết hàng' : 'Mua lẻ sản phẩm này'}
                      className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full border border-input bg-secondary px-4 text-[13px] font-medium text-foreground transition-colors hover:border-primary disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <ShoppingCart size={14} aria-hidden="true" />
                      <span>{part.stockQuantity <= 0 ? 'Tạm hết hàng' : 'Mua lẻ'}</span>
                    </button>
                  )}
                </div>
              ) : (
                <div className="mt-5 flex items-center gap-2.5">
                  {part.stockQuantity <= 0 ? (
                    onBrowseInStockCategory ? (
                      <button
                        type="button"
                        onClick={() => {
                          onBrowseInStockCategory(part.category);
                          onClose();
                        }}
                        className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-full bg-primary px-5 text-[13.5px] font-semibold text-primary-foreground transition-opacity hover:opacity-90"
                      >
                        <span>Xem {CATEGORY_SHORT[part.category]} còn hàng</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled
                        className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-full bg-primary px-5 text-[13.5px] font-semibold text-primary-foreground disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        <span>Tạm hết hàng</span>
                      </button>
                    )
                  ) : (
                    <>
                      <div className="inline-flex h-10 items-center rounded-full border border-input bg-secondary px-1">
                        <button
                          type="button"
                          onClick={() => setQty((q) => Math.max(1, q - 1))}
                          aria-label="Giảm số lượng"
                          className="inline-flex h-8 w-8 items-center justify-center rounded-full border-0 bg-transparent text-foreground hover:bg-card"
                        >
                          <Minus size={13} />
                        </button>
                        <span className="mono w-7 text-center text-[13px] font-semibold text-foreground">
                          {qty}
                        </span>
                        <button
                          type="button"
                          onClick={() => setQty((q) => Math.min(part.stockQuantity || 1, q + 1))}
                          aria-label="Tăng số lượng"
                          className="inline-flex h-8 w-8 items-center justify-center rounded-full border-0 bg-transparent text-foreground hover:bg-card"
                        >
                          <Plus size={13} />
                        </button>
                      </div>

                      <button
                        type="button"
                        disabled={addingToCart}
                        onClick={() => {
                          onAddToCart?.(part, qty);
                          onClose();
                        }}
                        className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-full bg-primary px-5 text-[13.5px] font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-45"
                      >
                        <ShoppingCart size={15} aria-hidden="true" />
                        <span>Thêm vào giỏ hàng</span>
                      </button>
                    </>
                  )}

                  {onMountInWorkbench && (
                    <button
                      type="button"
                      title="Lắp thử vào bàn Tự lắp thủ công"
                      aria-label="Lắp thử vào Tự lắp"
                      onClick={() => {
                        onMountInWorkbench(part);
                        onClose();
                      }}
                      className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-input bg-transparent text-foreground transition-colors hover:border-primary hover:bg-secondary"
                    >
                      <Wrench size={15} aria-hidden="true" />
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
