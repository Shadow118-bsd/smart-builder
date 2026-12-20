import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowUp,
  BookmarkCheck,
  BookmarkPlus,
  CheckCircle2,
  Cpu,
  Monitor,
  RotateCcw,
  ShoppingBag,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import { apiRequest, ApiClientError } from '../../lib/api-client';
import {
  CATEGORY_SHORT,
  formatVnd,
  getSlotGroup,
  OBJECTIVE_LABELS,
} from '../../lib/format';
import type {
  ActionableChatResponse,
  BuildSnapshot,
  ComponentItem,
  InterviewQuestionView,
  ObjectivePolicy,
  ProposedChangeCard,
  WorkloadItem,
} from '../../lib/types';
import { useAppStore } from '../../stores/app-store';
import { PartThumbSm } from '../../components/ProductThumb';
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

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  summary?: {
    title: string;
    priceVnd: number;
    deltaVnd?: number;
    useIgpu?: boolean;
  };
  proposals?: ProposedChangeCard[];
}

interface TradeoffOptionDto {
  id: 'SWITCH_IGPU' | 'DETACH_PERIPHERALS' | 'INCREASE_BUDGET';
  title: string;
  description: string;
  estimatedPriceVnd: number;
  deltaFromBudgetVnd: number;
  recommendedAction: {
    useIgpu?: boolean;
    includePeripherals?: Array<'MONITOR' | 'KEYBOARD' | 'MOUSE' | 'AUDIO'>;
    updatedBudgetVnd?: number;
  };
}

interface SolveFailureState {
  message: string;
  deficitVnd?: number;
  tradeoffOptions?: TradeoffOptionDto[];
}

const WORKLOAD_LABELS: Record<string, string> = {
  gaming_1080p: 'Gaming Full HD 1080p',
  gaming_2k_aaa: 'Gaming 2K AAA',
  video_editing_4k: 'Đồ họa & Dựng phim 4K',
  web_dev_docker: 'Lập trình & Đa nhiệm',
  office_igpu: 'Văn phòng & Học tập (iGPU)',
};

export function ConfiguratorPage() {
  const queryClient = useQueryClient();
  const {
    recentBuilds,
    activeBuildId,
    user,
    configuratorPreset,
    setRecentBuilds,
    setActiveBuild,
    cloneBuildToWorkbench,
    setActivePage,
    setAuthModalOpen,
    showToast,
  } = useAppStore();

  // RequirementState synced with Backend /api/assistant/chat (BR-007)
  const [conversationId, setConversationId] = useState<string>(() => crypto.randomUUID());
  const [budget, setBudget] = useState(25_000_000);
  const [workloadId, setWorkloadId] = useState('gaming_2k_aaa');
  const [objectivePolicy, setObjectivePolicy] = useState<ObjectivePolicy>('BEST_BALANCED');
  const [useIgpu, setUseIgpu] = useState(false);
  const [includeMonitor, setIncludeMonitor] = useState(false);

  // Interview step (0..2 = asking, 3 = solved/ready)
  const [interviewStep, setInterviewStep] = useState<number>(recentBuilds.length > 0 ? 3 : 0);
  const [serverQuestion, setServerQuestion] = useState<InterviewQuestionView | null>(null);
  const [canvasTab, setCanvasTab] = useState<'active' | 'previous'>('active');
  const [previousBuild, setPreviousBuild] = useState<BuildSnapshot | null>(null);
  const [solveError, setSolveError] = useState<SolveFailureState | null>(null);

  const [chatInput, setChatInput] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'Chào bạn! Chọn nhanh 1–3 tiêu chí bên dưới hoặc nhập thẳng nhu cầu và ngân sách để tôi đề xuất bộ PC phù hợp nhất từ kho hiện tại.',
    },
  ]);

  const [saveDialogOpen, setSaveDialogOpen] = useState(false);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [chipRemoveConfirm, setChipRemoveConfirm] = useState<'monitor' | 'igpu' | null>(null);
  const [customBuildName, setCustomBuildName] = useState('');
  const [customBuildNotes, setCustomBuildNotes] = useState('');
  const [justSavedBuildId, setJustSavedBuildId] = useState<string | null>(null);

  const lastAutoTokenRef = useRef<number | null>(null);
  const activeBuild =
    recentBuilds.find((b) => b.id === activeBuildId) ?? recentBuilds[0] ?? null;

  const workloadsQuery = useQuery({
    queryKey: ['workloads'],
    queryFn: ({ signal }) => apiRequest<{ items: WorkloadItem[] }>('/catalog/workloads', { signal }),
    staleTime: 60_000,
  });

  const allPartsQuery = useQuery({
    queryKey: ['catalog', 'all-for-clone'],
    queryFn: ({ signal }) => apiRequest<{ items: ComponentItem[] }>('/catalog/components', { signal }),
    staleTime: 60_000,
  });

  // Implements: FR-002, FR-004, BR-007 (Hybrid Adaptive Interview + Multi-Slot NLP + Agent Orchestrator)
  const generateMutation = useMutation({
    mutationFn: (payload: {
      message?: string;
      interviewAnswer?: {
        questionId: 'workload' | 'budget' | 'monitor';
        workloadId?: string;
        budgetVnd?: number;
        needsMonitor?: boolean;
        useIgpu?: boolean;
        objectivePolicy?: ObjectivePolicy;
      };
      skipInterview?: boolean;
      resetConversation?: boolean;
      requirementOverride?: {
        budgetVnd?: number;
        workloadId?: string;
        objectivePolicy?: ObjectivePolicy;
        needsMonitor?: boolean;
        useIgpu?: boolean;
        includePeripherals?: Array<'MONITOR' | 'KEYBOARD' | 'MOUSE' | 'AUDIO'>;
      };
      userSummary?: string;
    }) =>
      apiRequest<ActionableChatResponse>('/assistant/chat', {
        method: 'POST',
        body: JSON.stringify({
          conversationId,
          ...(activeBuild?.id && !payload.resetConversation ? { activeBuildId: activeBuild.id } : {}),
          message: payload.message ?? '',
          ...(payload.interviewAnswer ? { interviewAnswer: payload.interviewAnswer } : {}),
          ...(payload.skipInterview ? { skipInterview: true } : {}),
          ...(payload.resetConversation ? { resetConversation: true } : {}),
          ...(payload.requirementOverride ? { requirementOverride: payload.requirementOverride } : {}),
        }),
      }),
    onSuccess: (res, vars) => {
      setConversationId(res.conversationId);

      if (res.requirementState) {
        if (res.requirementState.budgetVnd) setBudget(res.requirementState.budgetVnd);
        if (res.requirementState.workloadId) setWorkloadId(res.requirementState.workloadId);
        setObjectivePolicy(res.requirementState.objectivePolicy);
        if (res.requirementState.useIgpu !== undefined) setUseIgpu(res.requirementState.useIgpu);
        if (res.requirementState.needsMonitor !== undefined) {
          setIncludeMonitor(res.requirementState.needsMonitor);
        }
      }

      if (res.interviewQuestion) {
        setServerQuestion(res.interviewQuestion);
        const stepMap = { workload: 0, budget: 1, monitor: 2 } as const;
        setInterviewStep(stepMap[res.interviewQuestion.id]);
        setSolveError(null);
        setMessages((prev) => [
          ...prev,
          { id: `ai-q-${Date.now()}`, role: 'assistant', text: res.replyText },
        ]);
        return;
      }

      setServerQuestion(null);

      if (res.build) {
        const nextBest = res.build;
        if (activeBuild && activeBuild.id !== nextBest.id) {
          setPreviousBuild(activeBuild);
        }
        const prevPrice = activeBuild?.totalPriceVnd;
        setSolveError(null);
        setJustSavedBuildId(null);
        setInterviewStep(3);
        setCanvasTab('active');
        setRecentBuilds([nextBest]);

        const cpuName = nextBest.slots.find((s) => s.category === 'CPU')?.name ?? 'CPU tối ưu';
        const gpuName =
          nextBest.slots.find((s) => s.category === 'GPU')?.name ??
          (nextBest.useIgpu ? 'Đồ họa tích hợp CPU' : '');

        setMessages((prev) => [
          ...prev,
          {
            id: `ai-${Date.now()}`,
            role: 'assistant',
            text: vars?.userSummary ?? res.replyText,
            summary: {
              title: `${cpuName} + ${gpuName}`,
              priceVnd: nextBest.totalPriceVnd,
              deltaVnd: prevPrice !== undefined ? nextBest.totalPriceVnd - prevPrice : undefined,
              useIgpu: nextBest.useIgpu,
            },
            proposals: res.proposals.length > 0 ? res.proposals : undefined,
          },
        ]);
        return;
      }

      if (res.tradeoffOptions && res.tradeoffOptions.length > 0) {
        setSolveError({
          message: res.warnings[0] ?? 'Ngân sách hiện tại chưa đủ cho cấu hình tối thiểu trong kho.',
          deficitVnd: res.budgetDeficitVnd,
          tradeoffOptions: res.tradeoffOptions,
        });
        setInterviewStep(3);
        setMessages((prev) => [
          ...prev,
          { id: `ai-tr-${Date.now()}`, role: 'assistant', text: res.replyText },
        ]);
        return;
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `ai-msg-${Date.now()}`,
          role: 'assistant',
          text: res.replyText,
          proposals: res.proposals.length > 0 ? res.proposals : undefined,
        },
      ]);
    },
    onError: (err) => {
      if (err instanceof ApiClientError) {
        const details = err.details as
          | { deficitVnd?: number; tradeoffOptions?: TradeoffOptionDto[] }
          | undefined;
        setSolveError({
          message: err.message,
          deficitVnd: details?.deficitVnd,
          tradeoffOptions: details?.tradeoffOptions,
        });
        setInterviewStep(3);
        setMessages((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            role: 'assistant',
            text: err.message,
          },
        ]);
      } else {
        setSolveError({ message: 'Không thể tối ưu cấu hình lúc này. Vui lòng thử lại.' });
      }
    },
  });

  const applyProposalMutation = useMutation({
    mutationFn: (proposal: ProposedChangeCard) => {
      if (!activeBuild) throw new Error('Chưa có cấu hình đang chọn');
      return apiRequest<BuildSnapshot>(`/builds/${activeBuild.id}/apply-proposal`, {
        method: 'POST',
        body: JSON.stringify({
          confirmationToken: proposal.confirmationToken,
          ...(proposal.targetSlot ? { slot: proposal.targetSlot } : {}),
          ...(proposal.replacementComponentId ? { componentId: proposal.replacementComponentId } : {}),
        }),
      });
    },
    onSuccess: (nextBuild) => {
      if (activeBuild && activeBuild.id !== nextBuild.id) {
        setPreviousBuild(activeBuild);
      }
      setRecentBuilds([nextBuild]);
      setCanvasTab('active');
      showToast('Đã áp dụng đề xuất vào cấu hình hiện tại');
    },
    onError: (err) => {
      if (err instanceof ApiClientError && err.statusCode === 401) {
        setAuthModalOpen(true);
      }
      showToast(err instanceof ApiClientError ? err.message : 'Không thể áp dụng đề xuất này');
    },
  });

  // Trigger auto-solve if arrived from HomePage prompt or quick preset
  useEffect(() => {
    if (!configuratorPreset || lastAutoTokenRef.current === configuratorPreset.autoRunToken) {
      return;
    }
    lastAutoTokenRef.current = configuratorPreset.autoRunToken;
    setBudget(configuratorPreset.budget);
    setWorkloadId(configuratorPreset.workloadId);
    setObjectivePolicy(configuratorPreset.objectivePolicy);
    setUseIgpu(Boolean(configuratorPreset.useIgpu));
    setIncludeMonitor(Boolean(configuratorPreset.includeMonitor));
    setInterviewStep(3);

    if (configuratorPreset.promptText) {
      setMessages((prev) => [
        ...prev,
        {
          id: `u-preset-${Date.now()}`,
          role: 'user',
          text: configuratorPreset.promptText!,
        },
      ]);
    }
    generateMutation.mutate({
      message: configuratorPreset.promptText ?? '',
      requirementOverride: {
        budgetVnd: configuratorPreset.budget,
        workloadId: configuratorPreset.workloadId,
        objectivePolicy: configuratorPreset.objectivePolicy,
        useIgpu: Boolean(configuratorPreset.useIgpu),
        needsMonitor: Boolean(configuratorPreset.includeMonitor),
      },
    });
  }, [configuratorPreset]);

  const saveMutation = useMutation({
    mutationFn: (payload: { buildId: string; customName: string; notes?: string }) =>
      apiRequest(`/builds/${payload.buildId}/save`, {
        method: 'POST',
        body: JSON.stringify({
          customName: payload.customName.trim(),
          ...(payload.notes?.trim() ? { notes: payload.notes.trim() } : {}),
        }),
      }),
    onSuccess: (_res, vars) => {
      void queryClient.invalidateQueries({ queryKey: ['saved-builds'] });
      setJustSavedBuildId(vars.buildId);
      setSaveDialogOpen(false);
      setCustomBuildName('');
      setCustomBuildNotes('');
      showToast('Đã lưu cấu hình vào mục Đã lưu');
    },
    onError: (err) => {
      showToast(err instanceof ApiClientError ? err.message : 'Không thể lưu cấu hình');
    },
  });

  const exportCartMutation = useMutation({
    mutationFn: async (buildId: string) => {
      try {
        return await apiRequest(`/cart/from-build/${buildId}`, {
          method: 'POST',
          body: JSON.stringify({ acceptUpdatedPrices: false }),
        });
      } catch (err) {
        if (err instanceof ApiClientError && err.code === 'PRICE_CHANGED_RECONFIRM') {
          return apiRequest(`/cart/from-build/${buildId}`, {
            method: 'POST',
            body: JSON.stringify({ acceptUpdatedPrices: true }),
          });
        }
        throw err;
      }
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['cart'] });
      setActivePage('cart');
      showToast('Đã thêm trọn bộ cấu hình vào giỏ hàng');
    },
    onError: (err) => {
      showToast(err instanceof ApiClientError ? err.message : 'Không thể thêm vào giỏ hàng');
    },
  });

  function handleSendChat(rawMessage: string) {
    const text = rawMessage.trim();
    if (!text || generateMutation.isPending) return;
    setChatInput('');
    setMessages((prev) => [...prev, { id: `u-${Date.now()}`, role: 'user', text }]);
    generateMutation.mutate({ message: text });
  }

  function handleResetConversation() {
    setResetConfirmOpen(false);
    setSolveError(null);
    setPreviousBuild(null);
    setRecentBuilds([]);
    setServerQuestion(null);
    setInterviewStep(0);
    setBudget(25_000_000);
    setWorkloadId('gaming_2k_aaa');
    setObjectivePolicy('BEST_BALANCED');
    setUseIgpu(false);
    setIncludeMonitor(false);
    const nextConvId = crypto.randomUUID();
    setConversationId(nextConvId);
    setMessages([
      {
        id: `reset-${Date.now()}`,
        role: 'assistant',
        text: 'Đã làm mới cuộc trò chuyện. Bạn muốn build máy cho công việc gì và tầm ngân sách bao nhiêu?',
      },
    ]);
  }

  function handleApplyTradeoff(opt: TradeoffOptionDto) {
    const nextIgpu = opt.recommendedAction.useIgpu ?? useIgpu;
    const nextWorkload = nextIgpu ? 'office_igpu' : workloadId;
    const nextMonitor =
      opt.recommendedAction.includePeripherals !== undefined
        ? opt.recommendedAction.includePeripherals.includes('MONITOR')
        : includeMonitor;
    const nextBudget = opt.recommendedAction.updatedBudgetVnd ?? budget;

    setUseIgpu(nextIgpu);
    setWorkloadId(nextWorkload);
    setIncludeMonitor(nextMonitor);
    setBudget(nextBudget);

    setMessages((prev) => [
      ...prev,
      { id: `u-tr-${Date.now()}`, role: 'user', text: `Áp dụng phương án: ${opt.title}` },
    ]);

    generateMutation.mutate({
      message: `Áp dụng phương án ${opt.title}`,
      requirementOverride: {
        budgetVnd: nextBudget,
        workloadId: nextWorkload,
        objectivePolicy,
        useIgpu: nextIgpu,
        needsMonitor: nextMonitor,
      },
    });
  }

  const displayedBuild = canvasTab === 'previous' && previousBuild ? previousBuild : activeBuild;
  const coreSlots = displayedBuild?.slots.filter((s) => (s.tier ?? getSlotGroup(s.category)) === 'CORE') ?? [];
  const expansionSlots =
    displayedBuild?.slots.filter((s) => (s.tier ?? getSlotGroup(s.category)) === 'EXPANSION') ?? [];
  const peripheralSlots =
    displayedBuild?.slots.filter((s) => (s.tier ?? getSlotGroup(s.category)) === 'PERIPHERAL') ?? [];
  const metrics = displayedBuild?.scores.metrics;

  const verdictPros: string[] = [];
  const verdictCons: string[] = [];
  if (displayedBuild && metrics) {
    if (displayedBuild.useIgpu) {
      verdictPros.push('Tối ưu chi phí đầu tư ban đầu nhờ đồ họa tích hợp sẵn trên CPU, máy chạy mát và tiết kiệm điện.');
      verdictPros.push('Vận hành mượt các tác vụ văn phòng, học tập, lập trình web và mở nhiều tab trình duyệt.');
      verdictCons.push('Chưa phù hợp cho game 3D nặng hoặc dựng video 4K nhiều hiệu ứng — có thể nâng cấp gắn card rời sau.');
    } else {
      if (metrics.fps2k >= 75) {
        verdictPros.push(`Chơi mượt game 2K High (~${metrics.fps2k} FPS) và Esport 1080p (~${metrics.fps1080p} FPS).`);
      } else {
        verdictPros.push(`Chơi tốt các tựa game 1080p (~${metrics.fps1080p} FPS) và tác vụ đồ họa 2D/3D phổ thông.`);
      }
      if (metrics.render4kScore >= 72) {
        verdictPros.push(`Xử lý ổn định dự án dựng phim, đồ họa nặng (${metrics.render4kScore}/100 điểm).`);
      }
      if (metrics.noiseDb <= 35) {
        verdictPros.push(`Độ ồn tải thực tế thấp (~${metrics.noiseDb} dB), phù hợp đặt trong phòng làm việc yên tĩnh.`);
      }
      if (metrics.fps2k < 70) {
        verdictCons.push('Ở độ phân giải 2K Ultra với Ray Tracing nên bật DLSS/FSR để giữ khung hình ổn định.');
      }
      if (metrics.bottleneckSide !== 'BALANCED') {
        verdictCons.push(
          `Hệ thống hơi thiên nhẹ về ${metrics.bottleneckSide} (~${metrics.bottleneckPct}%), có thể nâng cấp về sau mà không cần đổi nền tảng.`,
        );
      } else {
        verdictCons.push('Khi cần xuất nhiều dự án 4K dài hoặc lưu trữ lớn có thể bổ sung thêm ổ cứng HDD / thanh RAM.');
      }
    }
  }

  return (
    <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-[minmax(340px,0.62fr)_minmax(0,1fr)]">
      {/* LEFT COLUMN (~38%): Borderless Open Chat Pane (.gpt-pane) */}
      <section
        aria-label="Trợ lý AI cấu hình"
        className="flex flex-col overflow-hidden bg-transparent lg:h-[740px]"
      >
        {/* Hairline Chat Header */}
        <div className="flex flex-none items-center justify-between gap-2.5 border-b border-border/70 pt-1 pb-2.5">
          <div>
            <h1 className="m-0 text-[16px] font-semibold tracking-tight text-foreground">
              Tư vấn cấu hình PC
            </h1>
            <p className="m-0 mt-0.5 text-[12px] text-muted-foreground">
              Chọn nhanh tiêu chí hoặc trò chuyện tự nhiên
            </p>
          </div>
          <button
            type="button"
            onClick={() => setResetConfirmOpen(true)}
            title="Tạo cuộc hội thoại mới"
            aria-label="Tạo cuộc hội thoại mới"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-input bg-transparent text-muted-foreground transition-colors hover:border-primary hover:bg-secondary hover:text-foreground"
          >
            <RotateCcw size={13} aria-hidden="true" />
          </button>
        </div>

        {/* Single-Row Scrollable Flat Constraint Pills (.gpt-constraints) */}
        <div className="no-scrollbar flex flex-none items-center gap-1.5 overflow-x-auto py-2 text-[11.5px]">
          <span className="inline-flex h-6 shrink-0 items-center rounded-[6px] bg-secondary px-2.5 font-medium text-[var(--fg-2)]">
            {WORKLOAD_LABELS[workloadId] ?? workloadId}
          </span>
          <span className="mono inline-flex h-6 shrink-0 items-center rounded-[6px] bg-secondary px-2.5 font-semibold text-[var(--accent-text)]">
            {Math.round(budget / 1_000_000)} triệu
          </span>
          <span className="inline-flex h-6 shrink-0 items-center rounded-[6px] bg-secondary px-2.5 text-[var(--fg-2)]">
            {OBJECTIVE_LABELS[objectivePolicy]}
          </span>
          {includeMonitor && (
            <span className="inline-flex h-6 shrink-0 items-center gap-1.5 rounded-[6px] bg-[var(--accent-soft)] px-2.5 font-medium text-[var(--accent-text)]">
              <span>Kèm màn hình</span>
              <button
                type="button"
                aria-label="Bỏ chọn kèm màn hình"
                onClick={() => {
                  if (activeBuild) {
                    setChipRemoveConfirm('monitor');
                  } else {
                    setIncludeMonitor(false);
                  }
                }}
                className="border-0 bg-transparent p-0 text-current opacity-70 hover:text-[var(--err)] hover:opacity-100"
              >
                <X size={11} />
              </button>
            </span>
          )}
          {useIgpu && (
            <span className="inline-flex h-6 shrink-0 items-center gap-1.5 rounded-[6px] bg-[var(--accent-soft)] px-2.5 font-medium text-[var(--accent-text)]">
              <span>Dùng iGPU</span>
              <button
                type="button"
                aria-label="Bỏ chọn iGPU"
                onClick={() => {
                  if (activeBuild) {
                    setChipRemoveConfirm('igpu');
                  } else {
                    const nextWl = workloadId === 'office_igpu' ? 'gaming_2k_aaa' : workloadId;
                    setUseIgpu(false);
                    setWorkloadId(nextWl);
                  }
                }}
                className="border-0 bg-transparent p-0 text-current opacity-70 hover:text-[var(--err)] hover:opacity-100"
              >
                <X size={11} />
              </button>
            </span>
          )}
        </div>

        {/* Open Message Feed (.gpt-feed) */}
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto py-3 pr-2">
          {messages.map((msg) =>
            msg.role === 'user' ? (
              <div
                key={msg.id}
                className="max-w-[85%] self-end rounded-[10px_10px_2px_10px] bg-secondary px-3.5 py-2 text-[13px] leading-relaxed text-foreground"
              >
                {msg.text}
              </div>
            ) : (
              <div key={msg.id} className="flex items-start gap-2.5">
                <div className="mt-0.5 grid h-[26px] w-[26px] shrink-0 place-items-center rounded-full border border-input bg-secondary text-[9.5px] font-bold text-foreground">
                  SPC
                </div>
                <div className="flex min-w-0 flex-1 flex-col gap-2">
                  <div className="text-[13px] leading-relaxed text-[var(--fg-2)]">{msg.text}</div>
                  {msg.summary && (
                    <div className="rounded-r-lg border-l-2 border-primary bg-card px-3 py-2 text-[12px]">
                      <div className="font-semibold text-foreground">{msg.summary.title}</div>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-[11.5px]">
                        <span className="mono font-semibold text-[var(--accent-text)]">
                          {formatVnd(msg.summary.priceVnd)}
                        </span>
                        {msg.summary.deltaVnd !== undefined && msg.summary.deltaVnd !== 0 && (
                          <span className="mono text-muted-foreground">
                            ({msg.summary.deltaVnd > 0 ? '+' : ''}
                            {formatVnd(msg.summary.deltaVnd)})
                          </span>
                        )}
                        <span className="ml-auto inline-flex items-center gap-1 text-[var(--ok)]">
                          <CheckCircle2 size={11} />
                          <span>Tương thích 100%</span>
                        </span>
                      </div>
                    </div>
                  )}
                  {msg.proposals && msg.proposals.length > 0 && (
                    <div className="flex flex-col gap-2">
                      {msg.proposals.map((prop, idx) => (
                        <div
                          key={`${msg.id}-p-${idx}`}
                          className="rounded-lg border border-border bg-card p-2.5 text-[12px]"
                        >
                          <div className="font-semibold text-foreground">{prop.title}</div>
                          <div className="mt-0.5 text-[11.5px] text-muted-foreground">{prop.summary}</div>
                          <div className="mt-2 flex items-center justify-between gap-2">
                            <span className="mono text-[11.5px] font-semibold text-[var(--accent-text)]">
                              {prop.priceDeltaVnd >= 0 ? '+' : ''}
                              {formatVnd(prop.priceDeltaVnd)}
                            </span>
                            <Button
                              type="button"
                              size="sm"
                              disabled={applyProposalMutation.isPending}
                              onClick={() => {
                                if (!user) {
                                  setAuthModalOpen(true);
                                  showToast('Vui lòng đăng nhập để xác nhận áp dụng thay đổi');
                                  return;
                                }
                                applyProposalMutation.mutate(prop);
                              }}
                              className="h-7 px-2.5 text-[11px]"
                            >
                              Xác nhận áp dụng
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ),
          )}

          {/* Interactive 1-Tap Interview Card (max 3 steps + Skip, backed by /api/assistant/chat) */}
          {interviewStep < 3 && (
            <div className="ml-9 rounded-xl bg-card p-3.5">
              <div className="mb-2.5 flex items-center justify-between text-[11.5px]">
                <span className="font-semibold text-[var(--accent-text)]">
                  Bước {serverQuestion?.stepNumber ?? interviewStep + 1}/{serverQuestion?.maxSteps ?? 3} · Chốt nhanh nhu cầu
                </span>
                <button
                  type="button"
                  disabled={generateMutation.isPending}
                  onClick={() => {
                    setInterviewStep(3);
                    generateMutation.mutate({ skipInterview: true });
                  }}
                  className="border-0 bg-transparent p-0 text-[11.5px] font-medium text-muted-foreground underline hover:text-foreground"
                >
                  Bỏ qua &amp; tạo ngay
                </button>
              </div>

              {interviewStep === 0 && (
                <div>
                  <div className="mb-2 text-[12.5px] font-medium text-foreground">
                    Bạn dùng bộ máy này cho mục đích chính nào?
                  </div>
                  <div className="grid grid-cols-1 gap-1.5">
                    {(workloadsQuery.data?.items ?? [
                      { id: 'gaming_2k_aaa', name: 'Gaming 2K AAA', description: 'Ưu tiên card đồ họa mạnh' },
                      { id: 'gaming_1080p', name: 'Gaming Full HD 1080p', description: 'Tối ưu FPS/giá' },
                      { id: 'video_editing_4k', name: 'Đồ họa & Dựng phim 4K', description: 'CPU đa nhân + RAM 32GB' },
                      { id: 'office_igpu', name: 'Văn phòng & Học tập (iGPU)', description: 'Tiết kiệm chi phí, không cần card rời' },
                    ]).map((w) => (
                      <button
                        key={w.id}
                        type="button"
                        disabled={generateMutation.isPending}
                        onClick={() => {
                          setWorkloadId(w.id);
                          setUseIgpu(w.id === 'office_igpu');
                          setInterviewStep(1);
                          generateMutation.mutate({
                            interviewAnswer: {
                              questionId: 'workload',
                              workloadId: w.id,
                              useIgpu: w.id === 'office_igpu',
                            },
                          });
                        }}
                        className="rounded-lg border border-border bg-secondary/45 px-3 py-2 text-left transition-colors hover:border-primary hover:bg-secondary"
                      >
                        <div className="text-[12.5px] font-semibold text-foreground">{w.name}</div>
                        <div className="text-[11px] text-muted-foreground">{w.description}</div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {interviewStep === 1 && (
                <div>
                  <div className="mb-2 text-[12.5px] font-medium text-foreground">
                    Mức ngân sách dự kiến của bạn là bao nhiêu?
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {[15, 22, 28, 35].map((tr) => (
                      <button
                        key={tr}
                        type="button"
                        disabled={generateMutation.isPending}
                        onClick={() => {
                          setBudget(tr * 1_000_000);
                          setInterviewStep(2);
                          generateMutation.mutate({
                            interviewAnswer: {
                              questionId: 'budget',
                              budgetVnd: tr * 1_000_000,
                            },
                          });
                        }}
                        className="mono rounded-lg border border-border bg-secondary/45 px-3 py-2 text-center text-[12.5px] font-semibold text-foreground transition-colors hover:border-primary hover:text-[var(--accent-text)]"
                      >
                        Khoảng {tr} triệu
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {interviewStep === 2 && (
                <div>
                  <div className="mb-2 text-[12.5px] font-medium text-foreground">
                    Ngân sách trên có cần tính kèm Màn hình không?
                  </div>
                  <div className="grid grid-cols-1 gap-1.5">
                    <button
                      type="button"
                      disabled={generateMutation.isPending}
                      onClick={() => {
                        setIncludeMonitor(false);
                        setInterviewStep(3);
                        generateMutation.mutate({
                          interviewAnswer: {
                            questionId: 'monitor',
                            needsMonitor: false,
                          },
                        });
                      }}
                      className="rounded-lg border border-border bg-secondary/45 px-3 py-2 text-left text-[12.5px] font-semibold text-foreground transition-colors hover:border-primary"
                    >
                      Chỉ thùng PC (dồn 100% ngân sách cho hiệu năng)
                    </button>
                    <button
                      type="button"
                      disabled={generateMutation.isPending}
                      onClick={() => {
                        setIncludeMonitor(true);
                        setInterviewStep(3);
                        generateMutation.mutate({
                          interviewAnswer: {
                            questionId: 'monitor',
                            needsMonitor: true,
                          },
                        });
                      }}
                      className="rounded-lg border border-border bg-secondary/45 px-3 py-2 text-left text-[12.5px] font-semibold text-foreground transition-colors hover:border-primary"
                    >
                      Trọn bộ Thùng PC + Màn hình phù hợp tác vụ
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {generateMutation.isPending && (
            <div className="ml-9 rounded-lg bg-card px-3.5 py-2.5 text-[12.5px] text-muted-foreground">
              Đang tìm kiếm và tối ưu cấu hình tốt nhất từ kho...
            </div>
          )}
        </div>

        {/* Quick Refine Chips + Pill Composer (.adv-chips + .cp-box) */}
        <div className="flex-none pt-1">
          <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto py-1.5">
            {[
              budget > 14_000_000 ? 'Hạ ngân sách 3 triệu' : 'Tăng ngân sách 5 triệu',
              includeMonitor ? 'Bỏ màn hình, chỉ lấy thùng PC' : 'Kèm màn hình 2K chuẩn màu',
              useIgpu ? 'Gắn thêm card đồ họa rời' : 'Chuyển dùng đồ họa tích hợp',
              objectivePolicy === 'MIN_NOISE' ? 'Ưu tiên hiệu năng tối đa' : 'Ưu tiên máy chạy êm ái',
            ].map((chip) => (
              <button
                key={chip}
                type="button"
                disabled={generateMutation.isPending}
                onClick={() => handleSendChat(chip)}
                className="h-7 shrink-0 rounded-full border border-input bg-transparent px-2.5 text-[11.5px] font-medium text-[var(--fg-2)] transition-colors hover:border-primary hover:bg-secondary hover:text-foreground"
              >
                {chip}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSendChat(chatInput);
            }}
            className="mt-1 flex items-center gap-2.5 rounded-full border border-input bg-card p-1.5 pl-4 transition-colors focus-within:border-primary"
          >
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Nhắn yêu cầu tự nhiên (VD: Tăng lên 30tr, thêm màn 2K)..."
              aria-label="Nhập yêu cầu tư vấn cấu hình"
              className="h-8 flex-1 border-0 bg-transparent text-[13px] text-foreground placeholder:text-muted-foreground focus:outline-none"
            />
            <button
              type="submit"
              disabled={!chatInput.trim() || generateMutation.isPending}
              aria-label="Gửi yêu cầu"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground transition-opacity disabled:opacity-40"
            >
              <ArrowUp size={15} aria-hidden="true" />
            </button>
          </form>
        </div>
      </section>

      {/* RIGHT COLUMN (~62%): Quiet Borderless Surface Sheet (.canvas-pane) */}
      <section className="flex flex-col overflow-hidden rounded-[14px] bg-card lg:h-[740px]">
        {/* Top Switch Bar (.canvas-switch-bar) */}
        <div className="flex flex-none flex-wrap items-center justify-between gap-2 border-b border-border/60 px-[18px] py-3">
          <div className="inline-flex gap-0.5 rounded-[8px] border border-border bg-secondary p-[3px]">
            <button
              type="button"
              onClick={() => setCanvasTab('active')}
              className={`h-[30px] rounded-[6px] px-3 text-[12.5px] transition-all ${
                canvasTab === 'active'
                  ? 'bg-card font-semibold text-foreground shadow-[var(--shadow-sm)]'
                  : 'font-medium text-muted-foreground hover:text-foreground'
              }`}
            >
              Cấu hình hiện tại
            </button>
            <button
              type="button"
              disabled={!previousBuild}
              onClick={() => setCanvasTab('previous')}
              className={`h-[30px] rounded-[6px] px-3 text-[12.5px] transition-all disabled:cursor-not-allowed disabled:opacity-45 ${
                canvasTab === 'previous'
                  ? 'bg-card font-semibold text-foreground shadow-[var(--shadow-sm)]'
                  : 'font-medium text-muted-foreground hover:text-foreground'
              }`}
            >
              {previousBuild ? 'Bản tạm trước đó' : 'Bản tạm trước đó (Trống)'}
            </button>
          </div>

          <div className="flex items-center gap-2">
            {canvasTab === 'previous' && previousBuild && (
              <button
                type="button"
                onClick={() => {
                  setRecentBuilds([previousBuild, ...recentBuilds.filter((b) => b.id !== previousBuild.id)]);
                  setActiveBuild(previousBuild.id);
                  setCanvasTab('active');
                  showToast('Đã khôi phục cấu hình tạm trước đó');
                }}
                className="h-[30px] rounded-[6px] border border-input bg-secondary px-2.5 text-[12px] font-medium text-foreground transition-colors hover:border-primary"
              >
                Khôi phục bản này
              </button>
            )}
            {displayedBuild && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--ok-soft)] px-2.5 py-0.5 text-[11.5px] font-medium text-[var(--ok)]">
                <CheckCircle2 size={12} />
                <span>Tương thích 100%</span>
              </span>
            )}
          </div>
        </div>

        {/* Scrollable Canvas Body (.canvas-body) */}
        <div className="min-h-0 flex-1 overflow-y-auto px-[18px] py-4">
          {/* Trade-off 3-Option Card when budget is exceeded */}
          {solveError && (
            <div className="mb-4 rounded-xl border border-[var(--warn)]/45 bg-[var(--warn-soft)]/40 p-4">
              <div className="flex items-start gap-2.5">
                <AlertTriangle size={17} className="mt-0.5 shrink-0 text-[var(--warn)]" />
                <div className="flex-1">
                  <h2 className="m-0 text-[13.5px] font-semibold text-foreground">
                    Ngân sách hiện tại chưa đủ cho cấu hình tối thiểu
                  </h2>
                  <p className="mt-1 mb-0 text-[12px] text-muted-foreground">{solveError.message}</p>
                </div>
              </div>

              {solveError.tradeoffOptions && solveError.tradeoffOptions.length > 0 && (
                <div className="mt-3.5 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  {solveError.tradeoffOptions.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={generateMutation.isPending}
                      onClick={() => handleApplyTradeoff(opt)}
                      className="flex flex-col justify-between rounded-xl border border-border bg-card p-3 text-left transition-colors hover:border-primary"
                    >
                      <div>
                        <div className="text-[12.5px] font-semibold text-foreground">{opt.title}</div>
                        <p className="mt-1 mb-2 text-[11.5px] leading-relaxed text-muted-foreground">
                          {opt.description}
                        </p>
                      </div>
                      <div className="mono text-[12px] font-semibold text-[var(--accent-text)]">
                        Dự kiến: {formatVnd(opt.estimatedPriceVnd)}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {!displayedBuild ? (
            <div className="flex h-full flex-col items-center justify-center py-8 text-center">
              <div className="mb-3 inline-flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-text)]">
                <Sparkles size={20} />
              </div>
              <h2 className="m-0 text-[16px] font-semibold text-foreground">
                Bản nháp cấu hình theo nhu cầu của bạn
              </h2>
              <p className="mx-auto mt-1.5 mb-5 max-w-md text-[13px] text-muted-foreground">
                Hoàn tất chọn nhanh ở cột bên trái hoặc bấm nút bên dưới để hệ thống tìm bộ máy tối ưu nhất ngay bây giờ.
              </p>
              <div className="mx-auto mb-5 grid w-full max-w-md grid-cols-3 gap-2 text-left text-xs">
                <div className="rounded-lg bg-secondary p-3">
                  <div className="text-[10.5px] text-muted-foreground">Mục đích</div>
                  <div className="mt-0.5 font-semibold text-foreground">
                    {WORKLOAD_LABELS[workloadId] ?? workloadId}
                  </div>
                </div>
                <div className="rounded-lg bg-secondary p-3">
                  <div className="text-[10.5px] text-muted-foreground">Ngân sách</div>
                  <div className="mono mt-0.5 font-semibold text-[var(--accent-text)]">
                    {formatVnd(budget)}
                  </div>
                </div>
                <div className="rounded-lg bg-secondary p-3">
                  <div className="text-[10.5px] text-muted-foreground">Màn hình</div>
                  <div className="mt-0.5 font-semibold text-foreground">
                    {includeMonitor ? 'Kèm màn hình' : 'Chỉ thùng PC'}
                  </div>
                </div>
              </div>
              <Button
                type="button"
                disabled={generateMutation.isPending}
                onClick={() => {
                  setInterviewStep(3);
                  generateMutation.mutate({
                    skipInterview: true,
                    requirementOverride: {
                      budgetVnd: budget,
                      workloadId,
                      objectivePolicy,
                      useIgpu,
                      needsMonitor: includeMonitor,
                    },
                  });
                }}
              >
                Tìm cấu hình tối ưu ngay
              </Button>
            </div>
          ) : (
            <div>
              {/* Build Header + Price + Compact .canvas-actions Bar */}
              <div className="mb-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="m-0 text-[17px] font-semibold tracking-tight text-foreground">
                      {WORKLOAD_LABELS[displayedBuild.workloadId] ?? displayedBuild.workloadId}
                    </h2>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-[12px] text-muted-foreground">
                      <span>{OBJECTIVE_LABELS[displayedBuild.objectivePolicy]}</span>
                      {metrics && (
                        <>
                          <span>·</span>
                          <span className="mono">
                            Tải thực tế {Math.round(metrics.estimatedWatts)}W · Độ ồn ~{Math.round(metrics.noiseDb)} dB
                          </span>
                        </>
                      )}
                      {displayedBuild.useIgpu && (
                        <span className="inline-flex items-center gap-1 rounded-[6px] bg-secondary px-2 py-0.5 text-[11px] font-medium text-foreground">
                          <Cpu size={11} />
                          <span>Đồ họa tích hợp</span>
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="text-right">
                    <div className="mono text-[22px] font-bold tracking-tight text-[var(--accent-text)]">
                      {formatVnd(displayedBuild.totalPriceVnd)}
                    </div>
                    {(displayedBuild.peripheralsTotalPriceVnd ?? 0) > 0 && (
                      <div className="mono text-[11px] text-muted-foreground">
                        Thùng PC {formatVnd(displayedBuild.pcTotalPriceVnd ?? 0)} · Ngoại vi{' '}
                        {formatVnd(displayedBuild.peripheralsTotalPriceVnd ?? 0)}
                      </div>
                    )}
                  </div>
                </div>

                {/* Compact .canvas-actions Right Below Price (Single Best Build — 1 Active + 1 Previous) */}
                <div className="mt-2.5 flex flex-wrap items-center justify-end gap-1.5 border-t border-border/60 pt-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      if (!user) {
                        setAuthModalOpen(true);
                        return;
                      }
                      setCustomBuildName(
                        `${WORKLOAD_LABELS[displayedBuild.workloadId] ?? 'PC'} ${Math.round(displayedBuild.totalPriceVnd / 1_000_000)}tr`,
                      );
                      setSaveDialogOpen(true);
                    }}
                    className="inline-flex h-[30px] items-center gap-1.5 rounded-[7px] border border-border bg-secondary px-2.5 text-[12px] font-medium text-foreground transition-colors hover:border-primary"
                  >
                    {justSavedBuildId === displayedBuild.id ? (
                      <BookmarkCheck size={13} className="text-[var(--ok)]" />
                    ) : (
                      <BookmarkPlus size={13} />
                    )}
                    <span>{justSavedBuildId === displayedBuild.id ? 'Đã lưu' : 'Lưu cấu hình'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => cloneBuildToWorkbench(displayedBuild, allPartsQuery.data?.items ?? [])}
                    className="inline-flex h-[30px] items-center gap-1.5 rounded-[7px] border border-border bg-secondary px-2.5 text-[12px] font-medium text-foreground transition-colors hover:border-primary"
                  >
                    <Wrench size={13} aria-hidden="true" />
                    <span>Sửa ở Tự lắp</span>
                  </button>

                  <button
                    type="button"
                    disabled={exportCartMutation.isPending}
                    onClick={() => exportCartMutation.mutate(displayedBuild.id)}
                    className="inline-flex h-[30px] items-center gap-1.5 rounded-[7px] bg-primary px-3 text-[12px] font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
                  >
                    <ShoppingBag size={13} aria-hidden="true" />
                    <span>Thêm vào giỏ</span>
                  </button>
                </div>
              </div>

              {/* Clean Hairline Spec List (.spec-list) */}
              <div className="border-t border-border">
                {coreSlots.map((slot) => (
                  <div
                    key={`${slot.category}-${slot.componentId}`}
                    className="grid grid-cols-[88px_minmax(0,1fr)_auto] items-center gap-3 border-b border-border/70 py-2 text-[13px] last:border-b-0"
                  >
                    <span className="text-[11.5px] font-semibold uppercase tracking-wide text-muted-foreground">
                      {CATEGORY_SHORT[slot.category]}
                    </span>
                    <div className="flex min-w-0 items-center gap-2.5">
                      <PartThumbSm category={slot.category} imageUrl={slot.imageUrl} alt={slot.name} />
                      <div className="min-w-0">
                        <div className="truncate font-medium text-foreground">{slot.name}</div>
                        <div className="truncate text-[11px] text-muted-foreground">
                          {slot.specSummary}
                        </div>
                      </div>
                    </div>
                    <span className="mono shrink-0 text-[12.5px] font-medium text-foreground">
                      {formatVnd(slot.priceVnd)}
                    </span>
                  </div>
                ))}
                {displayedBuild.useIgpu && (
                  <div className="grid grid-cols-[88px_minmax(0,1fr)_auto] items-center gap-3 border-t border-border/70 py-2 text-[13px]">
                    <span className="text-[11.5px] font-semibold uppercase tracking-wide text-muted-foreground">
                      GPU
                    </span>
                    <div className="min-w-0">
                      <div className="font-medium text-foreground">Đồ họa tích hợp sẵn trên CPU</div>
                      <div className="text-[11px] text-muted-foreground">
                        Tiết kiệm chi phí, sẵn khe PCIe nâng cấp card rời bất kỳ lúc nào
                      </div>
                    </div>
                    <span className="mono shrink-0 text-[12.5px] font-medium text-[var(--ok)]">0 ₫</span>
                  </div>
                )}
              </div>

              {/* Parallel 2-Column Read-Only Hairline Split (.cfg-extra-split) */}
              <div className="mt-2 grid grid-cols-1 gap-3 border-t border-border pt-3 sm:grid-cols-2">
                <div className="flex min-w-0 flex-col gap-1.5">
                  <div className="text-[11px] font-semibold uppercase tracking-[0.03em] text-muted-foreground">
                    Mở rộng nội bộ ({expansionSlots.length})
                  </div>
                  {expansionSlots.length === 0 ? (
                    <div className="text-[12px] italic text-muted-foreground">
                      Chưa gắn thêm ổ cứng HDD / quạt case / card mở rộng.
                    </div>
                  ) : (
                    expansionSlots.map((s) => (
                      <div
                        key={s.componentId}
                        className="flex items-center justify-between gap-2 border-b border-border/50 py-1 text-[12px] last:border-b-0"
                      >
                        <span className="truncate text-foreground">
                          {s.name} {(s.quantity ?? 1) > 1 ? `×${s.quantity}` : ''}
                        </span>
                        <span className="mono shrink-0 text-muted-foreground">
                          {formatVnd(s.priceVnd * (s.quantity ?? 1))}
                        </span>
                      </div>
                    ))
                  )}
                </div>

                <div className="flex min-w-0 flex-col gap-1.5 sm:border-l sm:border-border/60 sm:pl-3">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.03em] text-muted-foreground">
                    <Monitor size={12} />
                    <span>Màn hình &amp; Ngoại vi ({peripheralSlots.length})</span>
                  </div>
                  {peripheralSlots.length === 0 ? (
                    <div className="text-[12px] italic text-muted-foreground">
                      Chưa kèm màn hình — nhắn &quot;Kèm màn hình 2K&quot; ở cột trái để bổ sung.
                    </div>
                  ) : (
                    peripheralSlots.map((s) => (
                      <div
                        key={s.componentId}
                        className="flex items-center justify-between gap-2 border-b border-border/50 py-1 text-[12px] last:border-b-0"
                      >
                        <span className="truncate font-medium text-foreground">{s.name}</span>
                        <span className="mono shrink-0 text-foreground">{formatVnd(s.priceVnd)}</span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="mt-2 border-t border-dashed border-border/60 pt-1.5 text-[11px] text-muted-foreground">
                Bản xem chỉ đọc — muốn đổi từng linh kiện hoặc gắn thêm mở rộng, bấm &quot;Sửa ở Tự lắp&quot;.
              </div>

              {/* Monochrome 3-Layer Objective Benchmark (.bench-list) + Stacked Pros/Cons (.pros-cons-stack) */}
              {metrics && (
                <div className="mt-4 border-t border-border pt-4">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[12.5px] font-semibold text-foreground">
                      Hiệu năng ước lượng theo tác vụ
                    </span>
                    <span className="mono text-[11.5px] text-muted-foreground">
                      {metrics.bottleneckSide === 'BALANCED'
                        ? 'CPU & GPU cân bằng tốt'
                        : `Thiên nhẹ ${metrics.bottleneckSide} (${metrics.bottleneckPct}%)`}
                    </span>
                  </div>

                  <div className="flex flex-col gap-2.5">
                    {[
                      {
                        label: 'Esport / Game 1080p',
                        value: `~${metrics.fps1080p} FPS`,
                        pct: Math.min(100, Math.round((metrics.fps1080p / 240) * 100)),
                      },
                      {
                        label: 'Game AAA 2K High',
                        value: `~${metrics.fps2k} FPS`,
                        pct: Math.min(100, Math.round((metrics.fps2k / 160) * 100)),
                      },
                      {
                        label: 'Đồ họa / Render 4K',
                        value: `${metrics.render4kScore}/100`,
                        pct: metrics.render4kScore,
                      },
                    ].map((bar) => (
                      <div key={bar.label}>
                        <div className="mb-1 flex items-baseline justify-between text-[12.5px]">
                          <span className="text-[var(--fg-2)]">{bar.label}</span>
                          <span className="mono font-semibold text-foreground">{bar.value}</span>
                        </div>
                        <div className="h-[7px] w-full overflow-hidden rounded-full bg-secondary">
                          <div
                            className="h-full rounded-full bg-[var(--fg-2)] transition-all duration-300"
                            style={{ width: `${bar.pct}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Stacked Pros / Cons Verdict (.pros-cons-stack) */}
                  <div className="mt-4 flex flex-col gap-3 border-t border-border pt-3.5">
                    <div>
                      <div className="text-[11.5px] font-semibold uppercase tracking-wide text-[var(--ok)]">
                        Đáp ứng tốt cho
                      </div>
                      <ul className="mt-1.5 mb-0 flex list-none flex-col gap-1 p-0 text-[12.5px] leading-snug text-[var(--fg-2)]">
                        {verdictPros.map((pro, i) => (
                          <li key={i} className="flex items-start gap-2">
                            <span className="mt-0.5 text-[var(--ok)]">✓</span>
                            <span>{pro}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="border-t border-border/70 pt-2.5">
                      <div className="text-[11.5px] font-semibold uppercase tracking-wide text-[var(--warn)]">
                        Giới hạn kỹ thuật
                      </div>
                      <ul className="mt-1.5 mb-0 flex list-none flex-col gap-1 p-0 text-[12.5px] leading-snug text-[var(--fg-2)]">
                        {verdictCons.map((con, i) => (
                          <li key={i} className="flex items-start gap-2">
                            <span className="mt-0.5 text-[var(--warn)]">•</span>
                            <span>{con}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Centered Save Build Dialog */}
      <Dialog open={saveDialogOpen} onOpenChange={setSaveDialogOpen}>
        <DialogContent className="border-border bg-card text-card-foreground sm:max-w-[440px]">
          <DialogHeader>
            <DialogTitle>Lưu cấu hình cá nhân</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Lưu lại bộ cấu hình này để so sánh song song hoặc kiểm tra giá kho bất cứ lúc nào.
            </DialogDescription>
          </DialogHeader>
          <div className="mt-2 flex flex-col gap-3">
            <div>
              <label className="field-label" htmlFor="cfg-save-name">
                Tên cấu hình
              </label>
              <Input
                id="cfg-save-name"
                value={customBuildName}
                onChange={(e) => setCustomBuildName(e.target.value)}
                placeholder="VD: Bộ PC 2K phòng làm việc"
                className="bg-background"
              />
            </div>
            <div>
              <label className="field-label" htmlFor="cfg-save-notes">
                Ghi chú (tùy chọn)
              </label>
              <Input
                id="cfg-save-notes"
                value={customBuildNotes}
                onChange={(e) => setCustomBuildNotes(e.target.value)}
                placeholder="VD: Ưu tiên chạy êm, nâng RAM sau"
                className="bg-background"
              />
            </div>
          </div>
          <DialogFooter className="mt-2 gap-2">
            <Button type="button" variant="outline" onClick={() => setSaveDialogOpen(false)}>
              Hủy
            </Button>
            <Button
              type="button"
              disabled={!displayedBuild || customBuildName.trim().length < 2 || saveMutation.isPending}
              onClick={() => {
                if (!displayedBuild) return;
                saveMutation.mutate({
                  buildId: displayedBuild.id,
                  customName: customBuildName,
                  notes: customBuildNotes,
                });
              }}
            >
              {saveMutation.isPending ? 'Đang lưu...' : 'Xác nhận lưu'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirm Remove Constraint Chip AlertDialog (BR-010) */}
      <Dialog
        open={Boolean(chipRemoveConfirm)}
        onOpenChange={(open) => !open && setChipRemoveConfirm(null)}
      >
        <DialogContent
          role="alertdialog"
          className="border-border bg-card text-card-foreground sm:max-w-[420px]"
        >
          <DialogHeader>
            <DialogTitle>
              {chipRemoveConfirm === 'monitor'
                ? 'Gỡ ràng buộc Kèm màn hình?'
                : 'Tắt chế độ Đồ họa tích hợp?'}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              {chipRemoveConfirm === 'monitor'
                ? 'Hệ thống sẽ tính lại cấu hình mới và dồn toàn bộ ngân sách cho thùng PC.'
                : 'Hệ thống sẽ tính lại cấu hình mới và bổ sung card đồ họa rời phù hợp với ngân sách.'}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="mt-2 gap-2">
            <Button type="button" variant="outline" onClick={() => setChipRemoveConfirm(null)}>
              Quay lại
            </Button>
            <Button
              type="button"
              onClick={() => {
                if (chipRemoveConfirm === 'monitor') {
                  setIncludeMonitor(false);
                  generateMutation.mutate({
                    requirementOverride: {
                      budgetVnd: budget,
                      workloadId,
                      objectivePolicy,
                      useIgpu,
                      needsMonitor: false,
                    },
                    userSummary: 'Đã gỡ màn hình và dồn toàn bộ ngân sách cho thùng PC.',
                  });
                } else if (chipRemoveConfirm === 'igpu') {
                  const nextWl = workloadId === 'office_igpu' ? 'gaming_2k_aaa' : workloadId;
                  setUseIgpu(false);
                  setWorkloadId(nextWl);
                  generateMutation.mutate({
                    requirementOverride: {
                      budgetVnd: budget,
                      workloadId: nextWl,
                      objectivePolicy,
                      useIgpu: false,
                      needsMonitor: includeMonitor,
                    },
                    userSummary: 'Đã tắt chế độ đồ họa tích hợp và bổ sung card đồ họa rời tối ưu theo ngân sách.',
                  });
                }
                setChipRemoveConfirm(null);
              }}
            >
              Xác nhận cập nhật
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirm Reset Conversation AlertDialog */}
      <Dialog open={resetConfirmOpen} onOpenChange={setResetConfirmOpen}>
        <DialogContent
          role="alertdialog"
          className="border-border bg-card text-card-foreground sm:max-w-[420px]"
        >
          <DialogHeader>
            <DialogTitle>Tạo cuộc hội thoại mới?</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Lịch sử trò chuyện và cấu hình nháp hiện tại sẽ được làm mới (các cấu hình bạn đã bấm Lưu vẫn được giữ nguyên).
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="mt-2 gap-2">
            <Button type="button" variant="outline" onClick={() => setResetConfirmOpen(false)}>
              Quay lại
            </Button>
            <Button type="button" variant="destructive" onClick={handleResetConversation}>
              Làm mới hội thoại
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
