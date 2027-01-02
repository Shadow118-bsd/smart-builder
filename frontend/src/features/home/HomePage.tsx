import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, CheckCircle2, Layers, Sparkles, Wrench } from 'lucide-react';
import { apiRequest, ApiClientError } from '../../lib/api-client';
import { formatVnd, getSlotGroup, partSpecLine, resolvePartImageUrl } from '../../lib/format';
import type { ComponentItem, ObjectivePolicy, SlotGroup, WorkloadItem } from '../../lib/types';
import { useAppStore } from '../../stores/app-store';
import { ProductDetailDialog } from '../../components/ProductDetailDialog';

const FALLBACK_PROMPTS = [
  'Gaming 2K khoảng 25 triệu',
  'Thiết kế đồ họa kèm màn chuẩn màu 28tr',
  'Văn phòng siêu êm không card rời 12tr',
];

interface ShowcasePreset {
  id: string;
  tabLabel: string;
  badge: string;
  title: string;
  summary: string;
  highlights: string[];
  promptText: string;
  budget: number;
  workloadId: string;
  objectivePolicy: ObjectivePolicy;
  useIgpu: boolean;
  includeMonitor: boolean;
}

const SHOWCASE_PRESETS: ShowcasePreset[] = [
  {
    id: 'gaming',
    tabLabel: 'Gaming 2K',
    badge: 'Hiệu năng / Giá tốt',
    title: 'Cấu hình Gaming 2K cân bằng',
    summary:
      'Ưu tiên card đồ họa VRAM rộng, nguồn dư biên an toàn và luồng gió mát để giữ khung hình ổn định.',
    highlights: ['Kiểm chứng tương thích 3 tầng', 'Cân bằng CPU ↔ GPU', 'Tối ưu theo kho thực tế'],
    promptText: 'Tư vấn bộ Gaming 2K cân bằng trong tầm 25 triệu',
    budget: 25_000_000,
    workloadId: 'gaming_2k_aaa',
    objectivePolicy: 'BEST_BALANCED',
    useIgpu: false,
    includeMonitor: false,
  },
  {
    id: 'creator',
    tabLabel: 'Đồ họa & Dựng phim',
    badge: 'Chuẩn màu · Đa nhân',
    title: 'Cấu hình Đồ họa & Dựng phim 4K',
    summary:
      'Phân bổ hợp lý giữa CPU đa nhân, RAM dung lượng lớn và màn hình chuẩn màu cho công việc sáng tạo.',
    highlights: ['Tự tách ngân sách PC & Màn', 'Ưu tiên CUDA / VRAM lớn', 'Báo rõ điểm mạnh & giới hạn'],
    promptText: 'Tư vấn bộ đồ họa dựng phim 4K kèm màn chuẩn màu khoảng 32 triệu',
    budget: 32_000_000,
    workloadId: 'video_editing_4k',
    objectivePolicy: 'BEST_BALANCED',
    useIgpu: false,
    includeMonitor: true,
  },
  {
    id: 'office',
    tabLabel: 'Văn phòng êm ái',
    badge: 'Tiết kiệm · Ít ồn',
    title: 'Cấu hình Văn phòng đồ họa tích hợp',
    summary:
      'Tận dụng CPU có đồ họa tích hợp sẵn, vận hành êm ái, mát mẻ và dễ gắn thêm card rời khi cần nâng cấp.',
    highlights: ['Chặn lãng phí ngân sách dư', 'Vận hành yên tĩnh', 'Sẵn sàng nâng cấp card rời'],
    promptText: 'Tư vấn bộ văn phòng học tập dùng đồ họa tích hợp êm ái khoảng 12 triệu',
    budget: 12_000_000,
    workloadId: 'office_igpu',
    objectivePolicy: 'MIN_NOISE',
    useIgpu: true,
    includeMonitor: false,
  },
];

const PREVIEW_TIERS: Array<{ id: SlotGroup; label: string }> = [
  { id: 'CORE', label: 'Lõi PC' },
  { id: 'EXPANSION', label: 'Mở rộng nội bộ' },
  { id: 'PERIPHERAL', label: 'Màn hình & Ngoại vi' },
];

function parsePromptToPreset(rawText: string, dynamicWorkloads: WorkloadItem[]) {
  const lower = rawText.toLowerCase();
  const numMatch = rawText.match(/(\d{1,3})\s*(?:tr|triệu|trieu|m\b)/i);
  const budget = numMatch ? Math.max(8, Math.min(120, Number(numMatch[1]))) * 1_000_000 : 25_000_000;

  let workloadId = 'gaming_2k_aaa';
  let useIgpu = false;
  if (
    lower.includes('igpu') ||
    lower.includes('văn phòng') ||
    lower.includes('van phong') ||
    lower.includes('học tập') ||
    lower.includes('không card')
  ) {
    workloadId = 'office_igpu';
    useIgpu = true;
  } else if (lower.includes('3d') || lower.includes('blender') || lower.includes('ai local')) {
    workloadId = '3d_render_ai';
  } else if (
    lower.includes('đồ họa 2d') ||
    lower.includes('photoshop') ||
    lower.includes('figma') ||
    lower.includes('đồ họa')
  ) {
    workloadId = dynamicWorkloads.some((w) => w.id === 'graphic_design_2d')
      ? 'graphic_design_2d'
      : 'video_editing_4k';
  } else if (
    lower.includes('render') ||
    lower.includes('premiere') ||
    lower.includes('4k') ||
    lower.includes('dựng phim')
  ) {
    workloadId = 'video_editing_4k';
  } else if (
    lower.includes('docker') ||
    lower.includes('code') ||
    lower.includes('lập trình') ||
    lower.includes('lap trinh')
  ) {
    workloadId = 'web_dev_docker';
  } else if (
    lower.includes('1080') ||
    lower.includes('esport') ||
    lower.includes('valorant') ||
    lower.includes('fhd')
  ) {
    workloadId = 'gaming_1080p';
  }

  const matched = dynamicWorkloads.find(
    (w) => w.id === workloadId || lower.includes(w.name.toLowerCase()),
  );
  if (matched) {
    workloadId = matched.id;
  } else if (dynamicWorkloads.length > 0 && !dynamicWorkloads.some((w) => w.id === workloadId)) {
    workloadId = dynamicWorkloads[0]!.id;
  }

  const includeMonitor =
    lower.includes('màn hình') ||
    lower.includes('man hinh') ||
    lower.includes('màn 2k') ||
    lower.includes('màn chuẩn màu') ||
    lower.includes('trọn bộ') ||
    lower.includes('kèm màn');

  const objectivePolicy =
    lower.includes('êm') || lower.includes('im lặng')
      ? ('MIN_NOISE' as const)
      : lower.includes('nâng cấp')
        ? ('MAX_UPGRADEABILITY' as const)
        : lower.includes('rẻ') || lower.includes('tiết kiệm')
          ? ('BEST_VALUE' as const)
          : ('BEST_BALANCED' as const);

  return {
    budget,
    workloadId,
    objectivePolicy,
    useIgpu,
    includeMonitor,
    promptText: rawText.trim(),
  };
}

function pickDiversePreviewItems(items: ComponentItem[], tier: SlotGroup, limit = 4): ComponentItem[] {
  const inTier = items.filter(
    (item) => (item.slotGroup ?? getSlotGroup(item.category)) === tier && item.stockQuantity > 0,
  );
  const picked: ComponentItem[] = [];
  const seenCats = new Set<string>();

  for (const item of inTier) {
    if (picked.length >= limit) break;
    if (!seenCats.has(item.category)) {
      seenCats.add(item.category);
      picked.push(item);
    }
  }
  for (const item of inTier) {
    if (picked.length >= limit) break;
    if (!picked.some((p) => p.id === item.id)) {
      picked.push(item);
    }
  }
  return picked;
}

export function HomePage() {
  const queryClient = useQueryClient();
  const { applyPresetAndOpenConfigurator, setActivePage, putWorkbenchPart, showToast } =
    useAppStore();

  const [promptInput, setPromptInput] = useState('');
  const [activePresetId, setActivePresetId] = useState<string>(SHOWCASE_PRESETS[0]!.id);
  const [previewTier, setPreviewTier] = useState<SlotGroup>('CORE');
  const [detailPart, setDetailPart] = useState<ComponentItem | null>(null);
  const [recentlyAddedId, setRecentlyAddedId] = useState<string | null>(null);

  const workloadsQuery = useQuery({
    queryKey: ['workloads'],
    queryFn: ({ signal }) => apiRequest<{ items: WorkloadItem[] }>('/catalog/workloads', { signal }),
    staleTime: 60_000,
  });

  const catalogPreviewQuery = useQuery({
    queryKey: ['catalog', 'home-preview'],
    queryFn: ({ signal }) =>
      apiRequest<{ items: ComponentItem[] }>('/catalog/components?inStockOnly=true', { signal }),
    staleTime: 60_000,
  });

  const addCartMutation = useMutation({
    mutationFn: (vars: { componentId: string; quantity: number }) =>
      apiRequest('/cart/items', {
        method: 'POST',
        body: JSON.stringify(vars),
      }),
    onSuccess: (_data, vars) => {
      void queryClient.invalidateQueries({ queryKey: ['cart'] });
      setRecentlyAddedId(vars.componentId);
      setTimeout(() => {
        setRecentlyAddedId((curr) => (curr === vars.componentId ? null : curr));
      }, 1200);
      showToast('Đã thêm sản phẩm vào giỏ hàng');
    },
    onError: (err) => {
      showToast(err instanceof ApiClientError ? err.message : 'Không thể thêm vào giỏ hàng');
    },
  });

  const dynamicWorkloads = workloadsQuery.data?.items ?? [];
  const activePreset =
    SHOWCASE_PRESETS.find((p) => p.id === activePresetId) ?? SHOWCASE_PRESETS[0]!;

  const suggestionPrompts =
    dynamicWorkloads.length >= 2
      ? dynamicWorkloads.slice(0, 3).map((wl) => ({
          label: wl.name,
          prompt: `Tư vấn bộ ${wl.name} cân bằng trong tầm ngân sách hợp lý`,
          workloadId: wl.id,
          useIgpu: wl.minVramGb === 0,
        }))
      : FALLBACK_PROMPTS.map((q) => ({
          label: q,
          prompt: q,
          workloadId: undefined,
          useIgpu: undefined,
        }));

  const previewItems = useMemo(
    () => pickDiversePreviewItems(catalogPreviewQuery.data?.items ?? [], previewTier, 4),
    [catalogPreviewQuery.data?.items, previewTier],
  );

  function handleSubmitPrompt(e: React.FormEvent) {
    e.preventDefault();
    const text = promptInput.trim() || '25tr chơi game 2K và làm việc đồ họa êm ái';
    applyPresetAndOpenConfigurator(parsePromptToPreset(text, dynamicWorkloads));
  }

  function handleApplyShowcasePreset(preset: ShowcasePreset) {
    const matched = dynamicWorkloads.find((w) => w.id === preset.workloadId);
    applyPresetAndOpenConfigurator({
      budget: preset.budget,
      workloadId: matched?.id ?? dynamicWorkloads[0]?.id ?? preset.workloadId,
      objectivePolicy: preset.objectivePolicy,
      useIgpu: preset.useIgpu,
      includeMonitor: preset.includeMonitor,
      promptText: preset.promptText,
    });
  }

  function handleTryInWorkbench(part: ComponentItem) {
    putWorkbenchPart(part);
    setActivePage('workbench');
    showToast(`Đã đưa "${part.name}" vào mục Tự lắp thủ công`);
  }

  return (
    <div className="flex flex-col pb-16">
      {/* 1. HERO 2-COLUMN BAND: Left AI Prompt · Right Interactive Studio Showcase */}
      <section className="w-full border-b border-border bg-[var(--hero-band)]">
        <div className="mx-auto grid max-w-[1400px] grid-cols-1 items-center gap-10 px-6 py-12 lg:grid-cols-[minmax(0,1.08fr)_minmax(340px,0.92fr)] lg:gap-12 lg:px-10 lg:py-14">
          {/* Left Column: Eyebrow + H1 + Prompt Input + Dynamic Workload Chips */}
          <div className="max-w-[580px]">
            <span className="mb-4 inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
              <span className="h-1.5 w-1.5 rounded-full bg-[var(--ok)]" aria-hidden="true" />
              <span>SPC Hardware Studio</span>
            </span>

            <h1 className="m-0 text-[38px] font-semibold leading-[1.1] tracking-[-0.035em] text-foreground sm:text-[48px]">
              Nói nhu cầu của bạn.
              <br />
              <span className="text-muted-foreground">Nhận ngay bộ PC ưng ý.</span>
            </h1>

            <p className="mt-4 mb-7 max-w-[48ch] text-[15px] leading-relaxed text-muted-foreground">
              Tự động cân đối ngân sách, kiểm chứng tương thích vật lý và ước lượng hiệu năng thực
              tế từ kho linh kiện thật.
            </p>

            <form
              onSubmit={handleSubmitPrompt}
              className="flex w-full items-center gap-2 rounded-full border border-input bg-secondary p-2 pl-5 transition-colors focus-within:border-foreground"
            >
              <input
                type="text"
                value={promptInput}
                onChange={(e) => setPromptInput(e.target.value)}
                placeholder="Ví dụ: PC 25 triệu chơi game 2K và dựng video 4K..."
                aria-label="Nhập nhu cầu cấu hình PC"
                className="w-full border-0 bg-transparent text-[14px] text-foreground placeholder:text-muted-foreground focus:outline-none"
              />
              <button
                type="submit"
                aria-label="Gửi yêu cầu tư vấn"
                className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border-0 bg-primary px-5 text-[13px] font-medium text-primary-foreground transition-opacity hover:opacity-85"
              >
                <span>Tư vấn</span>
                <ArrowRight size={14} aria-hidden="true" />
              </button>
            </form>

            <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-[12.5px]">
              {suggestionPrompts.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => {
                    setPromptInput(item.prompt);
                    const parsed = parsePromptToPreset(item.prompt, dynamicWorkloads);
                    applyPresetAndOpenConfigurator({
                      ...parsed,
                      ...(item.workloadId ? { workloadId: item.workloadId } : {}),
                      ...(item.useIgpu !== undefined ? { useIgpu: item.useIgpu } : {}),
                    });
                  }}
                  className="border-0 bg-transparent p-0 font-medium text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline"
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {/* Right Column: Flat Visual Showcase with Real Studio Image & 3 Interactive Tabs */}
          <div
            aria-label="Cấu hình gợi ý tiêu biểu"
            className="overflow-hidden rounded-[20px] border border-border bg-card shadow-[var(--shadow-md)]"
          >
            <div className="relative aspect-[16/9] w-full overflow-hidden bg-[var(--img-backdrop)]">
              <img
                src="/assets/parts/case-studio.jpg"
                alt="Không gian cấu hình máy tính SPC Hardware Studio"
                className="block h-full w-full object-cover object-center"
              />
              <span className="absolute top-3 right-3 rounded-full border border-white/15 bg-black/65 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-sm">
                {activePreset.badge}
              </span>
            </div>

            <div className="p-5">
              {/* Interactive Scenario Tabs */}
              <div
                role="tablist"
                aria-label="Chọn kịch bản cấu hình mẫu"
                className="mb-4 flex items-center gap-1 rounded-full bg-secondary p-1"
              >
                {SHOWCASE_PRESETS.map((preset) => {
                  const active = preset.id === activePreset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setActivePresetId(preset.id)}
                      className={`flex-1 rounded-full border-0 px-2.5 py-1.5 text-[12px] font-medium whitespace-nowrap transition-colors ${
                        active
                          ? 'bg-card text-foreground shadow-[var(--shadow-sm)]'
                          : 'bg-transparent text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      {preset.tabLabel}
                    </button>
                  );
                })}
              </div>

              <h2 className="m-0 text-[18px] font-semibold tracking-tight text-foreground">
                {activePreset.title}
              </h2>
              <p className="mt-1.5 mb-4 text-[13px] leading-relaxed text-muted-foreground">
                {activePreset.summary}
              </p>

              <div className="mb-5 flex flex-wrap gap-x-4 gap-y-1.5 text-[12px] text-[var(--fg-2)]">
                {activePreset.highlights.map((hl) => (
                  <span key={hl} className="inline-flex items-center gap-1.5">
                    <CheckCircle2 size={13} className="shrink-0 text-[var(--ok)]" aria-hidden="true" />
                    <span>{hl}</span>
                  </span>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => handleApplyShowcasePreset(activePreset)}
                  className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full border-0 bg-primary px-4 text-[12.5px] font-semibold text-primary-foreground transition-opacity hover:opacity-85"
                >
                  <span>Tư vấn cấu hình này</span>
                  <ArrowRight size={13} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => setActivePage('workbench')}
                  className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full border border-input bg-secondary px-4 text-[12.5px] font-medium text-foreground transition-colors hover:border-foreground"
                >
                  <span>Tự lắp thủ công</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. THREE EDITORIAL PILLARS (No hardcoded SKU counts) */}
      <section className="mx-auto mt-10 w-full max-w-[1400px] px-6 lg:px-10">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="flex flex-col justify-between gap-4 rounded-2xl border border-border bg-card p-6 transition-colors hover:border-input">
            <div>
              <div className="mb-3 inline-flex items-center gap-2 text-[11.5px] font-medium text-muted-foreground">
                <Sparkles size={14} className="text-foreground" aria-hidden="true" />
                <span>01 · Tư vấn cấu hình AI</span>
              </div>
              <h3 className="m-0 text-[16px] font-semibold text-foreground">
                Gợi ý từ nhu cầu đời thường
              </h3>
              <p className="mt-1.5 mb-0 text-[13px] leading-relaxed text-muted-foreground">
                Mô tả công việc và ngân sách để hệ thống tự cân đối thùng PC, màn hình, góp ý khi
                bạn nhắc linh kiện chưa phù hợp và khuyên tiết kiệm khi dư tiền.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActivePage('configurator')}
              className="w-fit border-0 bg-transparent p-0 text-[13px] font-medium text-foreground underline-offset-4 hover:underline"
            >
              Hỏi Trợ lý ngay →
            </button>
          </div>

          <div className="flex flex-col justify-between gap-4 rounded-2xl border border-border bg-card p-6 transition-colors hover:border-input">
            <div>
              <div className="mb-3 inline-flex items-center gap-2 text-[11.5px] font-medium text-muted-foreground">
                <Wrench size={14} className="text-foreground" aria-hidden="true" />
                <span>02 · Tự lắp thủ công 3 tầng</span>
              </div>
              <h3 className="m-0 text-[16px] font-semibold text-foreground">
                Đối chiếu tương thích từng khe
              </h3>
              <p className="mt-1.5 mb-0 text-[13px] leading-relaxed text-muted-foreground">
                Tự chọn linh kiện Lõi PC, Mở rộng nội bộ và Ngoại vi; hệ thống báo rõ lỗi không lắp
                vừa, cảnh báo nguồn/nhiệt và so sánh nhanh 2 món trước khi chọn.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActivePage('workbench')}
              className="w-fit border-0 bg-transparent p-0 text-[13px] font-medium text-foreground underline-offset-4 hover:underline"
            >
              Mở bàn Tự lắp →
            </button>
          </div>

          <div className="flex flex-col justify-between gap-4 rounded-2xl border border-border bg-card p-6 transition-colors hover:border-input">
            <div>
              <div className="mb-3 inline-flex items-center gap-2 text-[11.5px] font-medium text-muted-foreground">
                <Layers size={14} className="text-foreground" aria-hidden="true" />
                <span>03 · Gian hàng linh kiện</span>
              </div>
              <h3 className="m-0 text-[16px] font-semibold text-foreground">
                Xem thông số &amp; lắp thử trực tiếp
              </h3>
              <p className="mt-1.5 mb-0 text-[13px] leading-relaxed text-muted-foreground">
                Duyệt đầy đủ linh kiện theo hãng, tầm giá và tình trạng còn hàng. Mua lẻ vào giỏ
                hoặc bấm Lắp thử để đưa thẳng sang bàn Tự lắp thủ công.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActivePage('storefront')}
              className="w-fit border-0 bg-transparent p-0 text-[13px] font-medium text-foreground underline-offset-4 hover:underline"
            >
              Khám phá gian hàng →
            </button>
          </div>
        </div>
      </section>

      {/* 3. INTERACTIVE STOREFRONT PREVIEW (4 items max, keeps full Storefront separate) */}
      <section className="mx-auto mt-14 w-full max-w-[1400px] px-6 lg:px-10">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-4">
          <div>
            <h2 className="m-0 text-[22px] font-semibold tracking-tight text-foreground">
              Linh kiện nổi bật từ kho
            </h2>
            <p className="mt-1 mb-0 text-[13px] text-muted-foreground">
              Chọn nhanh theo tầng để xem chi tiết, lắp thử hoặc thêm thẳng vào giỏ hàng.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <div
              role="tablist"
              aria-label="Chọn tầng xem trước linh kiện"
              className="flex items-center gap-1 rounded-full bg-secondary p-1"
            >
              {PREVIEW_TIERS.map((tier) => {
                const active = previewTier === tier.id;
                return (
                  <button
                    key={tier.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setPreviewTier(tier.id)}
                    className={`rounded-full border-0 px-3 py-1.5 text-[12px] font-medium whitespace-nowrap transition-colors ${
                      active
                        ? 'bg-card text-foreground shadow-[var(--shadow-sm)]'
                        : 'bg-transparent text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {tier.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setActivePage('storefront')}
              className="inline-flex items-center gap-1 border-0 bg-transparent p-0 text-[13px] font-medium text-foreground underline-offset-4 hover:underline"
            >
              <span>Xem toàn bộ gian hàng</span>
              <ArrowRight size={14} aria-hidden="true" />
            </button>
          </div>
        </div>

        {catalogPreviewQuery.isLoading ? (
          <div className="mt-6 grid grid-cols-1 gap-x-6 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="space-y-3">
                <div className="aspect-[4/3] w-full animate-pulse rounded-xl bg-secondary" />
                <div className="h-4 w-3/4 animate-pulse rounded bg-secondary" />
                <div className="h-3.5 w-1/2 animate-pulse rounded bg-secondary" />
              </div>
            ))}
          </div>
        ) : previewItems.length === 0 ? (
          <div className="mt-6 rounded-xl border border-border bg-card px-6 py-10 text-center text-[13px] text-muted-foreground">
            Chưa có linh kiện khả dụng ở tầng này. Vui lòng mở Gian hàng để xem thêm.
          </div>
        ) : (
          <div className="mt-6 grid grid-cols-1 gap-x-6 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
            {previewItems.map((part) => {
              const added = recentlyAddedId === part.id;
              return (
                <article key={part.id} className="group flex flex-col">
                  <button
                    type="button"
                    onClick={() => setDetailPart(part)}
                    className="mb-3.5 flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-xl border border-border/70 bg-[var(--img-backdrop)] p-4 transition-colors hover:border-input"
                  >
                    <img
                      src={resolvePartImageUrl(part.imageUrl)}
                      alt={part.name}
                      loading="lazy"
                      className="part-cutout-img max-h-full max-w-full object-contain transition-transform duration-300 group-hover:scale-[1.04]"
                    />
                  </button>

                  <button
                    type="button"
                    onClick={() => setDetailPart(part)}
                    className="line-clamp-2 border-0 bg-transparent p-0 text-left text-[13.5px] font-medium leading-snug text-foreground hover:underline"
                  >
                    {part.name}
                  </button>
                  <p className="mt-1 mb-0 truncate text-[12px] text-muted-foreground">
                    {partSpecLine(part)}
                  </p>

                  <div className="mt-auto flex items-center justify-between gap-2 pt-3">
                    <span className="mono text-[14px] font-semibold text-foreground">
                      {formatVnd(part.priceVnd)}
                    </span>
                    <div className="flex items-center gap-3 text-[12px]">
                      <button
                        type="button"
                        onClick={() => handleTryInWorkbench(part)}
                        className="border-0 bg-transparent p-0 font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                      >
                        Lắp thử
                      </button>
                      <button
                        type="button"
                        disabled={addCartMutation.isPending}
                        onClick={() => addCartMutation.mutate({ componentId: part.id, quantity: 1 })}
                        aria-label={`Thêm ${part.name} vào giỏ hàng`}
                        className={`border-0 bg-transparent p-0 font-medium underline-offset-4 hover:underline disabled:opacity-45 ${
                          added ? 'text-[var(--ok)]' : 'text-foreground'
                        }`}
                      >
                        {added ? 'Đã thêm' : 'Thêm giỏ'}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <ProductDetailDialog
        part={detailPart}
        onClose={() => setDetailPart(null)}
        addingToCart={addCartMutation.isPending}
        onAddToCart={(part, quantity) =>
          addCartMutation.mutate({ componentId: part.id, quantity })
        }
        onMountInWorkbench={(part) => handleTryInWorkbench(part)}
      />
    </div>
  );
}
