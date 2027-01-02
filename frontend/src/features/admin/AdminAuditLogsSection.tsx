import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { apiRequest } from '../../lib/api-client';
import type { AuditLogItem } from '../../lib/types';
import { StatusPill } from '../../components/StatusPill';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export function AdminAuditLogsSection() {
  const [actionFilter, setActionFilter] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [resultFilter, setResultFilter] = useState('');
  const [page, setPage] = useState(1);

  const logsQuery = useQuery({
    queryKey: ['admin-audit-logs', actionFilter, roleFilter, resultFilter, page],
    queryFn: ({ signal }) => {
      const params = new URLSearchParams({ page: String(page), limit: '25' });
      if (actionFilter.trim()) params.set('action', actionFilter.trim());
      if (roleFilter) params.set('actorRole', roleFilter);
      if (resultFilter) params.set('result', resultFilter);
      return apiRequest<{
        items: AuditLogItem[];
        total: number;
        page: number;
        totalPages: number;
      }>(`/admin/audit-logs?${params.toString()}`, { signal });
    },
  });

  const items = logsQuery.data?.items ?? [];
  const total = logsQuery.data?.total ?? 0;
  const totalPages = logsQuery.data?.totalPages ?? 1;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="m-0 text-[16px] font-semibold text-foreground">
            Nhật ký hệ thống ({total})
          </h2>
          <p className="mt-0.5 mb-0 text-[12px] text-muted-foreground">
            Ghi nhận bất biến mọi thao tác tạo đơn, thanh toán, đổi trạng thái, hoàn tiền, voucher và khóa tài khoản.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-52">
            <Search
              size={13}
              className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              value={actionFilter}
              onChange={(e) => {
                setActionFilter(e.target.value);
                setPage(1);
              }}
              placeholder="Lọc hành động (ORDER...)"
              aria-label="Lọc hành động nhật ký"
              className="h-8 rounded-full bg-card pl-8 text-[12px]"
            />
          </div>
          <select
            aria-label="Lọc vai trò thực hiện"
            value={roleFilter}
            onChange={(e) => {
              setRoleFilter(e.target.value);
              setPage(1);
            }}
            className="h-8 rounded-full border border-border bg-card px-3 text-[12px] text-foreground outline-none"
          >
            <option value="">Mọi vai trò</option>
            <option value="ADMIN">ADMIN</option>
            <option value="USER">USER</option>
            <option value="SYSTEM">SYSTEM</option>
          </select>
          <select
            aria-label="Lọc kết quả nhật ký"
            value={resultFilter}
            onChange={(e) => {
              setResultFilter(e.target.value);
              setPage(1);
            }}
            className="h-8 rounded-full border border-border bg-card px-3 text-[12px] text-foreground outline-none"
          >
            <option value="">Mọi kết quả</option>
            <option value="SUCCESS">Thành công</option>
            <option value="DENIED">Từ chối</option>
            <option value="FAILED">Thất bại</option>
          </select>
        </div>
      </div>

      {logsQuery.isLoading ? (
        <div className="py-10 text-center text-[13px] text-muted-foreground">
          Đang tải nhật ký hệ thống...
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-xl border border-border bg-card p-8 text-center text-[13px] text-muted-foreground">
          Chưa có bản ghi nhật ký phù hợp bộ lọc.
        </div>
      ) : (
        <div className="overflow-x-auto border-y border-border">
          <table className="w-full border-collapse text-[12px]">
            <thead>
              <tr className="border-b border-border text-left text-[11px] uppercase tracking-[0.04em] text-muted-foreground">
                <th className="py-2.5 pr-3">Thời gian</th>
                <th className="py-2.5 px-3">Hành động</th>
                <th className="py-2.5 px-3">Tác nhân</th>
                <th className="py-2.5 px-3">Tài nguyên</th>
                <th className="py-2.5 px-3">Kết quả</th>
                <th className="py-2.5 pl-3">Chi tiết</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {items.map((log) => (
                <tr key={log.id}>
                  <td className="mono py-2.5 pr-3 whitespace-nowrap text-muted-foreground">
                    {new Date(log.createdAt).toLocaleString('vi-VN')}
                  </td>
                  <td className="code-mono py-2.5 px-3 font-semibold text-foreground">{log.action}</td>
                  <td className="py-2.5 px-3">
                    <span className="rounded bg-secondary px-1.5 py-0.5 text-[10.5px] font-semibold text-foreground">
                      {log.actorRole}
                    </span>
                    <div className="code-mono mt-0.5 max-w-[140px] truncate text-[10.5px] text-muted-foreground">
                      {log.actorId}
                    </div>
                  </td>
                  <td className="code-mono py-2.5 px-3 text-muted-foreground">{log.resource}</td>
                  <td className="py-2.5 px-3">
                    <StatusPill
                      tone={log.result === 'SUCCESS' ? 'ok' : log.result === 'DENIED' ? 'warn' : 'err'}
                      label={
                        log.result === 'SUCCESS'
                          ? 'Thành công'
                          : log.result === 'DENIED'
                            ? 'Từ chối'
                            : 'Thất bại'
                      }
                    />
                  </td>
                  <td className="code-mono max-w-[260px] truncate py-2.5 pl-3 text-[11px] text-muted-foreground">
                    {JSON.stringify(log.contextJson)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-end gap-2 text-[12px]">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="h-7 rounded-full"
          >
            <ChevronLeft size={13} />
            <span>Trước</span>
          </Button>
          <span className="mono text-muted-foreground">
            Trang {page} / {totalPages}
          </span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="h-7 rounded-full"
          >
            <span>Sau</span>
            <ChevronRight size={13} />
          </Button>
        </div>
      )}
    </div>
  );
}
