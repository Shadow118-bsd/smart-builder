import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Heart, Link2, Minus, Plus, ShoppingCart, Star, Wrench } from 'lucide-react';
import { apiRequest, ApiClientError } from '../lib/api-client';
import {
  CATEGORY_LABELS,
  CATEGORY_SHORT,
  formatVnd,
  partFullSpecs,
  partSpecLine,
  resolvePartImageUrl,
} from '../lib/format';
import type { ComponentCategory, ComponentItem, ProductReviewItem } from '../lib/types';
import { useAppStore } from '../stores/app-store';
import { STUDIO_PART_IMAGES } from './ProductThumb';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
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
  isWishlisted?: boolean;
  onToggleWishlist?: (part: ComponentItem) => void;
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
  isWishlisted = false,
  onToggleWishlist,
}: ProductDetailDialogProps) {
  const queryClient = useQueryClient();
  const { user, showToast } = useAppStore();
  const [qty, setQty] = useState(1);
  const [packOption, setPackOption] = useState<'retail' | 'install'>('retail');
  const [activeGalleryIdx, setActiveGalleryIdx] = useState(0);
  const [imgFailed, setImgFailed] = useState(false);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');

  const reviewsQuery = useQuery({
    queryKey: ['component-reviews', part?.id, user?.id ?? 'guest'],
    queryFn: ({ signal }) =>
      apiRequest<{
        averageRating: number;
        reviewCount: number;
        canReview: boolean;
        eligibleOrderId: string | null;
        items: ProductReviewItem[];
      }>(`/reviews/component/${part!.id}`, { signal }),
    enabled: Boolean(part?.id),
    retry: false,
  });

  const createReviewMutation = useMutation({
    mutationFn: () =>
      apiRequest('/reviews', {
        method: 'POST',
        body: JSON.stringify({
          componentId: part!.id,
          ...(reviewsQuery.data?.eligibleOrderId
            ? { orderId: reviewsQuery.data.eligibleOrderId }
            : {}),
          rating: reviewRating,
          comment: reviewComment.trim(),
        }),
      }),
    onSuccess: () => {
      setReviewComment('');
      setReviewRating(5);
      void queryClient.invalidateQueries({ queryKey: ['component-reviews', part?.id] });
      void queryClient.invalidateQueries({ queryKey: ['reviews-summary'] });
      showToast('Cảm ơn bạn đã gửi đánh giá sản phẩm!');
    },
    onError: (err) =>
      showToast(err instanceof ApiClientError ? err.message : 'Không thể gửi đánh giá lúc này'),
  });

  function handleCopyShareLink() {
    if (!part || typeof window === 'undefined') return;
    const url = `${window.location.origin}/storefront?part=${part.id}`;
    if (navigator.clipboard) {
      void navigator.clipboard.writeText(url);
    }
    showToast('Đã sao chép đường dẫn sản phẩm');
  }

  function handleSubmitReview(e: FormEvent) {
    e.preventDefault();
    if (reviewComment.trim().length < 5) {
      showToast('Nội dung đánh giá cần tối thiểu 5 ký tự');
      return;
    }
    createReviewMutation.mutate();
  }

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

                {/* Price + Stock Pill (+ Rating + Share/Wishlist) */}
                <div className="mt-2.5 mb-4 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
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
                    {(reviewsQuery.data?.reviewCount ?? 0) > 0 && (
                      <span className="mono inline-flex items-center gap-1 rounded-[6px] bg-secondary px-2 py-0.5 text-[11.5px] font-medium text-foreground">
                        <Star size={11} className="fill-current text-[var(--warn)]" />
                        <span>{reviewsQuery.data?.averageRating.toFixed(1)}</span>
                        <span className="text-muted-foreground">({reviewsQuery.data?.reviewCount})</span>
                      </span>
                    )}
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

                  <div className="flex items-center gap-1.5">
                    {onToggleWishlist && (
                      <button
                        type="button"
                        aria-label={isWishlisted ? 'Bỏ khỏi yêu thích' : 'Thêm vào yêu thích'}
                        onClick={() => onToggleWishlist(part)}
                        className={`inline-flex h-8 w-8 items-center justify-center rounded-full border border-border transition-colors ${
                          isWishlisted
                            ? 'bg-[var(--err-soft)] text-[var(--err)]'
                            : 'bg-transparent text-muted-foreground hover:border-foreground hover:text-foreground'
                        }`}
                      >
                        <Heart size={14} className={isWishlisted ? 'fill-current' : ''} />
                      </button>
                    )}
                    <button
                      type="button"
                      aria-label="Sao chép liên kết sản phẩm"
                      title="Sao chép liên kết sản phẩm"
                      onClick={handleCopyShareLink}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-border bg-transparent text-muted-foreground transition-colors hover:border-foreground hover:text-foreground"
                    >
                      <Link2 size={14} />
                    </button>
                  </div>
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
                      Hàng chính hãng {part.brand} · Bảo hành 36 tháng theo serial, đổi mới trong 30 ngày đầu nếu lỗi nhà sản xuất.
                    </div>
                  </details>

                  <details className="group border-b border-border">
                    <summary className="flex cursor-pointer list-none items-center justify-between py-2.5 text-[13px] font-semibold text-foreground">
                      <span>
                        Đánh giá khách hàng ({reviewsQuery.data?.reviewCount ?? 0})
                      </span>
                      <span className="text-[15px] text-muted-foreground group-open:hidden">+</span>
                      <span className="hidden text-[15px] text-[var(--accent-text)] group-open:inline">−</span>
                    </summary>
                    <div className="space-y-3 pb-3 text-[12.5px]">
                      {reviewsQuery.data?.canReview && (
                        <form onSubmit={handleSubmitReview} className="space-y-2 rounded-lg bg-secondary/60 p-3">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[12px] font-semibold text-foreground">
                              Viết đánh giá của bạn (đã mua hàng)
                            </span>
                            <div className="flex items-center gap-1" role="radiogroup" aria-label="Chọn số sao">
                              {[1, 2, 3, 4, 5].map((star) => (
                                <button
                                  key={star}
                                  type="button"
                                  aria-label={`${star} sao`}
                                  onClick={() => setReviewRating(star)}
                                  className="border-0 bg-transparent p-0.5"
                                >
                                  <Star
                                    size={14}
                                    className={
                                      star <= reviewRating
                                        ? 'fill-current text-[var(--warn)]'
                                        : 'text-muted-foreground/40'
                                    }
                                  />
                                </button>
                              ))}
                            </div>
                          </div>
                          <Textarea
                            value={reviewComment}
                            onChange={(e) => setReviewComment(e.target.value)}
                            placeholder="Chia sẻ trải nghiệm thực tế về sản phẩm này..."
                            rows={2}
                            className="bg-background text-[12px]"
                          />
                          <Button
                            type="submit"
                            size="sm"
                            disabled={createReviewMutation.isPending}
                            className="h-7 rounded-full text-[11.5px]"
                          >
                            {createReviewMutation.isPending ? 'Đang gửi...' : 'Gửi đánh giá'}
                          </Button>
                        </form>
                      )}

                      {(reviewsQuery.data?.items ?? []).length === 0 ? (
                        <div className="text-[12px] text-muted-foreground">
                          Chưa có đánh giá nào cho sản phẩm này. Khách hàng sau khi nhận hàng thành công có thể gửi đánh giá xác thực.
                        </div>
                      ) : (
                        <div className="max-h-44 space-y-2 overflow-y-auto">
                          {(reviewsQuery.data?.items ?? []).map((rev) => (
                            <div key={rev.id} className="border-b border-border/60 pb-2 last:border-b-0">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold text-foreground">{rev.authorName}</span>
                                <span className="mono inline-flex items-center gap-0.5 text-[11px] text-[var(--warn)]">
                                  {'★'.repeat(rev.rating)}
                                  <span className="ml-1 text-muted-foreground">
                                    {new Date(rev.createdAt).toLocaleDateString('vi-VN')}
                                  </span>
                                </span>
                              </div>
                              <p className="mt-0.5 mb-0 text-[12px] text-[var(--fg-2)]">{rev.comment}</p>
                            </div>
                          ))}
                        </div>
                      )}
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
