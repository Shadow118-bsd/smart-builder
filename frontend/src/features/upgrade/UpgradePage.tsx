import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { apiRequest } from '@/lib/api-client';
import { formatVnd } from '@/lib/format';
import type { BuildSnapshot, ComponentItem, CoreComponentCategory, SavedBuildItem } from '@/lib/types';
import { useAppStore } from '@/stores/app-store';

const goals = {
  gaming: ['Chơi game Full HD','gaming_1080p'], gaming_2k_aaa: ['Chơi game 2K','gaming_2k_aaa'],
  office: ['Học tập / Văn phòng','office_igpu'], video_editing_4k: ['Dựng video 4K','video_editing_4k'],
  web_dev_docker: ['Lập trình / Docker','web_dev_docker'], vm: ['Chạy máy ảo','web_dev_docker'],
  multitask: ['Mở nhiều ứng dụng','web_dev_docker'], design: ['Thiết kế đồ họa','video_editing_4k'],
  ai: ['AI trên máy cá nhân','video_editing_4k'], storage: ['Tăng dung lượng SSD','office_igpu'],
} as const;
type AddSlot = 'RAM' | 'SSD' | 'GPU';
const slots = [
  ['CPU', 'Bộ xử lý'], ['MAINBOARD', 'Bo mạch chủ'], ['RAM', 'RAM'], ['GPU', 'Card đồ họa'],
  ['PSU', 'Bộ nguồn'], ['CASE', 'Vỏ máy'], ['COOLER', 'Tản nhiệt'], ['SSD', 'Ổ lưu trữ'],
] as const;
const companionSlots = [['PSU', 'bộ nguồn'], ['MAINBOARD', 'bo mạch chủ']] as const;
const expansion = new Set(['HDD', 'CASE_FAN', 'EXPANSION_CARD']);
const peripherals = new Set(['MONITOR', 'KEYBOARD', 'MOUSE', 'AUDIO']);
type Companion = typeof companionSlots[number][0];
type Extra = { componentId: string; quantity: number };
type Part = { id: string; name: string; category: string; quantity: number };
interface Result {
  status: 'found' | 'incomplete' | 'blocked' | 'keep';
  baselineScore: number | null;
  limited: boolean;
  analysis?: string[];
  suggestions?: Array<{ label: string; budget?: number; unlock?: CoreComponentCategory; allow?: Companion }>;
  reasons: string[];
  plans: Array<{
    id: string;
    kept: Part[];
    changes: Array<{ slot: CoreComponentCategory; addition?: boolean; from: Part | null; to: Part; priceVnd: number }>;
    costVnd: number;
    scoreBefore: number;
    scoreAfter: number;
    gain: number;
    warnings: string[];
    comparison: Array<{ label: string; before: string; after: string }>;
    badges: string[];
    verdict: string;
    rankingReason: string;
  }>;
}
const selectClass = 'block min-h-11 w-full rounded-lg border border-border bg-background px-3 text-sm focus-visible:outline-2 focus-visible:outline-ring';
const panelClass = 'min-w-0 rounded-xl border border-border bg-card p-4 sm:p-5';
const scoreText = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });

export function UpgradePage() {
  const userId = useAppStore(state => state.user?.id);
  const [owner, setOwner] = useState(userId);
  const [revision, setRevision] = useState(0);
  if (owner !== userId) {
    if (owner) setRevision(revision + 1);
    setOwner(userId);
  }
  return <UpgradeForm key={revision} />;
}

function UpgradeForm() {
  const cache = useQueryClient();
  const [busy, setBusy] = useState('');
  const [savedPlans, setSavedPlans] = useState<string[]>([]);
  const [feedback, setFeedback] = useState({ id: '', text: '' });
  const userId = useAppStore((state) => state.user?.id);
  const openAuth = useAppStore((state) => state.setAuthModalOpen);
  const [parts, setParts] = useState<Partial<Record<CoreComponentCategory, string>>>({});
  const [savedNames, setSavedNames] = useState<Record<string, string>>({});
  const [savedId, setSavedId] = useState('');
  const [useIgpu, setUseIgpu] = useState(false);
  const [extras, setExtras] = useState<Extra[]>([]);
  const [peripheralIds, setPeripheralIds] = useState<string[]>([]);
  const [budget, setBudget] = useState('5000000');
  const [workload, setWorkload] = useState<keyof typeof goals>('gaming');
  const [locked, setLocked] = useState<CoreComponentCategory[]>([]);
  const [companions, setCompanions] = useState<Companion[]>([]);
  const [query, setQuery] = useState('');
  const [addSlots, setAddSlots] = useState<AddSlot[]>([]);
  const [quantities, setQuantities] = useState({ RAM: 1, SSD: 1 });
  const [result, setResult] = useState<Result>();
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const active = useRef<AbortController | null>(null);
  const resultHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (result) {
      resultHeading.current?.focus({ preventScroll: true });
      resultHeading.current?.scrollIntoView?.({ block: 'start' });
    }
  }, [result]);
  const catalog = useQuery({
    queryKey: ['upgrade-catalog'],
    queryFn: ({ signal }) => apiRequest<{ items: ComponentItem[] }>('/catalog/components', { signal }),
  });
  const saved = useQuery({
    queryKey: ['saved-builds', userId],
    queryFn: ({ signal }) => apiRequest<{ items: SavedBuildItem[] }>('/builds/saved', { signal }),
    enabled: Boolean(userId),
  });
  useEffect(() => () => active.current?.abort(), []);

  const items = catalog.data?.items ?? [];
  const missingSlots = slots.filter(([slot]) => !parts[slot] && !(useIgpu && slot === 'GPU'));
  const lockedLabels = slots.filter(([slot]) => locked.includes(slot)).map(([, label]) => label);
  const findLabel = (id: string) => items.find((item) => item.id === id)?.name ?? savedNames[id] ?? 'Linh kiện đã lưu';

  function clearResult() {
    active.current?.abort();
    active.current = null;
    setPending(false);
    setResult(undefined);
    setSavedPlans([]);
    setFeedback({ id: '', text: '' });
    setBusy('');
    setError('');
  }

  function loadSaved(id: string) {
    clearResult();
    setSavedId(id);
    const build = saved.data?.items.find((item) => item.id === id)?.build;
    if (!build) return;
    const core = slots.flatMap(([slot]) => {
      const part = build.slots.find((item) => item.category === slot);
      return part ? [[slot, part.componentId] as const] : [];
    });
    setParts(Object.fromEntries(core.filter(([slot]) => !build.useIgpu || slot !== 'GPU')));
    setUseIgpu(Boolean(build.useIgpu));
    setAddSlots([]);
    setQuantities({ RAM: build.slots.find(s => s.category === 'RAM')?.quantity ?? 1,
      SSD: build.slots.find(s => s.category === 'SSD')?.quantity ?? 1 });
    setSavedNames(Object.fromEntries(build.slots.map((item) => [item.componentId, item.name])));
    setExtras(build.slots.filter((item) => expansion.has(item.category))
      .map((item) => ({ componentId: item.componentId, quantity: item.quantity ?? 1 })));
    setPeripheralIds(build.slots.filter((item) => peripherals.has(item.category)).map((item) => item.componentId));
    setLocked((previous) => previous.filter((slot) => core.some(([category]) => category === slot) &&
      !(build.useIgpu && slot === 'GPU')));
  }

  function choose(slot: CoreComponentCategory, value: string) {
    clearResult();
    setParts(previous => ({ ...previous, [slot]: value }));
    if (!value) setLocked(previous => previous.filter(entry => entry !== slot));
    if (slot === 'SSD' || slot === 'RAM') setQuantities(prev => ({ ...prev, [slot]: 1 }));
    if (slot === 'MAINBOARD' || slot === 'RAM' || slot === 'SSD') setAddSlots(prev =>
      prev.filter(s => s !== slot && slot !== 'MAINBOARD'));
    setQuery('');
  }

  const searchBody = JSON.stringify({
    components: Object.fromEntries(Object.entries(parts).filter(([, id]) => Boolean(id))),
    useIgpu, quantities, addSlots, addons: extras, peripheralIds, workload, budgetVnd: Number(budget),
    lockedSlots: locked, allowedCompanions: companions,
  });

  async function apply(plan: Result['plans'][number], action: 'save' | 'open' | 'cart') {
    if (busy || active.current) return;
    if (action === 'save' && !userId) return openAuth(true);
    const store = useAppStore.getState();
    if (action === 'open' && (Object.keys(store.workbenchSlots).length || store.workbenchAddons.length || store.workbenchPeripherals.length)
      && !window.confirm('Thay bản nháp đang có trong Tự lắp bằng phương án này?')) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(plan.id);
    setFeedback({ id: '', text: '' });
    const post = async <T,>(path: string, body: string) => {
      if (controller.signal.aborted || useAppStore.getState().user?.id !== userId) throw new Error('Phiên đã thay đổi.');
      return apiRequest<T>(path, { method: 'POST', signal: controller.signal, body });
    };
    try {
      const fresh = await post<Result>('/upgrades/search', searchBody);
      const match = fresh.plans.find(p => p.id === plan.id);
      if (!match || match.changes.some((c,i) => c.priceVnd !== plan.changes[i]?.priceVnd) ||
          match.scoreAfter !== plan.scoreAfter || match.scoreBefore !== plan.scoreBefore) {
        throw new Error('Phương án đã thay đổi. Hãy tìm lại trước khi tiếp tục.');
      }
      if (action === 'cart') {
        await post('/cart/upgrade', JSON.stringify({ items: match.changes.map(c => ({ componentId: c.to.id, priceVnd: c.priceVnd })) }));
        void cache.invalidateQueries({ queryKey: ['cart'] });
        setFeedback({ id: plan.id, text: 'Các món cần thay đã có trong giỏ. Món lẻ có sẵn giữ nguyên số lượng.' });
        return;
      }
      const next = { ...parts };
      const counts = { ...quantities };
      for (const change of match.changes) {
        if (change.slot === 'RAM' || change.slot === 'SSD') counts[change.slot] = change.addition ? 2 : 1;
      }
      for (const change of match.changes) next[change.slot] = change.to.id;
      const snapshot = await post<BuildSnapshot>('/builds/custom', JSON.stringify({
        componentIds: { cpuId: next.CPU, mainId: next.MAINBOARD, ramId: next.RAM, gpuId: next.GPU || null,
          psuId: next.PSU, caseId: next.CASE, coolerId: next.COOLER, ssdId: next.SSD },
        useIgpu: useIgpu && !next.GPU, quantities: counts, addons: extras, peripheralIds, workloadId: goals[workload][1],
      }));
      if (controller.signal.aborted) return;
      if (action === 'open') {
        const catalogNow = await catalog.refetch();
        const all = catalogNow.data?.items ?? [];
        if (controller.signal.aborted) return;
        if (snapshot.slots.some(slot => !all.some(item => item.id === slot.componentId))) throw new Error('Danh mục đã thay đổi, hãy tải lại.');
        store.cloneBuildToWorkbench(snapshot, all);
        return;
      }
      await post('/builds/' + snapshot.id + '/save', JSON.stringify({
        customName: ('Nâng cấp · ' + match.changes.map(c => c.to.name).join(' + ')).slice(0,120),
        notes: 'Chi phí nâng cấp dự kiến ' + formatVnd(plan.costVnd),
      }));
      void cache.invalidateQueries({ queryKey: ['saved-builds'] });
      setSavedPlans(previous => [...previous, plan.id]);
      setFeedback({ id: plan.id, text: 'Đã lưu bản mới trong mục Đã lưu. Máy gốc vẫn được giữ nguyên.' });
    } catch (err) {
      if (!controller.signal.aborted) setFeedback({ id: plan.id, text: err instanceof Error ? err.message : 'Hãy kiểm tra lại và thử lại.' });
    } finally {
      if (active.current === controller) { active.current = null; setBusy(''); }
    }
  }

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    clearResult();
    const controller = new AbortController();
    active.current = controller;
    setPending(true);
    try {
      const next = await apiRequest<Result>('/upgrades/search', {
        method: 'POST', signal: controller.signal,
        body: searchBody,
      });
      if (!controller.signal.aborted) setResult(next);
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : 'Không thể tìm phương án. Vui lòng thử lại.');
    } finally {
      if (active.current === controller) {
        active.current = null;
        setPending(false);
      }
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <header>
        <h1 className="text-2xl font-bold sm:text-3xl">Nâng cấp PC đang dùng</h1>
        <p className="mt-1 text-muted-foreground">Chọn máy hiện tại và những món muốn giữ để tìm phương án theo ngân sách.</p>
        <div className="mt-5 flex flex-wrap gap-2 text-sm">
          {['Máy hiện tại','Nhu cầu','So sánh'].map((step,i) => <button type="button" key={step}
            className="flex items-center gap-2 rounded-full border border-border px-3 py-2 hover:bg-secondary disabled:opacity-50"
            disabled={i===2 && !result} onClick={() => document.getElementById(['upgrade-machine','upgrade-conditions','upgrade-result'][i]!)?.scrollIntoView()}>
            <span className="font-bold text-primary">0{i+1}</span>{step}</button>)}
        </div>
      </header>
      <fieldset disabled={Boolean(busy)} className="min-w-0">
      <form onSubmit={search} className="grid gap-4 lg:grid-cols-[1.25fr_1fr]">
        <section className={panelClass} aria-labelledby="upgrade-machine">
          <h2 id="upgrade-machine" className="scroll-mt-40 text-lg font-semibold">Máy đang dùng</h2>
          <details className="mt-3 rounded-lg bg-secondary p-3 text-sm">
            <summary className="cursor-pointer font-medium">Chưa biết cấu hình? Xem hướng dẫn Windows</summary>
            <ol className="mt-2 list-decimal space-y-2 pl-4">
              <li>Nhấn Ctrl + Shift + Esc, chọn Hiệu suất để xem CPU, RAM, ổ đĩa và GPU.</li>
              <li>Nhấn Windows + R, nhập msinfo32 rồi nhấn Enter. Tìm BaseBoard Product để xem bo mạch chủ.</li>
              <li>Đối chiếu hóa đơn hoặc nhãn sản phẩm để xác định nguồn, vỏ máy, tản nhiệt và mã RAM. Không đoán công suất nguồn.</li>
              <li>Để trống món chưa rõ và bấm tìm để xem đánh giá sơ bộ. Chỉ mua sau khi xác nhận đúng model.</li>
            </ol>
          </details>
          <Input type="search" className="mt-3" aria-label="Tìm linh kiện theo tên" placeholder="Tìm theo tên, ví dụ RTX 3060" value={query} onChange={e => setQuery(e.target.value)} />
          {query.trim() && <div className="mt-1 max-h-48 overflow-y-auto rounded-lg border border-border">
            {items.filter(item => slots.some(([slot]) => slot === item.category && !(slot === 'GPU' && useIgpu)) &&
              item.name.toLowerCase().includes(query.trim().toLowerCase())).map(item =>
              <button key={item.id} type="button" className="block w-full px-3 py-2 text-left text-sm hover:bg-secondary"
                onClick={() => choose(item.category as CoreComponentCategory,item.id)}>{item.name}</button>)}
            <p className="p-2 text-xs text-muted-foreground">Nếu không có đúng mẫu, hãy để trống.</p>
          </div>}
          {userId ? (
            <div className="mt-3">
              <label className="text-sm font-medium" htmlFor="upgrade-saved">Nạp cấu hình đã lưu</label>
              <select id="upgrade-saved" className={selectClass} value={savedId} onChange={(event) => loadSaved(event.target.value)} disabled={saved.isPending}>
                <option value="">{saved.isPending ? 'Đang đọc cấu hình…' : 'Chọn cấu hình'}</option>
                {saved.data?.items.filter((item) => item.build).map((item) => <option key={item.id} value={item.id}>{item.customName}</option>)}
              </select>
              {saved.isError && <Button type="button" variant="outline" onClick={() => void saved.refetch()}>Thử tải lại cấu hình đã lưu</Button>}
              {saved.data?.items.length === 0 && <p className="text-sm text-muted-foreground">Bạn chưa có cấu hình đã lưu.</p>}
            </div>
          ) : <Button type="button" variant="outline" className="mt-3" onClick={() => openAuth(true)}>Đăng nhập để nạp cấu hình đã lưu</Button>}
          {catalog.isPending && <p role="status" className="mt-3">Đang tải danh mục…</p>}
          {catalog.isError && <Button type="button" variant="outline" className="mt-3" onClick={() => void catalog.refetch()}>Thử tải lại danh mục</Button>}
          {catalog.data?.items.length === 0 && <p className="mt-3 text-muted-foreground">Danh mục hiện chưa có linh kiện.</p>}
          <label className="mt-3 flex min-h-11 items-center gap-2 text-sm">
            <input type="checkbox" checked={useIgpu} onChange={(event) => {
              clearResult();
              setUseIgpu(event.target.checked);
              setAddSlots(prev => prev.filter(s => s !== "GPU"));
              if (event.target.checked) {
                setParts((previous) => ({ ...previous, GPU: '' }));
                setLocked((previous) => previous.filter((slot) => slot !== 'GPU'));
              }
            }} /> Máy dùng đồ họa tích hợp
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            {slots.filter(([slot]) => !useIgpu || slot !== 'GPU').map(([slot, label]) => {
              const choices = items.filter((item) => item.category === slot);
              const chosen = parts[slot] ?? '';
              return <div key={slot}>
                <label htmlFor={`upgrade-${slot}`} className="text-sm font-medium">{label}</label>
                <select id={`upgrade-${slot}`} className={selectClass} value={chosen} onChange={(event) => {
                  choose(slot, event.target.value);
                }}>
                  <option value="">Chọn linh kiện / Tôi chưa biết</option>
                  {chosen && !choices.some((item) => item.id === chosen) && <option value={chosen}>{findLabel(chosen)}</option>}
                  {choices.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                </select>
                {(slot === 'RAM' || slot === 'SSD') && chosen && <label className="mt-2 block text-xs">Số {slot === 'RAM' ? 'bộ RAM' : 'ổ SSD'} cùng mã đang dùng
                  <select className="ml-2 rounded bg-background p-1" value={quantities[slot]} onChange={e => {
                    clearResult(); setQuantities({ ...quantities, [slot]: Number(e.target.value) });
                    setAddSlots(prev => prev.filter(s => s !== slot));
                  }}><option>1</option><option>2</option></select></label>}
                <label className="flex min-h-11 items-center gap-2 text-sm text-muted-foreground">
                  <input type="checkbox" aria-label={`Bắt buộc giữ ${label.toLowerCase()}`} disabled={!chosen} checked={locked.includes(slot)}
                    onChange={(event) => {
                      clearResult();
                      const checked = event.target.checked;
                      if (checked) setAddSlots(prev => prev.filter(s => s !== slot));
                      if (checked && (slot === 'PSU' || slot === 'MAINBOARD')) {
                        setCompanions((previous) => previous.filter((entry) => entry !== slot));
                      }
                      setLocked((previous) => checked ? [...previous, slot] : previous.filter((entry) => entry !== slot));
                    }} /> Bắt buộc giữ
                </label>
              </div>;
            })}
          </div>
          <details className="mt-2 border-t border-border pt-3">
            <summary className="cursor-pointer text-sm font-medium">Linh kiện mở rộng và ngoại vi ({extras.length + peripheralIds.length})</summary>
            {extras.map((item) => <div key={item.componentId} className="mt-2 flex flex-wrap items-center gap-2">
              <span className="min-w-0 flex-1 text-sm">{findLabel(item.componentId)}</span>
              <Input className="w-20" type="number" min={1} max={12} required aria-label={`Số lượng ${findLabel(item.componentId)}`}
                value={item.quantity} onChange={(event) => {
                  clearResult();
                  const quantity = Number(event.target.value);
                  setExtras((previous) => previous.map((entry) => entry.componentId === item.componentId ? { ...entry, quantity } : entry));
                }} />
              <Button type="button" size="sm" variant="outline" aria-label={`Bỏ ${findLabel(item.componentId)}`} onClick={() => {
                clearResult(); setExtras((previous) => previous.filter((entry) => entry.componentId !== item.componentId));
              }}>Bỏ</Button>
            </div>)}
            {peripheralIds.map((id) => <div key={id} className="mt-2 flex items-center justify-between gap-2 text-sm">
              <span>{findLabel(id)}</span><Button type="button" size="sm" variant="outline" aria-label={`Bỏ ${findLabel(id)}`}
                onClick={() => { clearResult(); setPeripheralIds((previous) => previous.filter((entry) => entry !== id)); }}>Bỏ</Button>
            </div>)}
            <label htmlFor="upgrade-extra" className="mt-3 block text-sm">Thêm linh kiện đang có</label>
            <select id="upgrade-extra" className={selectClass} value="" onChange={(event) => {
              const item = items.find(({ id }) => id === event.target.value);
              if (!item) return;
              clearResult();
              if (expansion.has(item.category)) setExtras((previous) => [...previous, { componentId: item.id, quantity: 1 }]);
              else setPeripheralIds((previous) => [...previous, item.id]);
            }}>
              <option value="">Chọn linh kiện mở rộng hoặc ngoại vi</option>
              {items.filter((item) => ((expansion.has(item.category) && extras.length < 24) ||
                (peripherals.has(item.category) && peripheralIds.length < 16)) &&
                !extras.some(({ componentId }) => componentId === item.id) && !peripheralIds.includes(item.id))
                .map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </details>
        </section>
        <section className={`${panelClass} self-start`} aria-labelledby="upgrade-conditions">
          <h2 id="upgrade-conditions" className="scroll-mt-40 text-lg font-semibold">Điều kiện nâng cấp</h2>
          <label htmlFor="upgrade-workload" className="mt-4 block text-sm font-medium">Nhu cầu</label>
          <select id="upgrade-workload" className={selectClass} value={workload} onChange={(event) => {
            clearResult(); setWorkload(event.target.value as keyof typeof goals);
          }}>
            {Object.entries(goals).map(([id,[name]]) => <option value={id} key={id}>{name}</option>)}
          </select>
          <label htmlFor="upgrade-budget" className="mt-3 block text-sm font-medium">Ngân sách (đồng)</label>
          <Input id="upgrade-budget" type="number" min={1} max={1000000000} required className="min-h-11" value={budget}
            onChange={(event) => { clearResult(); setBudget(event.target.value); }} />
          <fieldset className="mt-5 rounded-lg border border-border px-3 pb-2">
            <legend className="px-1 text-sm font-semibold">Cho phép lắp thêm</legend>
            {(['RAM','SSD','GPU'] as const).filter(s => s !== 'GPU' || useIgpu).map(s =>
              <label key={s} className="flex min-h-11 items-center gap-2 text-sm">
                <input type="checkbox" disabled={locked.includes(s) || (s !== 'GPU' && (!parts[s] || quantities[s] >= 2))}
                  checked={addSlots.includes(s)} onChange={e => {
                    clearResult(); setAddSlots(e.target.checked ? [...addSlots,s] : addSlots.filter(slot => slot !== s));
                  }} />
                {s === 'GPU' ? 'Lắp card rời cho máy dùng đồ họa tích hợp' : s === 'SSD' ?
                  'Thêm SSD cùng mã · Tôi đã kiểm tra còn khe tương thích' : 'Thêm một bộ RAM cùng mã nếu đủ khe'}
              </label>)}
            <p className="text-xs text-muted-foreground">Bỏ khóa món muốn lắp thêm. Mỗi loại hỗ trợ tối đa hai bộ cùng mã.</p>
          </fieldset>
          <fieldset className="mt-3"><legend className="text-sm font-medium">Linh kiện được phép thay kèm</legend>
            <p className="mt-1 text-xs text-muted-foreground">Muốn đổi cả CPU, bo mạch và RAM? Bỏ khóa cả ba và cho phép thay kèm bo mạch. Hệ thống chỉ đổi cả bộ khi khác chân cắm CPU và chuẩn RAM.</p>
            {companionSlots.map(([slot, label]) => <label key={slot} className="flex min-h-11 items-center gap-2 text-sm">
              <input type="checkbox" checked={companions.includes(slot)} disabled={locked.includes(slot)} onChange={(event) => {
                clearResult();
                setCompanions((previous) => event.target.checked ? [...previous, slot] : previous.filter((entry) => entry !== slot));
              }} /> Cho phép thay kèm {label}
            </label>)}
          </fieldset>
          <div className="mt-2 rounded-lg bg-secondary p-3 text-sm">
            <p className="font-medium">{goals[workload][0]} · {formatVnd(Number(budget))}</p>
            <p className="text-muted-foreground">Món bắt buộc giữ: {lockedLabels.join(', ') || 'Chưa chọn'}</p>
            {missingSlots.length > 0 && <p className="mt-2 text-muted-foreground">Còn thiếu: {missingSlots.map(([, label]) => label).join(', ')}.</p>}
          </div>
          <Button type="submit" className="upgrade-submit mt-4 min-h-11 w-full" disabled={pending || catalog.isPending}>
            {pending ? 'Đang tìm phương án…' : 'Tìm phương án nâng cấp'}
          </Button>
        </section>
      </form></fieldset>
      <div aria-live="polite" aria-busy={pending}>
        {pending && <p role="status">Đang so sánh các phương án theo điều kiện bạn đã chọn.</p>}
        {error && <p role="alert" className={panelClass}>{error} Bạn có thể sửa thông tin hoặc thử lại.</p>}
        {result && <section className={panelClass} aria-labelledby="upgrade-result">
          <h2 id="upgrade-result" ref={resultHeading} tabIndex={-1} className="scroll-mt-40 text-xl font-semibold">So sánh trước và sau</h2>
          {result.analysis && <div className="mt-4 rounded-lg bg-secondary p-4">
            <h3 className="font-semibold">Máy hiện tại {result.baselineScore !== null && '· ' + scoreText.format(result.baselineScore) + ' / 100'}</h3>
            {result.baselineScore !== null && <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-background">
              <div className="h-full bg-primary" style={{ width: result.baselineScore + '%' }} />
            </div>}
            <p className="my-3 font-medium">{result.analysis[0]}</p>
            <ul className="grid gap-2 text-sm text-muted-foreground sm:grid-cols-2">
              {result.analysis.slice(1).map(line => <li key={line}>{line}</li>)}
            </ul>
          </div>}
          {result.limited && <p className="mt-2 text-sm text-muted-foreground">Kết quả tốt nhất trong phần danh mục đã xét.</p>}
          {result.plans.length === 0 && <div className="mt-3">
            <h3 className="font-semibold">{result.status === 'incomplete' ? 'Chưa đủ dữ liệu kiểm tra' :
              result.status === 'keep' ? 'Nên giữ máy hiện tại' : 'Chưa tìm thấy phương án phù hợp'}</h3>
            {result.reasons.length > 0 && <ul className="mt-2 list-disc space-y-1 pl-5">{result.reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul>}
            <div className="mt-3 flex flex-wrap gap-2">{result.suggestions?.map(s => (
              <Button key={s.label} type="button" className="h-auto whitespace-normal" onClick={() => {
                clearResult();
                if (s.budget) setBudget(String(s.budget));
                if (s.unlock) setLocked(prev => prev.filter(slot => slot !== s.unlock));
                const allow = s.allow;
                if (allow) setCompanions(prev => [...prev, allow]);
                document.querySelector<HTMLButtonElement>('button[type="submit"].upgrade-submit')?.focus();
              }}>{s.label}</Button>
            ))}</div>
            <p className="mt-2 text-sm text-muted-foreground">Bạn có thể chỉnh các điều kiện ở trên và tìm lại.</p>
          </div>}
          {result.plans.length > 0 && <p className="mt-2 text-sm text-muted-foreground">Điểm hiệu năng và độ phù hợp là ước tính trên thang 100.</p>}
          {result.plans.length > 0 && <details className="mt-2 text-sm text-muted-foreground">
            <summary className="cursor-pointer">Cách đọc nhãn và cảnh báo</summary>
            <p className="mt-2">Hiệu năng cao nhất theo mức tăng điểm. Tiết kiệm nhất theo giá và đáng tiền nhất theo điểm tăng mỗi triệu đồng, ưu tiên các phương án tăng từ 1 điểm nếu có.</p>
            <p>Ngưỡng thử nghiệm tính trên điểm ước tính. Dưới 1 điểm hoặc dưới 0,25 điểm/triệu thì nên giữ máy. Dưới 3 điểm hoặc dưới 1 điểm/triệu thì cân nhắc. Các nhãn chỉ so sánh trong nhóm tìm thấy.</p>
          </details>}
          <div className="mt-4 grid items-start gap-4 lg:grid-cols-[repeat(auto-fit,minmax(320px,1fr))]">
            {result.plans.map((plan, index) => <article key={plan.id} className="min-w-0 rounded-xl border border-border bg-background p-3 sm:p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="font-semibold">Phương án {index + 1}</h3>
                <p className="font-semibold tabular-nums">{formatVnd(plan.costVnd)}</p>
              </div>
              <div className="mt-2 flex flex-wrap gap-2">{plan.badges.map(label =>
                <span key={label} className="rounded-md bg-primary/10 px-2 py-1 text-xs font-semibold text-foreground">{label}</span>)}</div>
              <p className="mt-3 text-sm font-semibold">{plan.verdict}</p>
              {plan.verdict === 'Chưa đáng nâng cấp' && <p className="text-sm">Mức tăng thấp so với chi phí. Bạn có thể giữ máy và dành ngân sách cho lần sau.</p>}
              <p className="mt-2 text-sm tabular-nums">Điểm {scoreText.format(plan.scoreBefore)} → {scoreText.format(plan.scoreAfter)} (+{scoreText.format(plan.gain)})</p>
              <ul className="mt-2 space-y-1 text-sm">{plan.changes.map((change) =>
                <li key={change.slot}><strong>{slots.find(([slot]) => slot === change.slot)?.[1]}</strong> {change.addition ? '· Lắp thêm' : (change.from?.name ?? '') + (change.from?.quantity === 2 ? ' ×2 →' : ' →')} {change.to.name} · {formatVnd(change.priceVnd)}</li>)}</ul>
              <table className="mt-4 w-full table-fixed text-left text-xs">
                <thead><tr><th className="w-2/5 py-2">Thông số</th><th>Trước</th><th>Sau</th></tr></thead>
                <tbody>{plan.comparison.map(row => <tr key={row.label} className="border-t border-border">
                  <td className="py-2">{row.label}</td><td className="text-muted-foreground">{row.before}</td>
                  <td className={row.after !== row.before ? 'font-bold text-primary' : ''}>{row.after}</td>
                </tr>)}</tbody>
              </table>
              <details className="mt-2 text-sm"><summary className="cursor-pointer">Món giữ lại ({plan.kept.length})</summary>
                <ul className="mt-1 list-disc pl-5">{plan.kept.map((part) => <li key={part.id}>{part.name}{part.quantity > 1 ? ` ×${part.quantity}` : ''}</li>)}</ul>
              </details>
              <p className="mt-2 text-sm text-muted-foreground">{plan.rankingReason}</p>
              {plan.warnings.length > 0 && <ul className="mt-2 list-disc pl-5 text-sm">{plan.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul>}
              <div className="mt-4 flex flex-wrap gap-2">
                <Button disabled={!!busy || savedPlans.includes(plan.id)} variant="outline" onClick={() => void apply(plan,'save')}>
                  {savedPlans.includes(plan.id) ? 'Đã lưu' : userId ? 'Lưu bản mới' : 'Đăng nhập để lưu'}</Button>
                <Button disabled={!!busy} variant="outline" onClick={() => void apply(plan,'open')}>Mở trong Tự lắp</Button>
                <Button disabled={!!busy} onClick={() => void apply(plan,'cart')}>Thêm {plan.changes.length} món cần thay vào giỏ</Button>
              </div>
              {busy === plan.id && <p role="status" className="mt-2 text-sm">Đang kiểm tra lại phương án…</p>}
              {feedback.id === plan.id && <p role="status" className="mt-2 text-sm">{feedback.text}</p>}
            </article>)}
          </div>
        </section>}
      </div>
    </div>
  );
}
