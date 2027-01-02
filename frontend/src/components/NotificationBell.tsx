import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, CheckCheck } from 'lucide-react';
import { apiRequest } from '../lib/api-client';
import type { NotificationItem } from '../lib/types';
import { useAppStore } from '../stores/app-store';

export function NotificationBell() {
  const queryClient = useQueryClient();
  const { user, openOrdersPage, setActivePage } = useAppStore();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    if (open) {
      document.addEventListener('mousedown', handleOutside);
      return () => document.removeEventListener('mousedown', handleOutside);
    }
  }, [open]);

  const notificationsQuery = useQuery({
    queryKey: ['notifications', user?.id],
    queryFn: ({ signal }) =>
      apiRequest<{ items: NotificationItem[]; unreadCount: number }>('/notifications', { signal }),
    enabled: Boolean(user),
    staleTime: 20_000,
    refetchInterval: 30_000,
  });

  const markReadMutation = useMutation({
    mutationFn: (id: string) =>
      apiRequest(`/notifications/${id}/read`, { method: 'PATCH' }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });

  const markAllReadMutation = useMutation({
    mutationFn: () => apiRequest('/notifications/read-all', { method: 'PATCH' }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });

  if (!user) return null;

  const items = notificationsQuery.data?.items ?? [];
  const unreadCount = notificationsQuery.data?.unreadCount ?? 0;

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={`Thông báo (${unreadCount} chưa đọc)`}
        title="Thông báo"
        className="relative inline-flex h-8 w-8 items-center justify-center rounded-full border border-border bg-transparent text-muted-foreground transition-colors hover:border-foreground hover:text-foreground"
      >
        <Bell size={14} aria-hidden="true" />
        {unreadCount > 0 && (
          <span className="mono absolute -top-1 -right-1 grid h-4 min-w-4 place-items-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Danh sách thông báo"
          className="absolute right-0 z-50 mt-2 w-80 overflow-hidden rounded-xl border border-border bg-card shadow-[var(--shadow-md)] sm:w-96"
        >
          <div className="flex items-center justify-between border-b border-border px-3.5 py-2.5">
            <span className="text-[12.5px] font-semibold text-foreground">
              Thông báo {unreadCount > 0 ? `(${unreadCount} mới)` : ''}
            </span>
            {unreadCount > 0 && (
              <button
                type="button"
                disabled={markAllReadMutation.isPending}
                onClick={() => markAllReadMutation.mutate()}
                className="inline-flex items-center gap-1 border-0 bg-transparent p-0 text-[11.5px] font-medium text-muted-foreground transition-colors hover:text-foreground"
              >
                <CheckCheck size={13} />
                <span>Đọc tất cả</span>
              </button>
            )}
          </div>

          <div className="max-h-80 divide-y divide-border/70 overflow-y-auto">
            {items.length === 0 ? (
              <div className="px-4 py-8 text-center text-[12px] text-muted-foreground">
                Chưa có thông báo mới nào.
              </div>
            ) : (
              items.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => {
                    if (!n.isRead) markReadMutation.mutate(n.id);
                    setOpen(false);
                    if (n.linkPage === 'orders') {
                      openOrdersPage();
                    } else if (n.linkPage === 'storefront') {
                      setActivePage('storefront');
                    }
                  }}
                  className={`flex w-full flex-col gap-0.5 border-0 px-3.5 py-2.5 text-left transition-colors hover:bg-secondary ${
                    n.isRead ? 'bg-transparent' : 'bg-secondary/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12px] font-semibold text-foreground">{n.title}</span>
                    {!n.isRead && (
                      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
                    )}
                  </div>
                  <p className="m-0 text-[11.5px] leading-snug text-muted-foreground">{n.message}</p>
                  <span className="mt-0.5 text-[10.5px] text-muted-foreground/80">
                    {new Date(n.createdAt).toLocaleString('vi-VN')}
                  </span>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
