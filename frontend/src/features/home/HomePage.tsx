import { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { useAppStore } from '../../stores/app-store';
import { Button } from '@/components/ui/button';

const QUICK_PROMPTS = [
  {
    label: '✓ 30tr Đồ họa + Màn',
    prompt: '30tr học đồ họa kèm màn 2K chuẩn màu, thêm ổ HDD 2TB, Wi-Fi và bàn phím chuột',
    budget: 30_000_000,
    workloadId: 'video_editing_4k',
    objectivePolicy: 'BEST_BALANCED' as const,
    useIgpu: false,
    includeMonitor: true,
  },
  {
    label: '✓ Gaming 2K êm <30dB',
    prompt: 'Tối ưu bộ Gaming 2K chạy êm dưới 30 dB tầm 22tr',
    budget: 22_000_000,
    workloadId: 'gaming_2k_aaa',
    objectivePolicy: 'MIN_NOISE' as const,
    useIgpu: false,
    includeMonitor: false,
  },
  {
    label: '✓ Văn phòng tiết kiệm',
    prompt: 'Build máy văn phòng code nhẹ dùng iGPU tầm 12tr',
    budget: 13_000_000,
    workloadId: 'office_igpu',
    objectivePolicy: 'BEST_VALUE' as const,
    useIgpu: true,
    includeMonitor: false,
  },
];

function parsePromptToPreset(rawText: string) {
  const lower = rawText.toLowerCase();
  const numMatch = rawText.match(/(\d{1,3})\s*(?:tr|triệu|trieu|m\b)/i);
  const budget = numMatch ? Math.max(8, Math.min(120, Number(numMatch[1]))) * 1_000_000 : 25_000_000;

  let workloadId = 'gaming_2k_aaa';
  let useIgpu = false;
  if (lower.includes('igpu') || lower.includes('văn phòng') || lower.includes('van phong') || lower.includes('học tập')) {
    workloadId = 'office_igpu';
    useIgpu = true;
  } else if (lower.includes('đồ họa') || lower.includes('do hoa') || lower.includes('render') || lower.includes('premiere') || lower.includes('4k')) {
    workloadId = 'video_editing_4k';
  } else if (lower.includes('docker') || lower.includes('code') || lower.includes('lập trình') || lower.includes('lap trinh')) {
    workloadId = 'web_dev_docker';
  } else if (lower.includes('1080') || lower.includes('esport') || lower.includes('valorant') || lower.includes('fhd')) {
    workloadId = 'gaming_1080p';
  }

  const includeMonitor =
    lower.includes('màn hình') || lower.includes('man hinh') || lower.includes('màn 2k') || lower.includes('trọn bộ') || lower.includes('ca man');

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
  const { setActivePage, applyPresetAndOpenConfigurator } = useAppStore();
  const [promptInput, setPromptInput] = useState('');

  function handleSubmitPrompt(e: React.FormEvent) {
    e.preventDefault();
    const text = promptInput.trim() || '25tr chơi game 2K và làm việc đồ họa êm ái';
    applyPresetAndOpenConfigurator(parsePromptToPreset(text));
  }

  return (
    <div className="flex flex-col pb-12">
      {/* 0. HOME HERO BAND — Exact match to preview.html (.hero-banner + .hero-split-grid) */}
      <section
        className="w-full border-b border-border"
        style={{ background: 'var(--hero-band)' }}
      >
        <div className="mx-auto max-w-[1400px] px-6 pt-[52px] pb-12">
          <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-[minmax(0,1.08fr)_minmax(340px,0.92fr)]">
            {/* Left Column: Eyebrow + 52px Inter Bold H1 + 2-Tier Prompt Card + 3 External Chips */}
            <div className="max-w-[580px] py-1">
              <div className="mb-[18px] inline-flex items-center gap-[7px] rounded-full border border-border bg-card px-[11px] py-1 text-[11.5px] font-medium text-muted-foreground">
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--ok)]" aria-hidden="true" />
                <span>Tư vấn cấu hình PC theo đúng công việc &amp; ngân sách</span>
              </div>

              <h1 className="m-0 text-[40px] leading-[1.06] font-bold tracking-[-0.04em] text-foreground sm:text-[52px]">
                Nói nhu cầu.
                <br />
                Chúng tôi <span className="text-[var(--accent-text)]">chọn máy.</span>
              </h1>

              <p className="mt-4 mb-6 max-w-[48ch] text-[15px] leading-[1.6] text-muted-foreground">
                Dù bạn mua máy chơi game, thiết kế đồ họa hay văn phòng tiết kiệm — hãy mô tả điều
                bạn cần, trợ lý sẽ đề xuất trọn bộ linh kiện đồng bộ sẵn sàng lắp ráp.
              </p>

              {/* 2-Tier Prompt Card */}
              <form
                onSubmit={handleSubmitPrompt}
                className="rounded-2xl border border-input bg-card pt-3.5 pr-3.5 pb-3 pl-[18px] shadow-[var(--shadow-md)] transition-colors focus-within:border-primary"
              >
                <input
                  type="text"
                  value={promptInput}
                  onChange={(e) => setPromptInput(e.target.value)}
                  placeholder="vd: 30tr học đồ họa cần màn 2K chuẩn màu, thêm wifi..."
                  aria-label="Nhập nhu cầu cấu hình PC"
                  className="w-full border-0 bg-transparent pt-1 pb-2.5 text-[14.5px] font-medium text-foreground placeholder:font-normal placeholder:text-muted-foreground focus:outline-none"
                />
                <div className="flex items-center justify-between gap-2.5 border-t border-border/60 pt-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center rounded-md border border-border bg-secondary px-2 py-0.5 text-[11px] font-medium text-[var(--fg-2)]">
                      Tư vấn thông minh
                    </span>
                    <span className="text-[11.5px] text-muted-foreground">
                      Cân đối cả PC &amp; Màn hình
                    </span>
                  </div>
                  <button
                    type="submit"
                    title="Tư vấn ngay"
                    aria-label="Gửi yêu cầu tư vấn"
                    className="grid h-9 w-9 shrink-0 place-items-center rounded-full border-0 bg-primary text-primary-foreground transition-transform hover:-translate-y-0.5 hover:opacity-95"
                  >
                    <ArrowRight size={16} strokeWidth={2.4} aria-hidden="true" />
                  </button>
                </div>
              </form>

              {/* 3 External Quick Chips BELOW Prompt Card */}
              <div className="mt-3.5 flex flex-wrap items-center gap-[7px]">
                {QUICK_PROMPTS.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() =>
                      applyPresetAndOpenConfigurator({
                        budget: item.budget,
                        workloadId: item.workloadId,
                        objectivePolicy: item.objectivePolicy,
                        useIgpu: item.useIgpu,
                        includeMonitor: item.includeMonitor,
                        promptText: item.prompt,
                      })
                    }
                    className="h-7 rounded-full border border-border bg-card px-[11px] text-xs font-medium text-[var(--fg-2)] transition-colors hover:border-primary hover:bg-secondary hover:text-foreground"
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Right Column: Edge-to-Edge Full-Bleed Showcase Card (Exact match to preview.html) */}
            <div
              aria-label="Cấu hình gợi ý tiêu biểu"
              className="overflow-hidden rounded-[20px] border border-border bg-card text-foreground shadow-[var(--shadow-md)]"
            >
              <div className="flex items-center justify-between gap-2 border-b border-border/60 px-5 py-3 text-xs">
                <span className="font-medium text-muted-foreground">
                  Cấu hình nổi bật · Khuyên dùng
                </span>
                <span className="rounded-md bg-[var(--ok-soft)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--ok)]">
                  Sẵn hàng lắp ngay ✓
                </span>
              </div>

              {/* Full-Width Edge-to-Edge Real Studio Photo (height: 200px, zero horizontal padding) */}
              <div
                className="relative h-[200px] w-full overflow-hidden border-b border-border/60"
                style={{
                  background:
                    'radial-gradient(circle at 50% 42%, rgba(230, 170, 60, 0.16), #0D0C0B 74%)',
                }}
              >
                <img
                  src="/assets/parts/case-studio.jpg"
                  alt="Cấu hình PC nổi bật Ryzen 5 7500F + RTX 4060"
                  className="block h-full w-full object-cover object-[center_44%]"
                />
                <div className="absolute top-2.5 right-2.5 z-10 flex gap-1.5">
                  <span className="rounded-full border border-border bg-card px-2 py-[3px] text-[10.5px] font-semibold text-foreground">
                    Gaming 2K · Đồ họa
                  </span>
                  <span className="rounded-full border border-border bg-card px-2 py-[3px] text-[10.5px] font-semibold text-foreground">
                    Chạy êm 34 dB
                  </span>
                </div>
              </div>

              <div className="px-5 pt-4 pb-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-[18px] font-bold tracking-[-0.02em] text-foreground">
                      Ryzen 5 7500F + RTX 4060
                    </div>
                    <div className="mt-0.5 text-xs text-muted-foreground">
                      Hiệu năng/Giá tốt · Cân mọi game 2K
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="text-[18px] font-bold tabular-nums text-[var(--accent-text)]">
                      24.490.000 ₫
                    </div>
                    <div className="text-[11px] tabular-nums text-muted-foreground">
                      Nguồn 650W ổn định
                    </div>
                  </div>
                </div>

                <div className="my-3 grid grid-cols-4 gap-2 tabular-nums">
                  {[
                    { label: 'CPU', val: 'R5 7500F' },
                    { label: 'GPU', val: 'RTX 4060' },
                    { label: 'RAM', val: '32GB D5' },
                    { label: 'AAA 2K', val: '80–105 FPS' },
                  ].map((cell) => (
                    <div
                      key={cell.label}
                      className="rounded-[10px] border border-border/60 bg-secondary px-2.5 py-2"
                    >
                      <span className="block text-[10.5px] text-muted-foreground">
                        {cell.label}
                      </span>
                      <strong className="mt-0.5 block truncate text-xs text-foreground">
                        {cell.val}
                      </strong>
                    </div>
                  ))}
                </div>

                <div className="mb-3.5 text-xs leading-[1.5] text-muted-foreground">
                  Phù hợp chơi Game 2K High, chỉnh ảnh Photoshop mượt mà — tản khí êm ái và dễ nâng
                  cấp về sau.
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <Button
                    type="button"
                    size="sm"
                    className="h-9 rounded-[10px] font-semibold"
                    onClick={() =>
                      applyPresetAndOpenConfigurator({
                        budget: 25_000_000,
                        workloadId: 'gaming_2k_aaa',
                        objectivePolicy: 'BEST_BALANCED',
                        promptText: 'Cấu hình Gaming 2K & Đồ họa tầm 25 triệu',
                      })
                    }
                  >
                    Xem chi tiết bộ này
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-9 rounded-[10px] bg-secondary"
                    onClick={() => setActivePage('workbench')}
                  >
                    Tùy chỉnh linh kiện
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3 Numbered Editorial Pillar Cards (Exact match to preview.html .home-pillars-wrap) */}
      <section className="mx-auto mt-7 w-full max-w-[1400px] px-6">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="flex flex-col justify-between gap-3.5 rounded-2xl border border-border bg-card p-[20px_22px] shadow-[var(--shadow-sm)] transition-transform duration-150 hover:-translate-y-0.5 hover:border-input">
            <div>
              <span className="mb-2 inline-flex rounded-md border border-border bg-secondary px-2 py-0.5 text-[11px] font-medium text-[var(--fg-2)]">
                01 · Gian hàng linh kiện
              </span>
              <h3 className="mt-0 mb-1.5 text-base font-semibold text-foreground">
                Mua lẻ theo nhu cầu thực tế
              </h3>
              <p className="m-0 text-[13px] leading-[1.5] text-muted-foreground">
                Đầy đủ CPU (kể cả dòng đồ họa tích hợp tiết kiệm), card rời, phụ kiện làm mát, ổ
                cứng mở rộng và màn hình chuẩn màu.
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="w-fit bg-secondary"
              onClick={() => setActivePage('storefront')}
            >
              Khám phá Gian hàng →
            </Button>
          </div>

          <div className="flex flex-col justify-between gap-3.5 rounded-2xl border border-border bg-card p-[20px_22px] shadow-[var(--shadow-sm)] transition-transform duration-150 hover:-translate-y-0.5 hover:border-input">
            <div>
              <span className="mb-2 inline-flex rounded-md bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent-text)]">
                02 · Trợ lý tư vấn
              </span>
              <h3 className="mt-0 mb-1.5 text-base font-semibold text-foreground">
                Gợi ý nhanh từ vài câu mô tả
              </h3>
              <p className="m-0 text-[13px] leading-[1.5] text-muted-foreground">
                Nếu chưa rõ chọn linh kiện nào, hệ thống sẽ hỏi thêm 1–2 câu ngắn rồi chia ngân sách
                hợp lý giữa thùng PC và màn hình.
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              className="w-fit font-semibold"
              onClick={() => setActivePage('configurator')}
            >
              Hỏi Trợ lý ngay →
            </Button>
          </div>

          <div className="flex flex-col justify-between gap-3.5 rounded-2xl border border-border bg-card p-[20px_22px] shadow-[var(--shadow-sm)] transition-transform duration-150 hover:-translate-y-0.5 hover:border-input">
            <div>
              <span className="mb-2 inline-flex rounded-md border border-border bg-secondary px-2 py-0.5 text-[11px] font-medium text-[var(--fg-2)]">
                03 · Tự lắp thủ công
              </span>
              <h3 className="mt-0 mb-1.5 text-base font-semibold text-foreground">
                Tự chọn &amp; đối chiếu từng khe
              </h3>
              <p className="m-0 text-[13px] leading-[1.5] text-muted-foreground">
                Tự tay lắp từng món từ Lõi PC tới Mở rộng và Ngoại vi — tự động cảnh báo khi lệch
                socket, nguồn yếu hay quá cỡ vỏ máy.
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="w-fit bg-secondary"
              onClick={() => setActivePage('workbench')}
            >
              Mở bàn Tự lắp →
            </Button>
          </div>
        </div>
      </section>
    </div>
  );
}
