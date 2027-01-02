import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Heart, LogIn, ShoppingCart, Trash2, Wrench } from 'lucide-react';
import { apiRequest, ApiClientError } from '../../lib/api-client';
import { CATEGORY_SHORT, formatVnd, partSpecLine, resolvePartImageUrl } from '../../lib/format';
import type { ComponentItem, WishlistEntryView } from '../../lib/types';
import { useAppStore } from '../../stores/app-store';
import { Button } from '@/components/ui/button';

export function WishlistPage() {
  const queryClient = useQueryClient();
  const { user, setAuthModalOpen, setActivePage, putWorkbenchPart, openStorefrontPart, showToast } =
    useAppStore();

  const wishlistQuery = useQuery({
    queryKey: ['wishlist', user?.id],
    queryFn: ({ signal }) =>
      apiRequest<{ componentIds: string[]; items: WishlistEntryView[] }>('/wishlist', { signal }),
    enabled: Boolean(user),
  });

  const removeMutation = useMutation({
    mutationFn: (componentId: string) =>
      apiRequest(`/wishlist/${componentId}`, { method: 'DELETE' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['wishlist'] });
      showToast('Đã bỏ sản phẩm khỏi danh sách yêu thích');
    },
    onError: (err) =>
      showToast(err instanceof ApiClientError ? err.message : 'Không thể bỏ sản phẩm yêu thích'),
  });

  const addToCartMutation = useMutation({
    mutationFn: (componentId: string) =>
      apiRequest('/cart/items', {
        method: 'POST',
        body: JSON.stringify({ componentId, quantity: 1 }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['cart'] });
      showToast('Đã thêm sản phẩm vào giỏ hàng');
    },
    onError: (err) =>
      showToast(err instanceof ApiClientError ? err.message : 'Không thể thêm vào giỏ hàng'),
  });

  function handleMount(part: ComponentItem) {
    putWorkbenchPart(part);
    setActivePage('workbench');
    showToast(`Đã đưa "${part.name}" vào bàn Tự lắp thủ công`);
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-xl px-6 py-12 text-center">
        <Heart size={28} className="mx-auto mb-3 text-muted-foreground" />
        <h2 className="m-0 text-base font-semibold text-foreground">
          Đăng nhập để lưu danh sách linh kiện yêu thích
        </h2>
        <p className="mt-1.5 mb-5 text-[13px] text-muted-foreground">
          Lưu nhanh CPU, GPU, màn hình hay ngoại vi bạn quan tâm để so sánh và mua sau.
        </p>
        <Button type="button" className="rounded-full" onClick={() => setAuthModalOpen(true)}>
          <LogIn size={15} />
          <span>Đăng nhập ngay</span>
        </Button>
      </div>
    );
  }

  const items = wishlistQuery.data?.items ?? [];

  return (
    <div className="mx-auto flex max-w-[1440px] flex-col gap-6 px-6 py-7 lg:px-10">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-border pb-4">
        <div>
          <h1 className="m-0 text-[20px] font-semibold tracking-[-0.02em] text-foreground">
            Sản phẩm yêu thích ({items.length})
          </h1>
          <p className="mt-1 mb-0 text-[12.5px] text-muted-foreground">
            Theo dõi giá bán, tồn kho và đưa nhanh vào giỏ hàng hoặc bàn tự lắp.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          className="rounded-full"
          onClick={() => setActivePage('storefront')}
        >
          Tiếp tục xem Gian hàng
        </Button>
      </div>

      {wishlistQuery.isLoading ? (
        <div className="py-12 text-center text-[13px] text-muted-foreground">
          Đang tải danh sách yêu thích...
        </div>
      ) : items.length === 0 ? (
        <div className="mx-auto max-w-xl rounded-2xl bg-secondary/40 p-12 text-center">
          <Heart size={28} className="mx-auto mb-3 text-muted-foreground" />
          <h2 className="m-0 text-base font-semibold text-foreground">
            Chưa có sản phẩm nào trong danh sách yêu thích
          </h2>
          <p className="mt-1 mb-5 text-[13px] text-muted-foreground">
            Bấm biểu tượng trái tim trên bất kỳ linh kiện nào ở Gian hàng để lưu lại tại đây.
          </p>
          <Button type="button" className="rounded-full" onClick={() => setActivePage('storefront')}>
            Khám phá Gian hàng
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {items.map(({ component: part }) => (
            <div key={part.id} className="flex flex-col border-b border-border pb-5">
              <div className="relative overflow-hidden rounded-xl bg-[var(--img-backdrop)]">
                <button
                  type="button"
                  onClick={() => openStorefrontPart(part.id)}
                  className="flex aspect-[4/3] w-full items-center justify-center border-0 bg-transparent p-4 text-left"
                >
                  <img
                    src={resolvePartImageUrl(part.imageUrl)}
                    alt={part.name}
                    loading="lazy"
                    className="part-cutout-img max-h-full max-w-full object-contain"
                  />
                </button>
                <button
                  type="button"
                  aria-label={`Bỏ yêu thích ${part.name}`}
                  onClick={() => removeMutation.mutate(part.id)}
                  className="absolute top-2.5 right-2.5 inline-flex h-8 w-8 items-center justify-center rounded-full border border-border bg-card/90 text-[var(--err)] transition-colors hover:bg-[var(--err-soft)]"
                >
                  <Trash2 size={14} />
                </button>
              </div>

              <div className="mt-3 flex flex-1 flex-col">
                <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                  <span>
                    {CATEGORY_SHORT[part.category]} · {part.brand}
                  </span>
                  <span
                    className={
                      part.stockQuantity > 0 ? 'text-[var(--ok)]' : 'text-[var(--err)]'
                    }
                  >
                    {part.stockQuantity > 0 ? `Còn ${part.stockQuantity}` : 'Hết hàng'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => openStorefrontPart(part.id)}
                  className="mt-1 border-0 bg-transparent p-0 text-left text-[14px] font-semibold text-foreground hover:underline"
                >
                  {part.name}
                </button>
                <div className="mt-0.5 text-[12px] text-muted-foreground">{partSpecLine(part)}</div>
                <div className="mono mt-2 text-[15px] font-bold text-foreground">
                  {formatVnd(part.priceVnd)}
                </div>

                <div className="mt-3 flex items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    disabled={part.stockQuantity <= 0 || addToCartMutation.isPending}
                    onClick={() => addToCartMutation.mutate(part.id)}
                    className="flex-1 rounded-full text-[12px]"
                  >
                    <ShoppingCart size={13} />
                    <span>Thêm giỏ</span>
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => handleMount(part)}
                    className="rounded-full text-[12px]"
                  >
                    <Wrench size={13} />
                    <span>Lắp thử</span>
                  </Button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default WishlistPage;
