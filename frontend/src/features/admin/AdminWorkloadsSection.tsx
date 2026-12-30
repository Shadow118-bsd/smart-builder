import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { apiRequest, ApiClientError } from '../../lib/api-client';
import type { WorkloadItem } from '../../lib/types';
import { useAppStore } from '../../stores/app-store';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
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

interface WorkloadFormState {
  id: string;
  name: string;
  description: string;
  alphaCpu: number;
  betaPerf: number;
  betaFit: number;
  betaValue: number;
  minRamGb: number;
  minVramGb: number;
  minSsdGb: number;
}

const EMPTY_FORM: WorkloadFormState = {
  id: '',
  name: '',
  description: '',
  alphaCpu: 0.5,
  betaPerf: 0.5,
  betaFit: 0.25,
  betaValue: 0.25,
  minRamGb: 16,
  minVramGb: 8,
  minSsdGb: 512,
};

export function AdminWorkloadsSection() {
  const queryClient = useQueryClient();
  const { showToast } = useAppStore();

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<WorkloadFormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<WorkloadItem | null>(null);

  const workloadsQuery = useQuery({
    queryKey: ['workloads'],
    queryFn: ({ signal }) => apiRequest<{ items: WorkloadItem[] }>('/catalog/workloads', { signal }),
    staleTime: 15_000,
  });

  const saveMutation = useMutation({
    mutationFn: (payload: { mode: 'create' | 'edit'; data: WorkloadFormState }) => {
      if (payload.mode === 'create') {
        return apiRequest<WorkloadItem>('/catalog/workloads', {
          method: 'POST',
          body: JSON.stringify(payload.data),
        });
      }
      const { id, ...rest } = payload.data;
      return apiRequest<WorkloadItem>(`/catalog/workloads/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify(rest),
      });
    },
    onSuccess: (_res, vars) => {
      void queryClient.invalidateQueries({ queryKey: ['workloads'] });
      setDialogOpen(false);
      showToast(
        vars.mode === 'create'
          ? `Đã thêm nhu cầu "${vars.data.name}"`
          : `Đã cập nhật nhu cầu "${vars.data.name}"`,
      );
    },
    onError: (err) => {
      setFormError(err instanceof ApiClientError ? err.message : 'Không thể lưu nhu cầu sử dụng');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) =>
      apiRequest<{ deleted: true; id: string }>(`/catalog/workloads/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['workloads'] });
      showToast(`Đã xóa nhu cầu "${deleteTarget?.name ?? ''}"`);
      setDeleteTarget(null);
    },
    onError: (err) => {
      showToast(err instanceof ApiClientError ? err.message : 'Không thể xóa nhu cầu sử dụng');
    },
  });

  const workloads = workloadsQuery.data?.items ?? [];
  const weightSum = form.betaPerf + form.betaFit + form.betaValue;

  function openCreate() {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    setDialogOpen(true);
  }

  function openEdit(wl: WorkloadItem) {
    setEditingId(wl.id);
    setForm({
      id: wl.id,
      name: wl.name,
      description: wl.description,
      alphaCpu: wl.alphaCpu ?? 0.5,
      betaPerf: wl.betaPerf ?? 0.5,
      betaFit: wl.betaFit ?? 0.25,
      betaValue: wl.betaValue ?? 0.25,
      minRamGb: wl.minRamGb,
      minVramGb: wl.minVramGb,
      minSsdGb: wl.minSsdGb,
    });
    setFormError(null);
    setDialogOpen(true);
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    const normalizedId = editingId ?? form.id.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '_');
    if (!/^[a-z0-9][a-z0-9_-]{1,47}$/.test(normalizedId)) {
      setFormError('Mã nhu cầu chỉ gồm chữ thường, số, _ hoặc - (2–48 ký tự).');
      return;
    }
    if (form.name.trim().length < 2) {
      setFormError('Tên nhu cầu cần tối thiểu 2 ký tự.');
      return;
    }
    if (weightSum < 0.95 || weightSum > 1.05) {
      setFormError(`Tổng trọng số phải xấp xỉ 1.00 (hiện tại ${weightSum.toFixed(2)}).`);
      return;
    }
    saveMutation.mutate({
      mode: editingId ? 'edit' : 'create',
      data: {
        ...form,
        id: normalizedId,
        name: form.name.trim(),
        description: form.description.trim() || 'Cấu hình tối ưu theo trọng số quản trị viên.',
      },
    });
  }

  return (
    <div className="rounded-[14px] border border-border bg-card p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="m-0 text-[16px] font-semibold text-foreground">
            Quản lý Nhu cầu sử dụng (Workloads)
          </h2>
          <p className="mt-0.5 mb-0 text-[12px] text-muted-foreground">
            Tư vấn AI và Bàn Tự lắp đọc danh sách này trực tiếp từ API (không hardcode nhãn).
          </p>
        </div>
        <Button type="button" className="rounded-full" onClick={openCreate}>
          <Plus size={14} />
          <span>Thêm nhu cầu mới</span>
        </Button>
      </div>

      {workloadsQuery.isLoading ? (
        <div className="py-10 text-center text-[13px] text-muted-foreground">
          Đang tải danh sách nhu cầu...
        </div>
      ) : workloads.length === 0 ? (
        <div className="py-10 text-center text-[13px] text-muted-foreground">
          Chưa có nhu cầu sử dụng nào. Hãy bấm <strong>Thêm nhu cầu mới</strong>.
        </div>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Tên &amp; mô tả</TableHead>
              <TableHead>Mã (slug)</TableHead>
              <TableHead>Tỷ trọng CPU / GPU</TableHead>
              <TableHead>Tối thiểu (RAM / VRAM / SSD)</TableHead>
              <TableHead>Trọng số (Perf / Fit / Val)</TableHead>
              <TableHead className="text-right">Thao tác</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {workloads.map((wl) => {
              const cpuPct = Math.round((wl.alphaCpu ?? 0.5) * 100);
              const gpuPct = 100 - cpuPct;
              const ssdLabel = wl.minSsdGb >= 1000 ? `${wl.minSsdGb / 1000}TB` : `${wl.minSsdGb}GB`;
              return (
                <TableRow key={wl.id}>
                  <TableCell>
                    <div className="font-medium text-foreground">{wl.name}</div>
                    <div className="mt-0.5 max-w-[260px] truncate text-[11.5px] text-muted-foreground">
                      {wl.description}
                    </div>
                  </TableCell>
                  <TableCell className="code-mono text-[12px] text-muted-foreground">
                    {wl.id}
                  </TableCell>
                  <TableCell className="mono text-[12px]">
                    CPU {cpuPct}% / GPU {gpuPct}%
                  </TableCell>
                  <TableCell className="mono text-[12px] text-[var(--fg-2)]">
                    {wl.minRamGb}G / {wl.minVramGb}G / {ssdLabel}
                  </TableCell>
                  <TableCell className="mono text-[12px] text-muted-foreground">
                    {(wl.betaPerf ?? 0).toFixed(2)} / {(wl.betaFit ?? 0).toFixed(2)} /{' '}
                    {(wl.betaValue ?? 0).toFixed(2)}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEdit(wl)}
                        aria-label={`Sửa ${wl.name}`}
                        className="inline-flex h-7 items-center gap-1 rounded-full border border-border bg-transparent px-2.5 text-[11.5px] font-medium text-foreground hover:bg-secondary"
                      >
                        <Pencil size={11} />
                        <span>Sửa</span>
                      </button>
                      <button
                        type="button"
                        disabled={workloads.length <= 1}
                        onClick={() => setDeleteTarget(wl)}
                        aria-label={`Xóa ${wl.name}`}
                        title={
                          workloads.length <= 1 ? 'Phải giữ tối thiểu 1 nhu cầu' : 'Xóa nhu cầu'
                        }
                        className="inline-flex h-7 items-center gap-1 rounded-full border border-border bg-transparent px-2.5 text-[11.5px] font-medium text-[var(--err)] hover:bg-[var(--err-soft)] disabled:opacity-40"
                      >
                        <Trash2 size={11} />
                        <span>Xóa</span>
                      </button>
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}

      {/* Create / Edit Workload Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto border-border bg-card text-card-foreground sm:max-w-[560px]">
          <DialogHeader>
            <DialogTitle className="text-[18px] font-semibold">
              {editingId ? 'Sửa nhu cầu sử dụng (Workload)' : 'Thêm nhu cầu sử dụng mới'}
            </DialogTitle>
            <DialogDescription className="text-[12.5px] text-muted-foreground">
              Cấu hình trọng số tối ưu hóa và ngưỡng phần cứng tối thiểu cho bộ chấm điểm.
            </DialogDescription>
          </DialogHeader>

          <form id="admin-workload-form" onSubmit={handleSubmit} className="space-y-3.5 py-1 text-[13px]">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="field-label" htmlFor="wl-name">
                  Tên hiển thị *
                </label>
                <Input
                  id="wl-name"
                  required
                  value={form.name}
                  onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                  placeholder="VD: Livestream & Quay dựng"
                  className="bg-background"
                />
              </div>
              <div>
                <label className="field-label" htmlFor="wl-id">
                  Mã định danh (slug) *
                </label>
                <Input
                  id="wl-id"
                  required
                  disabled={Boolean(editingId)}
                  value={form.id}
                  onChange={(e) => setForm((p) => ({ ...p, id: e.target.value }))}
                  placeholder="stream_content"
                  className="code-mono bg-background"
                />
              </div>
            </div>

            <div>
              <label className="field-label" htmlFor="wl-desc">
                Mô tả ngắn
              </label>
              <Textarea
                id="wl-desc"
                rows={2}
                value={form.description}
                onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                placeholder="Mô tả mục đích để hiển thị gợi ý cho người dùng..."
                className="bg-background"
              />
            </div>

            <div className="rounded-xl bg-secondary p-3.5">
              <div className="mb-1.5 flex items-center justify-between text-[12px]">
                <span className="font-medium text-foreground">Tỷ trọng CPU / GPU (alphaCpu)</span>
                <span className="mono font-semibold text-foreground">
                  CPU {Math.round(form.alphaCpu * 100)}% / GPU {100 - Math.round(form.alphaCpu * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.1}
                max={0.9}
                step={0.05}
                value={form.alphaCpu}
                onChange={(e) => setForm((p) => ({ ...p, alphaCpu: Number(e.target.value) }))}
                className="w-full accent-primary"
              />
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between text-[12px]">
                <span className="text-muted-foreground">Trọng số xếp hạng (tổng ≈ 1.00)</span>
                <span
                  className={`mono font-semibold ${
                    weightSum >= 0.95 && weightSum <= 1.05 ? 'text-[var(--ok)]' : 'text-[var(--err)]'
                  }`}
                >
                  Tổng: {weightSum.toFixed(2)}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="field-label" htmlFor="wl-bperf">
                    betaPerf
                  </label>
                  <Input
                    id="wl-bperf"
                    type="number"
                    step={0.05}
                    min={0}
                    max={1}
                    value={form.betaPerf}
                    onChange={(e) => setForm((p) => ({ ...p, betaPerf: Number(e.target.value) }))}
                    className="mono bg-background"
                  />
                </div>
                <div>
                  <label className="field-label" htmlFor="wl-bfit">
                    betaFit
                  </label>
                  <Input
                    id="wl-bfit"
                    type="number"
                    step={0.05}
                    min={0}
                    max={1}
                    value={form.betaFit}
                    onChange={(e) => setForm((p) => ({ ...p, betaFit: Number(e.target.value) }))}
                    className="mono bg-background"
                  />
                </div>
                <div>
                  <label className="field-label" htmlFor="wl-bval">
                    betaValue
                  </label>
                  <Input
                    id="wl-bval"
                    type="number"
                    step={0.05}
                    min={0}
                    max={1}
                    value={form.betaValue}
                    onChange={(e) => setForm((p) => ({ ...p, betaValue: Number(e.target.value) }))}
                    className="mono bg-background"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="field-label" htmlFor="wl-ram">
                  RAM tối thiểu (GB)
                </label>
                <Input
                  id="wl-ram"
                  type="number"
                  min={4}
                  value={form.minRamGb}
                  onChange={(e) => setForm((p) => ({ ...p, minRamGb: Number(e.target.value) }))}
                  className="mono bg-background"
                />
              </div>
              <div>
                <label className="field-label" htmlFor="wl-vram">
                  VRAM tối thiểu (GB)
                </label>
                <Input
                  id="wl-vram"
                  type="number"
                  min={0}
                  value={form.minVramGb}
                  onChange={(e) => setForm((p) => ({ ...p, minVramGb: Number(e.target.value) }))}
                  className="mono bg-background"
                />
              </div>
              <div>
                <label className="field-label" htmlFor="wl-ssd">
                  SSD tối thiểu (GB)
                </label>
                <Input
                  id="wl-ssd"
                  type="number"
                  min={128}
                  step={128}
                  value={form.minSsdGb}
                  onChange={(e) => setForm((p) => ({ ...p, minSsdGb: Number(e.target.value) }))}
                  className="mono bg-background"
                />
              </div>
            </div>

            {formError && (
              <div
                role="alert"
                className="rounded-lg bg-[var(--err-soft)] px-3 py-2 text-[12px] text-[var(--err)]"
              >
                {formError}
              </div>
            )}
          </form>

          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
              Hủy
            </Button>
            <Button type="submit" form="admin-workload-form" disabled={saveMutation.isPending}>
              {saveMutation.isPending ? 'Đang lưu...' : editingId ? 'Lưu cập nhật' : 'Tạo nhu cầu'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirm Delete Workload AlertDialog */}
      <Dialog open={Boolean(deleteTarget)} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <DialogContent
          role="alertdialog"
          className="border-border bg-card text-card-foreground sm:max-w-[440px]"
        >
          <DialogHeader>
            <DialogTitle>Xác nhận xóa nhu cầu sử dụng</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Bạn có chắc muốn xóa nhu cầu <strong>{deleteTarget?.name}</strong> (
              <code>{deleteTarget?.id}</code>)? Không thể xóa nếu chỉ còn 1 nhu cầu duy nhất.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="mt-2 gap-2">
            <Button type="button" variant="outline" onClick={() => setDeleteTarget(null)}>
              Hủy
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={deleteMutation.isPending}
              onClick={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
            >
              {deleteMutation.isPending ? 'Đang xóa...' : 'Xác nhận xóa'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
