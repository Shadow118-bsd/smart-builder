import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Lock, Search, Unlock } from 'lucide-react';
import { apiRequest, ApiClientError } from '../../lib/api-client';
import { formatVnd } from '../../lib/format';
import type { AdminUserItem } from '../../lib/types';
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

export function AdminUsersSection() {
  const queryClient = useQueryClient();
  const { user: currentUser, showToast } = useAppStore();
  const [search, setSearch] = useState('');
  const [lockTarget, setLockTarget] = useState<AdminUserItem | null>(null);
  const [lockReason, setLockReason] = useState('');

  const usersQuery = useQuery({
    queryKey: ['admin-users', search],
    queryFn: ({ signal }) => {
      const qs = search.trim() ? `?q=${encodeURIComponent(search.trim())}` : '';
      return apiRequest<{ items: AdminUserItem[] }>(`/auth/admin/users${qs}`, { signal });
    },
  });

  const lockMutation = useMutation({
    mutationFn: ({ id, isLocked, reason }: { id: string; isLocked: boolean; reason?: string }) =>
      apiRequest(`/auth/admin/users/${id}/lock`, {
        method: 'PATCH',
        body: JSON.stringify({ isLocked, ...(reason?.trim() ? { reason: reason.trim() } : {}) }),
      }),
    onSuccess: (_, vars) => {
      void queryClient.invalidateQueries({ queryKey: ['admin-users'] });
      setLockTarget(null);
      setLockReason('');
      showToast(vars.isLocked ? 'Đã tạm khóa tài khoản khách hàng' : 'Đã mở khóa tài khoản khách hàng');
    },
    onError: (err) =>
      showToast(err instanceof ApiClientError ? err.message : 'Không thể cập nhật trạng thái tài khoản'),
  });

  const users = usersQuery.data?.items ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="m-0 text-[16px] font-semibold text-foreground">
            Quản lý Khách hàng ({users.length})
          </h2>
          <p className="mt-0.5 mb-0 text-[12px] text-muted-foreground">
            Theo dõi lịch sử mua hàng, tổng chi tiêu và kiểm soát trạng thái tài khoản.
          </p>
        </div>
        <div className="relative w-full sm:w-72">
          <Search
            size={14}
            className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm theo tên, email hoặc SĐT..."
            aria-label="Tìm kiếm khách hàng"
            className="h-9 rounded-full bg-card pl-9 text-[12.5px]"
          />
        </div>
      </div>

      {usersQuery.isLoading ? (
        <div className="py-10 text-center text-[13px] text-muted-foreground">
          Đang tải danh sách tài khoản...
        </div>
      ) : users.length === 0 ? (
        <div className="rounded-xl border border-border bg-card p-8 text-center text-[13px] text-muted-foreground">
          Không tìm thấy tài khoản nào khớp từ khóa.
        </div>
      ) : (
        <div className="overflow-x-auto border-y border-border">
          <table className="w-full border-collapse text-[12.5px]">
            <thead>
              <tr className="border-b border-border text-left text-[11px] uppercase tracking-[0.04em] text-muted-foreground">
                <th className="py-2.5 pr-3">Khách hàng</th>
                <th className="py-2.5 px-3">Liên hệ</th>
                <th className="py-2.5 px-3">Vai trò</th>
                <th className="py-2.5 px-3 text-right">Số đơn</th>
                <th className="py-2.5 px-3 text-right">Tổng chi tiêu</th>
                <th className="py-2.5 px-3">Trạng thái</th>
                <th className="py-2.5 pl-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {users.map((u) => {
                const isSelf = u.id === currentUser?.id;
                const canToggleLock = u.role !== 'ADMIN' && !isSelf;
                return (
                  <tr key={u.id}>
                    <td className="py-3 pr-3">
                      <div className="font-semibold text-foreground">{u.fullName}</div>
                      <div className="code-mono text-[11px] text-muted-foreground">{u.email}</div>
                    </td>
                    <td className="py-3 px-3 text-muted-foreground">
                      <div className="mono text-foreground">{u.phone || '—'}</div>
                      <div className="max-w-[220px] truncate text-[11.5px]">
                        {u.defaultAddress || 'Chưa cập nhật địa chỉ'}
                      </div>
                    </td>
                    <td className="py-3 px-3">
                      <StatusPill
                        tone={u.role === 'ADMIN' ? 'info' : 'ok'}
                        label={u.role === 'ADMIN' ? 'Quản trị viên' : 'Khách hàng'}
                      />
                    </td>
                    <td className="mono py-3 px-3 text-right font-medium text-foreground">
                      {u.orderCount}
                    </td>
                    <td className="mono py-3 px-3 text-right font-semibold text-foreground">
                      {formatVnd(u.totalSpentVnd)}
                    </td>
                    <td className="py-3 px-3">
                      <StatusPill
                        tone={u.isLocked ? 'err' : 'ok'}
                        label={u.isLocked ? 'Đang bị khóa' : 'Hoạt động'}
                      />
                    </td>
                    <td className="py-3 pl-3 text-right">
                      {canToggleLock ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setLockTarget(u);
                            setLockReason('');
                          }}
                          className={`h-7 rounded-full text-[11.5px] ${
                            u.isLocked
                              ? ''
                              : 'border-[var(--err)]/40 text-[var(--err)] hover:bg-[var(--err-soft)]'
                          }`}
                        >
                          {u.isLocked ? <Unlock size={12} /> : <Lock size={12} />}
                          <span>{u.isLocked ? 'Mở khóa' : 'Khóa'}</span>
                        </Button>
                      ) : (
                        <span className="text-[11px] text-muted-foreground">Được bảo vệ</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <Dialog open={Boolean(lockTarget)} onOpenChange={(o) => !o && setLockTarget(null)}>
        <DialogContent
          role="alertdialog"
          className="border-border bg-card text-card-foreground sm:max-w-[430px]"
        >
          {lockTarget && (
            <>
              <DialogHeader>
                <DialogTitle>
                  {lockTarget.isLocked
                    ? `Mở khóa tài khoản ${lockTarget.fullName}?`
                    : `Tạm khóa tài khoản ${lockTarget.fullName}?`}
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground">
                  {lockTarget.isLocked
                    ? 'Khách hàng sẽ có thể đăng nhập và đặt hàng trở lại ngay lập tức.'
                    : 'Tài khoản bị khóa sẽ bị chặn đăng nhập và mọi phiên làm việc hiện tại sẽ bị từ chối.'}
                </DialogDescription>
              </DialogHeader>
              {!lockTarget.isLocked && (
                <div>
                  <label className="field-label" htmlFor="lock-reason">
                    Lý do tạm khóa (tùy chọn)
                  </label>
                  <Input
                    id="lock-reason"
                    value={lockReason}
                    onChange={(e) => setLockReason(e.target.value)}
                    placeholder="VD: Đặt đơn ảo lặp lại nhiều lần"
                    className="bg-background text-[12.5px]"
                  />
                </div>
              )}
              <DialogFooter className="mt-2 gap-2">
                <Button type="button" variant="outline" onClick={() => setLockTarget(null)}>
                  Quay lại
                </Button>
                <Button
                  type="button"
                  variant={lockTarget.isLocked ? 'default' : 'destructive'}
                  disabled={lockMutation.isPending}
                  onClick={() =>
                    lockMutation.mutate({
                      id: lockTarget.id,
                      isLocked: !lockTarget.isLocked,
                      reason: lockReason,
                    })
                  }
                >
                  {lockTarget.isLocked ? 'Xác nhận mở khóa' : 'Xác nhận khóa tài khoản'}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
