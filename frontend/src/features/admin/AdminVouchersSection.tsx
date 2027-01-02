import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Power, Trash2 } from 'lucide-react';
import { apiRequest, ApiClientError } from '../../lib/api-client';
import { formatVnd } from '../../lib/format';
import type { VoucherItem } from '../../lib/types';
import { useAppStore } from '../../stores/app-store';
import { StatusPill } from '../../components/StatusPill';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

export function AdminVouchersSection() {
  const queryClient = useQueryClient();
  const { showToast } = useAppStore();

  const [code, setCode] = useState('');
  const [description, setDescription] = useState('');
  const [discountType, setDiscountType] = useState<'FIXED_AMOUNT' | 'PERCENT'>('FIXED_AMOUNT');
  const [discountValue, setDiscountValue] = useState('300000');
  const [minOrderVnd, setMinOrderVnd] = useState('10000000');
  const [maxDiscountVnd, setMaxDiscountVnd] = useState('1000000');
  const [usageLimit, setUsageLimit] = useState('100');
  const [perUserLimit, setPerUserLimit] = useState('1');
  const [expiresAtDate, setExpiresAtDate] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<VoucherItem | null>(null);

  const vouchersQuery = useQuery({
    queryKey: ['admin-vouchers'],
    queryFn: ({ signal }) => apiRequest<{ items: VoucherItem[] }>('/vouchers/admin', { signal }),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiRequest<VoucherItem>('/vouchers/admin', {
        method: 'POST',
        body: JSON.stringify({
          code: code.trim().toUpperCase(),
          description: description.trim(),
          discountType,
          discountValue: Number(discountValue),
          minOrderVnd: Number(minOrderVnd) || 0,
          maxDiscountVnd:
            discountType === 'PERCENT' && Number(maxDiscountVnd) > 0
              ? Number(maxDiscountVnd)
              : null,
          usageLimit: Number(usageLimit) || 100,
          perUserLimit: Number(perUserLimit) || 1,
          expiresAt: expiresAtDate ? new Date(`${expiresAtDate}T23:59:59.000Z`).toISOString() : null,
        }),
      }),
    onSuccess: (created) => {
      void queryClient.invalidateQueries({ queryKey: ['admin-vouchers'] });
      void queryClient.invalidateQueries({ queryKey: ['public-vouchers'] });
      setCode('');
      setDescription('');
      showToast(`Đã tạo mã giảm giá ${created.code}`);
    },
    onError: (err) =>
      showToast(err instanceof ApiClientError ? err.message : 'Không thể tạo mã giảm giá'),
  });

  const toggleMutation = useMutation({
    mutationFn: (v: VoucherItem) =>
      apiRequest<VoucherItem>(`/vouchers/admin/${v.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !v.isActive }),
      }),
    onSuccess: (updated) => {
      void queryClient.invalidateQueries({ queryKey: ['admin-vouchers'] });
      void queryClient.invalidateQueries({ queryKey: ['public-vouchers'] });
      showToast(updated.isActive ? `Đã bật mã ${updated.code}` : `Đã tạm ngưng mã ${updated.code}`);
    },
    onError: (err) =>
      showToast(err instanceof ApiClientError ? err.message : 'Không thể cập nhật mã giảm giá'),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiRequest(`/vouchers/admin/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin-vouchers'] });
      void queryClient.invalidateQueries({ queryKey: ['public-vouchers'] });
      setDeleteTarget(null);
      showToast('Đã xóa mã giảm giá');
    },
    onError: (err) =>
      showToast(err instanceof ApiClientError ? err.message : 'Không thể xóa mã giảm giá'),
  });

  function handleCreate(e: FormEvent) {
    e.preventDefault();
    createMutation.mutate();
  }

  const vouchers = vouchersQuery.data?.items ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="m-0 text-[16px] font-semibold text-foreground">
          Quản lý Mã giảm giá ({vouchers.length})
        </h2>
        <p className="mt-0.5 mb-0 text-[12px] text-muted-foreground">
          Tạo chiến dịch khuyến mãi theo số tiền cố định hoặc phần trăm kèm giới hạn lượt dùng.
        </p>
      </div>

      <form
        onSubmit={handleCreate}
        className="grid grid-cols-1 gap-3 rounded-2xl bg-secondary/50 p-4 text-[12.5px] md:grid-cols-4"
      >
        <div>
          <label className="field-label" htmlFor="v-code">
            Mã Voucher
          </label>
          <Input
            id="v-code"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="VD: TET2027"
            required
            className="code-mono h-8 bg-background text-[12.5px]"
          />
        </div>
        <div className="md:col-span-2">
          <label className="field-label" htmlFor="v-desc">
            Mô tả chương trình
          </label>
          <Input
            id="v-desc"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Giảm 300k cho đơn PC từ 10 triệu"
            required
            className="h-8 bg-background text-[12.5px]"
          />
        </div>
        <div>
          <label className="field-label" htmlFor="v-type">
            Loại giảm
          </label>
          <select
            id="v-type"
            value={discountType}
            onChange={(e) => setDiscountType(e.target.value as 'FIXED_AMOUNT' | 'PERCENT')}
            className="h-8 w-full rounded-md border border-input bg-background px-2.5 text-[12.5px] text-foreground"
          >
            <option value="FIXED_AMOUNT">Số tiền cố định (₫)</option>
            <option value="PERCENT">Phần trăm (%)</option>
          </select>
        </div>

        <div>
          <label className="field-label" htmlFor="v-val">
            {discountType === 'PERCENT' ? 'Mức giảm (%)' : 'Mức giảm (₫)'}
          </label>
          <Input
            id="v-val"
            type="number"
            min={1}
            value={discountValue}
            onChange={(e) => setDiscountValue(e.target.value)}
            required
            className="mono h-8 bg-background text-[12.5px]"
          />
        </div>
        <div>
          <label className="field-label" htmlFor="v-min">
            Đơn tối thiểu (₫)
          </label>
          <Input
            id="v-min"
            type="number"
            min={0}
            value={minOrderVnd}
            onChange={(e) => setMinOrderVnd(e.target.value)}
            className="mono h-8 bg-background text-[12.5px]"
          />
        </div>
        {discountType === 'PERCENT' ? (
          <div>
            <label className="field-label" htmlFor="v-max">
              Giảm tối đa (₫)
            </label>
            <Input
              id="v-max"
              type="number"
              min={1000}
              value={maxDiscountVnd}
              onChange={(e) => setMaxDiscountVnd(e.target.value)}
              className="mono h-8 bg-background text-[12.5px]"
            />
          </div>
        ) : (
          <div>
            <label className="field-label" htmlFor="v-exp">
              Hạn sử dụng (tùy chọn)
            </label>
            <Input
              id="v-exp"
              type="date"
              value={expiresAtDate}
              onChange={(e) => setExpiresAtDate(e.target.value)}
              className="h-8 bg-background text-[12.5px]"
            />
          </div>
        )}
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="field-label" htmlFor="v-limit">
              Tổng lượt
            </label>
            <Input
              id="v-limit"
              type="number"
              min={1}
              value={usageLimit}
              onChange={(e) => setUsageLimit(e.target.value)}
              className="mono h-8 bg-background text-[12.5px]"
            />
          </div>
          <div>
            <label className="field-label" htmlFor="v-per-user">
              Lượt/khách
            </label>
            <Input
              id="v-per-user"
              type="number"
              min={1}
              value={perUserLimit}
              onChange={(e) => setPerUserLimit(e.target.value)}
              className="mono h-8 bg-background text-[12.5px]"
            />
          </div>
        </div>

        <div className="flex items-end justify-end md:col-span-4">
          <Button
            type="submit"
            size="sm"
            disabled={createMutation.isPending}
            className="h-8 rounded-full px-4 text-[12px]"
          >
            <Plus size={13} />
            <span>{createMutation.isPending ? 'Đang tạo...' : 'Tạo mã giảm giá'}</span>
          </Button>
        </div>
      </form>

      <div className="overflow-x-auto border-y border-border">
        <table className="w-full border-collapse text-[12.5px]">
          <thead>
            <tr className="border-b border-border text-left text-[11px] uppercase tracking-[0.04em] text-muted-foreground">
              <th className="py-2.5 pr-3">Mã</th>
              <th className="py-2.5 px-3">Mức giảm</th>
              <th className="py-2.5 px-3">Đơn tối thiểu</th>
              <th className="py-2.5 px-3">Đã dùng</th>
              <th className="py-2.5 px-3">Hạn dùng</th>
              <th className="py-2.5 px-3">Trạng thái</th>
              <th className="py-2.5 pl-3 text-right">Thao tác</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/70">
            {vouchers.map((v) => (
              <tr key={v.id}>
                <td className="py-3 pr-3">
                  <div className="code-mono font-bold text-foreground">{v.code}</div>
                  <div className="text-[11.5px] text-muted-foreground">{v.description}</div>
                </td>
                <td className="mono py-3 px-3 font-semibold text-foreground">
                  {v.discountType === 'PERCENT'
                    ? `${v.discountValue}%${v.maxDiscountVnd ? ` (tối đa ${formatVnd(v.maxDiscountVnd)})` : ''}`
                    : formatVnd(v.discountValue)}
                </td>
                <td className="mono py-3 px-3 text-muted-foreground">{formatVnd(v.minOrderVnd)}</td>
                <td className="mono py-3 px-3 text-foreground">
                  {v.usedCount} / {v.usageLimit}
                </td>
                <td className="py-3 px-3 text-muted-foreground">
                  {v.expiresAt ? new Date(v.expiresAt).toLocaleDateString('vi-VN') : 'Không giới hạn'}
                </td>
                <td className="py-3 px-3">
                  <StatusPill
                    tone={v.isActive ? 'ok' : 'warn'}
                    label={v.isActive ? 'Đang áp dụng' : 'Tạm ngưng'}
                  />
                </td>
                <td className="py-3 pl-3 text-right">
                  <div className="inline-flex items-center gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => toggleMutation.mutate(v)}
                      className="h-7 rounded-full text-[11px]"
                    >
                      <Power size={11} />
                      <span>{v.isActive ? 'Tạm ngưng' : 'Bật lại'}</span>
                    </Button>
                    <button
                      type="button"
                      aria-label={`Xóa mã ${v.code}`}
                      onClick={() => setDeleteTarget(v)}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-transparent bg-transparent text-muted-foreground hover:bg-[var(--err-soft)] hover:text-[var(--err)]"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Dialog open={Boolean(deleteTarget)} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <DialogContent
          role="alertdialog"
          className="border-border bg-card text-card-foreground sm:max-w-[400px]"
        >
          <DialogHeader>
            <DialogTitle>Xóa mã giảm giá {deleteTarget?.code}?</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Mã giảm giá này sẽ bị xóa vĩnh viễn và không thể áp dụng cho các đơn mới.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="mt-2 gap-2">
            <Button type="button" variant="outline" onClick={() => setDeleteTarget(null)}>
              Quay lại
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
            >
              Xác nhận xóa
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
