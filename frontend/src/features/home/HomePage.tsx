import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight } from 'lucide-react';
import { apiRequest } from '../../lib/api-client';
import type { WorkloadItem } from '../../lib/types';
import { useAppStore } from '../../stores/app-store';

const FALLBACK_PROMPTS = [
  'Gaming 2K khoảng 25 triệu',
  'Thiết kế đồ họa kèm màn chuẩn màu 28tr',
  'Văn phòng siêu êm không card rời 12tr',
];

function parsePromptToPreset(rawText: string, dynamicWorkloads: WorkloadItem[]) {
  const lower = rawText.toLowerCase();
  const numMatch = rawText.match(/(\d{1,3})\s*(?:tr|triệu|trieu|m\b)/i);
  const budget = numMatch ? Math.max(8, Math.min(120, Number(numMatch[1]))) * 1_000_000 : 25_000_000;

  let workloadId = 'gaming_2k_aaa';
  let useIgpu = false;
  if (lower.includes('igpu') || lower.includes('văn phòng') || lower.includes('van phong') || lower.includes('học tập') || lower.includes('không card')) {
    workloadId = 'office_igpu';
    useIgpu = true;
  } else if (lower.includes('3d') || lower.includes('blender') || lower.includes('ai local')) {
    workloadId = '3d_render_ai';
  } else if (lower.includes('đồ họa 2d') || lower.includes('photoshop') || lower.includes('figma') || lower.includes('đồ họa')) {
    workloadId = dynamicWorkloads.some((w) => w.id === 'graphic_design_2d')
      ? 'graphic_design_2d'
      : 'video_editing_4k';
  } else if (lower.includes('render') || lower.includes('premiere') || lower.includes('4k') || lower.includes('dựng phim')) {
    workloadId = 'video_editing_4k';
  } else if (lower.includes('docker') || lower.includes('code') || lower.includes('lập trình') || lower.includes('lap trinh')) {
    workloadId = 'web_dev_docker';
  } else if (lower.includes('1080') || lower.includes('esport') || lower.includes('valorant') || lower.includes('fhd')) {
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

export function HomePage() {
  const { applyPresetAndOpenConfigurator } = useAppStore();
  const [promptInput, setPromptInput] = useState('');

  const workloadsQuery = useQuery({
    queryKey: ['workloads'],
    queryFn: ({ signal }) => apiRequest<{ items: WorkloadItem[] }>('/catalog/workloads', { signal }),
    staleTime: 60_000,
  });

  const dynamicWorkloads = workloadsQuery.data?.items ?? [];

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

  function handleSubmitPrompt(e: React.FormEvent) {
    e.preventDefault();
    const text = promptInput.trim() || '25tr chơi game 2K và làm việc đồ họa êm ái';
    applyPresetAndOpenConfigurator(parsePromptToPreset(text, dynamicWorkloads));
  }

  return (
    <div className="mx-auto flex min-h-[calc(100vh-120px)] max-w-3xl flex-col items-center justify-center px-6 py-12 text-center">
      <span className="mb-5 text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
        SPC Hardware Studio
      </span>

      <h1 className="m-0 text-[42px] font-semibold leading-[1.12] tracking-[-0.035em] text-foreground sm:text-[48px]">
        Nói nhu cầu của bạn.
        <br />
        <span className="text-muted-foreground">Nhận ngay bộ PC ưng ý.</span>
      </h1>

      <p className="mt-5 mb-10 max-w-lg text-[15px] leading-relaxed text-muted-foreground">
        Tự động cân đối ngân sách, kiểm chứng tương thích vật lý và ước lượng hiệu năng thực tế từ
        kho linh kiện thật.
      </p>

      <form
        onSubmit={handleSubmitPrompt}
        className="flex w-full items-center gap-2 rounded-full border border-border bg-secondary p-2 pl-5 transition-colors focus-within:border-foreground"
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

      <div className="mt-6 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-[12.5px]">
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
            className="border-0 bg-transparent p-0 text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline"
          >
            {item.label}
          </button>
        ))}
      </div>
    </div>
  );
}
