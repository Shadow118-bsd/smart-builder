import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Download } from 'lucide-react';
import { apiRequest, ApiClientError } from '../../lib/api-client';
import { downloadCsvFile } from '../../lib/csv-export';
import { formatVnd, friendlyOrderStatus } from '../../lib/format';
import type { OrderView, PaymentTransactionAdminView, RmaRequestItem } from '../../lib/types';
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

interface AdminTransactionsSectionProps {
  orders: OrderView[];
}

function rmaTone(status: RmaRequestItem['status']): { label: string; tone: 'warn' | 'info' | 'ok' | 'err' } {
  if (status === 'APPROVED') return { label: 'Đã duyệt', tone: 'info' };
  if (status === 'COMPLETED') return { label: 'Hoàn tất', tone: 'ok' };
  if (status === 'REJECTED') return { label: 'Từ chối', tone: 'err' };
  return { label: 'Chờ duyệt', tone: 'warn' };
}

export function AdminTransactionsSection({ orders }: AdminTransactionsSectionProps) {
  const queryClient = useQueryClient();
  const { showToast } = useAppStore();

  const [refundTarget, setRefundTarget] = useState<OrderView | null>(null);
  const [refundNote, setRefundNote] = useState('');
  const [rmaAction, setRmaAction] = useState<{
    rma: RmaRequestItem;
    nextStatus: 'APPROVED' | 'REJECTED' | 'COMPLETED';
  } | null>(null);
  const [rmaAdminNote, setRmaAdminNote] = useState('');

  const txQuery = useQuery({
    queryKey: ['admin-transactions'],
    queryFn: ({ signal }) =>
      apiRequest<{ items: PaymentTransactionAdminView[] }>('/admin/orders/transactions', { signal }),
  });

  const rmaQuery = useQuery({
    queryKey: ['admin-rma'],
    queryFn: ({ signal }) => apiRequest<{ items: RmaRequestItem[] }>('/admin/orders/rma', { signal }),
  });

  const confirmRefundMutation = useMutation({
    mutationFn: ({ orderId, note }: { orderId: string; note: string }) =>
      apiRequest(`/admin/orders/${orderId}/refund`, {
        method: 'PATCH',
        body: JSON.stringify({ refundNote: note }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
      void queryClient.invalidateQueries({ queryKey: ['orders'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-transactions'] });
      setRefundTarget(null);
      setRefundNote('');
      showToast('Đã xác nhận hoàn tiền thành công cho khách hàng');
    },
    onError: (err) =>
      showToast(err instanceof ApiClientError ? err.message : 'Không thể xác nhận hoàn tiền'),
  });

  const updateRmaMutation = useMutation({
    mutationFn: ({
      rmaId,
      status,
      adminNote,
    }: {
      rmaId: string;
      status: 'APPROVED' | 'REJECTED' | 'COMPLETED';
      adminNote?: string;
    }) =>
      apiRequest(`/admin/orders/rma/${rmaId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status, ...(adminNote?.trim() ? { adminNote: adminNote.trim() } : {}) }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin-rma'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
      void queryClient.invalidateQueries({ queryKey: ['orders'] });
      setRmaAction(null);
      setRmaAdminNote('');
      showToast('Đã cập nhật trạng thái bảo hành / đổi trả');
    },
    onError: (err) =>
      showToast(err instanceof ApiClientError ? err.message : 'Không thể cập nhật yêu cầu RMA'),
  });

  const pendingRefundOrders = orders.filter(
    (o) => o.orderStatus === 'CANCELLED' && o.paymentStatus === 'PAID' && o.refundStatus === 'REFUND_PENDING',
  );
  const transactions = txQuery.data?.items ?? [];
  const rmaItems = rmaQuery.data?.items ?? [];

  function handleExportTransactionsCsv() {
    downloadCsvFile(
      `spc-doi-soat-sepay-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Mã giao dịch SePay', 'Mã đơn', 'Số tiền nhận', 'Giá trị đơn', 'Chênh lệch', 'Nguồn', 'Trạng thái đơn', 'Hoàn tiền', 'Thời gian'],
      transactions.map((t) => [
        t.sepayTransactionId,
        t.orderCode,
        t.amountVnd,
        t.orderTotalVnd,
        t.differenceVnd,
        t.provider,
        friendlyOrderStatus(t.orderStatus).label,
        t.refundStatus,
        new Date(t.createdAt).toLocaleString('vi-VN'),
      ]),
    );
    showToast(`Đã xuất ${transactions.length} dòng đối soát giao dịch CSV`);
  }

  return (
    <div className="space-y-8">
      {/* 1. Pending Refunds Queue */}
      <section className="space-y-3">
        <div>
          <h2 className="m-0 text-[16px] font-semibold text-foreground">
            Hàng chờ Hoàn tiền VietQR ({pendingRefundOrders.length})
          </h2>
          <p className="mt-0.5 mb-0 text-[12px] text-muted-foreground">
            Các đơn đã thanh toán chuyển khoản nhưng bị hủy trước khi giao — cần xác nhận mã giao dịch hoàn tiền.
          </p>
        </div>

        {pendingRefundOrders.length === 0 ? (
          <div className="rounded-xl border border-border bg-secondary/35 p-5 text-[12.5px] text-muted-foreground">
            Hiện không có đơn hàng nào đang chờ hoàn tiền.
          </div>
        ) : (
          <div className="divide-y divide-border border-y border-border">
            {pendingRefundOrders.map((ord) => (
              <div key={ord.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-[12.5px]">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="code-mono font-bold text-foreground">{ord.orderCode}</span>
                    <StatusPill tone="warn" label="Chờ hoàn tiền" />
                    <span className="mono font-semibold text-foreground">{formatVnd(ord.totalAmountVnd)}</span>
                  </div>
                  <div className="mt-0.5 text-[11.5px] text-muted-foreground">
                    SĐT: {ord.phone} · {ord.shippingAddress}
                  </div>
                </div>
                <Button
                  type="button"
                  size="sm"
                  className="h-8 rounded-full text-[12px]"
                  onClick={() => {
                    setRefundTarget(ord);
                    setRefundNote('');
                  }}
                >
                  <CheckCircle2 size={13} />
                  <span>Xác nhận đã hoàn tiền</span>
                </Button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 2. RMA / Warranty Requests */}
      <section className="space-y-3">
        <div>
          <h2 className="m-0 text-[16px] font-semibold text-foreground">
            Yêu cầu Bảo hành &amp; Đổi trả ({rmaItems.length})
          </h2>
          <p className="mt-0.5 mb-0 text-[12px] text-muted-foreground">
            Tiếp nhận, phê duyệt và theo dõi xử lý bảo hành/đổi trả từ khách đã nhận hàng.
          </p>
        </div>

        {rmaItems.length === 0 ? (
          <div className="rounded-xl border border-border bg-secondary/35 p-5 text-[12.5px] text-muted-foreground">
            Chưa có yêu cầu bảo hành hoặc đổi trả nào.
          </div>
        ) : (
          <div className="divide-y divide-border border-y border-border">
            {rmaItems.map((rma) => {
              const st = rmaTone(rma.status);
              return (
                <div key={rma.id} className="flex flex-wrap items-start justify-between gap-3 py-3 text-[12.5px]">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="code-mono font-bold text-foreground">
                        {rma.order?.orderCode ?? rma.orderId.slice(0, 8)}
                      </span>
                      <StatusPill
                        tone="info"
                        label={rma.type === 'WARRANTY' ? 'Bảo hành' : 'Đổi trả'}
                      />
                      <StatusPill tone={st.tone} label={st.label} />
                    </div>
                    <div className="mt-1 font-medium text-foreground">{rma.reason}</div>
                    <div className="text-[12px] text-muted-foreground">{rma.description}</div>
                    {rma.adminNote && (
                      <div className="mt-1 text-[11.5px] text-[var(--fg-2)]">
                        Ghi chú xử lý: {rma.adminNote}
                      </div>
                    )}
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                    {rma.status === 'REQUESTED' && (
                      <>
                        <Button
                          type="button"
                          size="sm"
                          className="h-7 rounded-full text-[11.5px]"
                          onClick={() => {
                            setRmaAction({ rma, nextStatus: 'APPROVED' });
                            setRmaAdminNote('');
                          }}
                        >
                          Duyệt
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-7 rounded-full border-[var(--err)]/40 text-[11.5px] text-[var(--err)]"
                          onClick={() => {
                            setRmaAction({ rma, nextStatus: 'REJECTED' });
                            setRmaAdminNote('');
                          }}
                        >
                          Từ chối
                        </Button>
                      </>
                    )}
                    {rma.status === 'APPROVED' && (
                      <Button
                        type="button"
                        size="sm"
                        className="h-7 rounded-full text-[11.5px]"
                        onClick={() => {
                          setRmaAction({ rma, nextStatus: 'COMPLETED' });
                          setRmaAdminNote('');
                        }}
                      >
                        Đánh dấu hoàn tất
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 3. SePay Payment Transactions Reconciliation */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="m-0 text-[16px] font-semibold text-foreground">
              Đối soát Giao dịch SePay ({transactions.length})
            </h2>
            <p className="mt-0.5 mb-0 text-[12px] text-muted-foreground">
              Lịch sử giao dịch chuyển khoản ngân hàng khớp tự động qua Webhook/Polling.
            </p>
          </div>
          {transactions.length > 0 && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleExportTransactionsCsv}
              className="h-8 rounded-full text-[12px]"
            >
              <Download size={13} />
              <span>Xuất CSV đối soát</span>
            </Button>
          )}
        </div>

        {transactions.length === 0 ? (
          <div className="rounded-xl border border-border bg-secondary/35 p-5 text-[12.5px] text-muted-foreground">
            Chưa ghi nhận giao dịch chuyển khoản SePay nào.
          </div>
        ) : (
          <div className="overflow-x-auto border-y border-border">
            <table className="w-full border-collapse text-[12px]">
              <thead>
                <tr className="border-b border-border text-left text-[11px] uppercase tracking-[0.04em] text-muted-foreground">
                  <th className="py-2.5 pr-3">Mã giao dịch</th>
                  <th className="py-2.5 px-3">Mã đơn</th>
                  <th className="py-2.5 px-3 text-right">Số tiền nhận</th>
                  <th className="py-2.5 px-3 text-right">Chênh lệch</th>
                  <th className="py-2.5 px-3">Trạng thái đơn</th>
                  <th className="py-2.5 pl-3 text-right">Thời gian</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {transactions.map((t) => (
                  <tr key={t.id}>
                    <td className="py-2.5 pr-3">
                      <div className="code-mono font-medium text-foreground">{t.sepayTransactionId}</div>
                      <div className="max-w-[240px] truncate text-[11px] text-muted-foreground">
                        {t.rawContent}
                      </div>
                    </td>
                    <td className="code-mono py-2.5 px-3 font-semibold text-foreground">{t.orderCode}</td>
                    <td className="mono py-2.5 px-3 text-right font-semibold text-[var(--ok)]">
                      {formatVnd(t.amountVnd)}
                    </td>
                    <td
                      className={`mono py-2.5 px-3 text-right ${
                        t.differenceVnd === 0 ? 'text-muted-foreground' : 'font-semibold text-[var(--warn)]'
                      }`}
                    >
                      {t.differenceVnd === 0
                        ? 'Khớp 100%'
                        : `${t.differenceVnd > 0 ? '+' : ''}${formatVnd(t.differenceVnd)}`}
                    </td>
                    <td className="py-2.5 px-3">
                      <StatusPill
                        tone={friendlyOrderStatus(t.orderStatus).tone}
                        label={friendlyOrderStatus(t.orderStatus).label}
                      />
                    </td>
                    <td className="mono py-2.5 pl-3 text-right text-muted-foreground">
                      {new Date(t.createdAt).toLocaleString('vi-VN')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Refund Confirm Dialog */}
      <Dialog open={Boolean(refundTarget)} onOpenChange={(o) => !o && setRefundTarget(null)}>
        <DialogContent className="border-border bg-card text-card-foreground sm:max-w-[440px]">
          {refundTarget && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                confirmRefundMutation.mutate({ orderId: refundTarget.id, note: refundNote });
              }}
              className="space-y-3"
            >
              <DialogHeader>
                <DialogTitle>Xác nhận hoàn tiền đơn {refundTarget.orderCode}</DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground">
                  Số tiền hoàn: {formatVnd(refundTarget.totalAmountVnd)}. Nhập mã tham chiếu giao dịch chuyển khoản hoàn tiền.
                </DialogDescription>
              </DialogHeader>
              <div>
                <label className="field-label" htmlFor="refund-note-input">
                  Mã giao dịch / Ghi chú hoàn tiền
                </label>
                <Input
                  id="refund-note-input"
                  value={refundNote}
                  onChange={(e) => setRefundNote(e.target.value)}
                  placeholder="VD: MB FT270102998811 - Đã hoàn 100%"
                  required
                  minLength={3}
                  className="bg-background text-[12.5px]"
                />
              </div>
              <DialogFooter className="gap-2">
                <Button type="button" variant="outline" onClick={() => setRefundTarget(null)}>
                  Hủy
                </Button>
                <Button type="submit" disabled={confirmRefundMutation.isPending}>
                  {confirmRefundMutation.isPending ? 'Đang lưu...' : 'Xác nhận đã hoàn tiền'}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* RMA Action Dialog */}
      <Dialog open={Boolean(rmaAction)} onOpenChange={(o) => !o && setRmaAction(null)}>
        <DialogContent className="border-border bg-card text-card-foreground sm:max-w-[440px]">
          {rmaAction && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                updateRmaMutation.mutate({
                  rmaId: rmaAction.rma.id,
                  status: rmaAction.nextStatus,
                  adminNote: rmaAdminNote,
                });
              }}
              className="space-y-3"
            >
              <DialogHeader>
                <DialogTitle>
                  {rmaAction.nextStatus === 'APPROVED'
                    ? 'Chấp thuận yêu cầu Bảo hành / Đổi trả'
                    : rmaAction.nextStatus === 'REJECTED'
                      ? 'Từ chối yêu cầu Bảo hành / Đổi trả'
                      : 'Hoàn tất xử lý Bảo hành / Đổi trả'}
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground">
                  Lý do khách gửi: {rmaAction.rma.reason}
                </DialogDescription>
              </DialogHeader>
              <div>
                <label className="field-label" htmlFor="rma-admin-note">
                  Ghi chú phản hồi cho khách {rmaAction.nextStatus === 'REJECTED' ? '(bắt buộc)' : '(tùy chọn)'}
                </label>
                <Input
                  id="rma-admin-note"
                  value={rmaAdminNote}
                  onChange={(e) => setRmaAdminNote(e.target.value)}
                  placeholder="VD: Mời quý khách gửi linh kiện về trung tâm bảo hành Q.10"
                  required={rmaAction.nextStatus === 'REJECTED'}
                  minLength={rmaAction.nextStatus === 'REJECTED' ? 3 : 0}
                  className="bg-background text-[12.5px]"
                />
              </div>
              <DialogFooter className="gap-2">
                <Button type="button" variant="outline" onClick={() => setRmaAction(null)}>
                  Quay lại
                </Button>
                <Button
                  type="submit"
                  variant={rmaAction.nextStatus === 'REJECTED' ? 'destructive' : 'default'}
                  disabled={updateRmaMutation.isPending}
                >
                  Xác nhận
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
