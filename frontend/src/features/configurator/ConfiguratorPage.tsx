import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowUp,
  BookmarkCheck,
  BookmarkPlus,
  CheckCircle2,
  Cpu,
  Monitor,
  Printer,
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
  ComponentCategory,
  ComponentItem,
  ExpansionComponentCategory,
  GroundedBuildReview,
  InterviewQuestionView,
  ObjectivePolicy,
  PeripheralComponentCategory,
  ProposedChangeCard,
  RequirementOverrideView,
  SalesAdvisoryView,
  SuggestedActionView,
  SurplusAdviceView,
  WorkloadItem,
} from '../../lib/types';
import { useAppStore } from '../../stores/app-store';
import { PartThumbSm } from '../../components/ProductThumb';
import { ALLOCATION_META, BudgetAllocationStrip } from '../../components/BudgetAllocationStrip';
import {
  PrintableDocumentDialog,
  type PrintableDocumentPayload,
} from '../../components/PrintableDocumentDialog';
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

interface DraftMetaSnapshot {
  build: BuildSnapshot;
  budget: number;
  workloadId: string;
  objectivePolicy: ObjectivePolicy;
  useIgpu: boolean;
  includeMonitor: boolean;
  includeAddons: ExpansionComponentCategory[];
  includePeripherals: PeripheralComponentCategory[];
  suggestedActions: SuggestedActionView[];
  surplusAdvice: SurplusAdviceView | null;
  advisoryNotes: string[];
}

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

const OBJECTIVE_SHORT_LABELS: Record<ObjectivePolicy, string> = {
  BEST_BALANCED: 'Cân bằng',
  BEST_PERFORMANCE: 'Hiệu năng tối đa',
  BEST_VALUE: 'Hiệu năng / giá',
  MIN_NOISE: 'Vận hành êm ái',
  MAX_UPGRADEABILITY: 'Dễ nâng cấp',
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
  const [includeAddons, setIncludeAddons] = useState<ExpansionComponentCategory[]>([]);
  const [includePeripherals, setIncludePeripherals] = useState<PeripheralComponentCategory[]>([]);
  const [suggestedActions, setSuggestedActions] = useState<SuggestedActionView[]>([]);

  // Interview step (0..2 = asking, 3 = solved/ready)
  const [interviewStep, setInterviewStep] = useState<number>(recentBuilds.length > 0 ? 3 : 0);
  const [serverQuestion, setServerQuestion] = useState<InterviewQuestionView | null>(null);
  const [canvasTab, setCanvasTab] = useState<'active' | 'previous'>('active');
  const [previousBuild, setPreviousBuild] = useState<BuildSnapshot | null>(null);
  const [previousDraftMeta, setPreviousDraftMeta] = useState<DraftMetaSnapshot | null>(null);
  const [solveError, setSolveError] = useState<SolveFailureState | null>(null);
  const [salesAdvisory, setSalesAdvisory] = useState<SalesAdvisoryView | null>(null);
  const [surplusAdvice, setSurplusAdvice] = useState<SurplusAdviceView | null>(null);
  const [advisoryNotes, setAdvisoryNotes] = useState<string[]>([]);
  const [configTier, setConfigTier] = useState<'CORE' | 'EXPANSION' | 'PERIPHERAL'>('CORE');
  const [reviewDialogOpen, setReviewDialogOpen] = useState(false);
  const [compareDialogOpen, setCompareDialogOpen] = useState(false);
  const [compareOnlyDiff, setCompareOnlyDiff] = useState(true);
  const [printDoc, setPrintDoc] = useState<PrintableDocumentPayload | null>(null);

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
      requirementOverride?: RequirementOverrideView;
      userSummary?: string;
      surplusApplied?: {
        targetIds: string[];
        prevSlotIds: string[];
      };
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
        const nextAddons = res.requirementState.includeAddons ?? [];
        const nextPeriphs = res.requirementState.includePeripherals ?? [];
        setIncludeAddons(nextAddons);
        setIncludePeripherals(nextPeriphs);
        if (res.requirementState.needsMonitor !== undefined) {
          setIncludeMonitor(
            res.requirementState.needsMonitor || nextPeriphs.includes('MONITOR'),
          );
        } else {
          setIncludeMonitor(nextPeriphs.includes('MONITOR'));
        }
      }
      if (res.suggestedActions) {
        setSuggestedActions(res.suggestedActions);
      }
      setSalesAdvisory(res.salesAdvisory ?? null);
      setSurplusAdvice(res.surplusAdvice ?? null);
      setAdvisoryNotes(res.advisoryNotes ?? []);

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
          setPreviousDraftMeta({
            build: activeBuild,
            budget,
            workloadId,
            objectivePolicy,
            useIgpu,
            includeMonitor,
            includeAddons,
            includePeripherals,
            suggestedActions,
            surplusAdvice,
            advisoryNotes,
          });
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

        let replyMessage = vars?.userSummary ?? res.replyText;
        if (vars?.surplusApplied) {
          const prevSet = new Set(vars.surplusApplied.prevSlotIds);
          const targetSet = new Set(vars.surplusApplied.targetIds);
          const appliedNames = nextBest.slots
            .filter((s) => targetSet.has(s.componentId) && !prevSet.has(s.componentId))
            .map((s) => s.name);
          if (appliedNames.length > 0) {
            const actualDelta =
              prevPrice !== undefined ? nextBest.totalPriceVnd - prevPrice : undefined;
            const deltaText =
              actualDelta !== undefined && actualDelta > 0
                ? ` (+${formatVnd(actualDelta)})`
                : '';
            replyMessage = `Đã áp dụng ${appliedNames.join(' + ')}${deltaText} từ phần ngân sách dư, giữ nguyên các linh kiện còn lại.`;
          }
        }

        setMessages((prev) => [
          ...prev,
          {
            id: `ai-${Date.now()}`,
            role: 'assistant',
            text: replyMessage,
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
        setCanvasTab('active');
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
        setCanvasTab('active');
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
        setCanvasTab('active');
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
    setSalesAdvisory(null);
    setSurplusAdvice(null);
    setAdvisoryNotes([]);
    setPreviousBuild(null);
    setPreviousDraftMeta(null);
    setCompareDialogOpen(false);
    setRecentBuilds([]);
    setServerQuestion(null);
    setInterviewStep(0);
    setBudget(25_000_000);
    setWorkloadId('gaming_2k_aaa');
    setObjectivePolicy('BEST_BALANCED');
    setUseIgpu(false);
    setIncludeMonitor(false);
    setIncludeAddons([]);
    setIncludePeripherals([]);
    setSuggestedActions([]);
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

  function handleToggleAddon(cat: ExpansionComponentCategory, label: string) {
    if (generateMutation.isPending) return;
    const exists = includeAddons.includes(cat);
    const nextAddons = exists
      ? includeAddons.filter((c) => c !== cat)
      : [...includeAddons, cat];
    setIncludeAddons(nextAddons);
    const msg = exists ? `Bỏ ${label}` : `Thêm ${label}`;
    setMessages((prev) => [...prev, { id: `u-${Date.now()}`, role: 'user', text: msg }]);
    generateMutation.mutate({
      requirementOverride: {
        budgetVnd: budget,
        workloadId,
        objectivePolicy,
        useIgpu,
        needsMonitor: includePeripherals.includes('MONITOR'),
        includeAddons: nextAddons,
        includePeripherals,
        ...(exists ? { clearPinnedSlots: true } : {}),
      },
      userSummary: exists
        ? `Đã bỏ ${label} và tối ưu lại cấu hình.`
        : `Đã thêm ${label} và kiểm tra lại tương thích nguồn/vỏ/khe cắm.`,
    });
  }

  function handleTogglePeripheral(cat: PeripheralComponentCategory, label: string) {
    if (generateMutation.isPending) return;
    const exists = includePeripherals.includes(cat);
    const nextPeriphs = exists
      ? includePeripherals.filter((c) => c !== cat)
      : [...includePeripherals, cat];
    setIncludePeripherals(nextPeriphs);
    const nextMonitor = nextPeriphs.includes('MONITOR');
    setIncludeMonitor(nextMonitor);
    const msg = exists ? `Bỏ ${label}` : `Kèm ${label}`;
    setMessages((prev) => [...prev, { id: `u-${Date.now()}`, role: 'user', text: msg }]);
    generateMutation.mutate({
      requirementOverride: {
        budgetVnd: budget,
        workloadId,
        objectivePolicy,
        useIgpu,
        needsMonitor: nextMonitor,
        includeAddons,
        includePeripherals: nextPeriphs,
        ...(exists ? { clearPinnedSlots: true } : {}),
      },
      userSummary: exists
        ? `Đã bỏ ${label} và dồn lại ngân sách cho thùng PC.`
        : `Đã thêm ${label} và cân đối lại ngân sách.`,
    });
  }

  const COMPARE_CATEGORY_ORDER: ComponentCategory[] = [
    'CPU',
    'MAINBOARD',
    'RAM',
    'GPU',
    'SSD',
    'PSU',
    'CASE',
    'COOLER',
    'HDD',
    'CASE_FAN',
    'EXPANSION_CARD',
    'MONITOR',
    'KEYBOARD',
    'MOUSE',
    'AUDIO',
  ];
  const compareRows =
    activeBuild && previousBuild
      ? COMPARE_CATEGORY_ORDER.map((cat) => {
          const prevSlot = previousBuild.slots.find((s) => s.category === cat);
          const currSlot = activeBuild.slots.find((s) => s.category === cat);
          if (!prevSlot && !currSlot) return null;
          const prevQty = prevSlot?.quantity ?? 1;
          const currQty = currSlot?.quantity ?? 1;
          const prevPrice = prevSlot ? prevSlot.priceVnd * prevQty : 0;
          const currPrice = currSlot ? currSlot.priceVnd * currQty : 0;
          const status: 'ADDED' | 'REMOVED' | 'CHANGED' | 'SAME' =
            !prevSlot && currSlot
              ? 'ADDED'
              : prevSlot && !currSlot
                ? 'REMOVED'
                : prevSlot &&
                    currSlot &&
                    (prevSlot.componentId !== currSlot.componentId || prevQty !== currQty)
                  ? 'CHANGED'
                  : 'SAME';
          return {
            category: cat,
            prevSlot,
            currSlot,
            prevQty,
            currQty,
            deltaPrice: currPrice - prevPrice,
            status,
          };
        }).filter((row): row is NonNullable<typeof row> => row !== null)
      : [];
  const changedCompareRows = compareRows.filter((r) => r.status !== 'SAME');
  const visibleCompareRows = compareOnlyDiff ? changedCompareRows : compareRows;

  const displayedBuild = canvasTab === 'previous' && previousBuild ? previousBuild : activeBuild;

  const explainQuery = useQuery({
    queryKey: ['explain-build', displayedBuild?.id],
    queryFn: ({ signal }) =>
      apiRequest<GroundedBuildReview>('/assistant/explain-build', {
        method: 'POST',
        body: JSON.stringify({ buildId: displayedBuild!.id }),
        signal,
      }),
    enabled: reviewDialogOpen && Boolean(displayedBuild),
    staleTime: 10 * 60_000,
  });
  const workloadNameById = new Map((workloadsQuery.data?.items ?? []).map((w) => [w.id, w.name]));
  const getWorkloadName = (id: string) => workloadNameById.get(id) ?? id;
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
    <div className="mx-auto grid min-h-[calc(100vh-57px)] max-w-[1440px] grid-cols-1 items-stretch px-2 lg:grid-cols-12 lg:px-4">
      {/* LEFT COLUMN (5/12): Flat Open Chat Pane */}
      <section
        aria-label="Trợ lý AI cấu hình"
        className="flex flex-col overflow-hidden bg-transparent p-7 lg:col-span-5 lg:h-[calc(100vh-57px)] lg:border-r lg:border-border"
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

        {/* Wrapped Quick-Select Constraint Pills (.gpt-constraints — never clips chips/close buttons) */}
        <div className="flex flex-none flex-wrap items-center gap-1.5 py-2 text-[11.5px]">
          <select
            aria-label="Mục đích sử dụng"
            value={workloadId}
            disabled={generateMutation.isPending}
            onChange={(e) => {
              const nextWl = e.target.value;
              const nextUseIgpu = nextWl === 'office_igpu';
              setWorkloadId(nextWl);
              setUseIgpu(nextUseIgpu);
              if (activeBuild || interviewStep >= 3) {
                const wlLabel = getWorkloadName(nextWl);
                setMessages((prev) => [
                  ...prev,
                  { id: `u-${Date.now()}`, role: 'user', text: `Đổi mục đích sang ${wlLabel}` },
                ]);
                generateMutation.mutate({
                  requirementOverride: {
                    clearPinnedSlots: true,
                    budgetVnd: budget,
                    workloadId: nextWl,
                    objectivePolicy,
                    useIgpu: nextUseIgpu,
                    needsMonitor: includePeripherals.includes('MONITOR'),
                    includeAddons,
                    includePeripherals,
                  },
                  userSummary: `Đã đổi mục đích sang ${wlLabel} và tối ưu lại cấu hình.`,
                });
              }
            }}
            className="h-6 max-w-[205px] shrink-0 cursor-pointer rounded-[6px] border border-transparent bg-secondary px-2 font-medium text-[var(--fg-2)] outline-none transition-colors hover:border-primary focus:border-primary disabled:opacity-50"
          >
            {(workloadsQuery.data?.items && workloadsQuery.data.items.length > 0
              ? workloadsQuery.data.items
              : [{ id: workloadId, name: getWorkloadName(workloadId) }]
            ).map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Ngân sách dự kiến"
            value={budget}
            disabled={generateMutation.isPending}
            onChange={(e) => {
              const nextBudget = Number(e.target.value);
              setBudget(nextBudget);
              if (activeBuild || interviewStep >= 3) {
                const trLabel =
                  nextBudget % 1_000_000 === 0
                    ? `${nextBudget / 1_000_000} triệu`
                    : formatVnd(nextBudget);
                setMessages((prev) => [
                  ...prev,
                  { id: `u-${Date.now()}`, role: 'user', text: `Đổi ngân sách thành ${trLabel}` },
                ]);
                generateMutation.mutate({
                  requirementOverride: {
                    clearPinnedSlots: true,
                    budgetVnd: nextBudget,
                    workloadId,
                    objectivePolicy,
                    useIgpu,
                    needsMonitor: includePeripherals.includes('MONITOR'),
                    includeAddons,
                    includePeripherals,
                  },
                  userSummary: `Đã cập nhật ngân sách ${trLabel} và tối ưu lại cấu hình.`,
                });
              }
            }}
            className="mono h-6 shrink-0 cursor-pointer rounded-[6px] border border-transparent bg-secondary px-2 font-semibold text-[var(--accent-text)] outline-none transition-colors hover:border-primary focus:border-primary disabled:opacity-50"
          >
            {Array.from(
              new Set([
                12_000_000,
                15_000_000,
                18_000_000,
                20_000_000,
                22_000_000,
                25_000_000,
                28_000_000,
                30_000_000,
                35_000_000,
                40_000_000,
                45_000_000,
                50_000_000,
                60_000_000,
                budget,
              ]),
            )
              .sort((a, b) => a - b)
              .map((val) => (
                <option key={val} value={val}>
                  {val % 1_000_000 === 0 ? `${val / 1_000_000} triệu` : formatVnd(val)}
                </option>
              ))}
          </select>

          <select
            aria-label="Mục tiêu ưu tiên"
            value={objectivePolicy}
            disabled={generateMutation.isPending}
            onChange={(e) => {
              const nextPolicy = e.target.value as ObjectivePolicy;
              setObjectivePolicy(nextPolicy);
              if (activeBuild || interviewStep >= 3) {
                const pLabel = OBJECTIVE_LABELS[nextPolicy];
                setMessages((prev) => [
                  ...prev,
                  { id: `u-${Date.now()}`, role: 'user', text: `Ưu tiên: ${pLabel}` },
                ]);
                generateMutation.mutate({
                  requirementOverride: {
                    clearPinnedSlots: true,
                    budgetVnd: budget,
                    workloadId,
                    objectivePolicy: nextPolicy,
                    useIgpu,
                    needsMonitor: includePeripherals.includes('MONITOR'),
                    includeAddons,
                    includePeripherals,
                  },
                  userSummary: `Đã đổi mục tiêu sang ${pLabel} và tối ưu lại cấu hình.`,
                });
              }
            }}
            className="h-6 max-w-[170px] shrink-0 cursor-pointer rounded-[6px] border border-transparent bg-secondary px-2 text-[var(--fg-2)] outline-none transition-colors hover:border-primary focus:border-primary disabled:opacity-50"
          >
            {(
              [
                'BEST_BALANCED',
                'BEST_PERFORMANCE',
                'BEST_VALUE',
                'MIN_NOISE',
                'MAX_UPGRADEABILITY',
              ] as const
            ).map((policy) => (
              <option key={policy} value={policy}>
                {OBJECTIVE_SHORT_LABELS[policy]}
              </option>
            ))}
          </select>

          {includeMonitor && (
            <span className="inline-flex h-6 shrink-0 items-center gap-1.5 rounded-[6px] bg-[var(--accent-soft)] px-2.5 font-medium text-[var(--accent-text)]">
              <span>Kèm màn hình</span>
              <button
                type="button"
                aria-label="Bỏ chọn kèm màn hình"
                disabled={generateMutation.isPending}
                onClick={() => {
                  const nextPeriphs = includePeripherals.filter((c) => c !== 'MONITOR');
                  setIncludeMonitor(false);
                  setIncludePeripherals(nextPeriphs);
                  if (activeBuild) {
                    setMessages((prev) => [
                      ...prev,
                      { id: `u-${Date.now()}`, role: 'user', text: 'Bỏ kèm màn hình' },
                    ]);
                    generateMutation.mutate({
                      requirementOverride: {
                        clearPinnedSlots: true,
                        budgetVnd: budget,
                        workloadId,
                        objectivePolicy,
                        useIgpu,
                        needsMonitor: false,
                        includeAddons,
                        includePeripherals: nextPeriphs,
                      },
                      userSummary: 'Đã gỡ màn hình và dồn toàn bộ ngân sách cho thùng PC.',
                    });
                  }
                }}
                className="border-0 bg-transparent p-0 text-current opacity-70 hover:text-[var(--err)] hover:opacity-100 disabled:opacity-40"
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
                disabled={generateMutation.isPending}
                onClick={() => {
                  const nextWl = workloadId === 'office_igpu' ? 'gaming_2k_aaa' : workloadId;
                  setUseIgpu(false);
                  setWorkloadId(nextWl);
                  if (activeBuild) {
                    setMessages((prev) => [
                      ...prev,
                      { id: `u-${Date.now()}`, role: 'user', text: 'Bỏ dùng iGPU, gắn card rời' },
                    ]);
                    generateMutation.mutate({
                      requirementOverride: {
                        clearPinnedSlots: true,
                        budgetVnd: budget,
                        workloadId: nextWl,
                        objectivePolicy,
                        useIgpu: false,
                        needsMonitor: includePeripherals.includes('MONITOR'),
                        includeAddons,
                        includePeripherals,
                      },
                      userSummary:
                        'Đã tắt chế độ đồ họa tích hợp và bổ sung card đồ họa rời tối ưu theo ngân sách.',
                    });
                  }
                }}
                className="border-0 bg-transparent p-0 text-current opacity-70 hover:text-[var(--err)] hover:opacity-100 disabled:opacity-40"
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

        {/* Context-Aware Suggested Actions + Pill Composer (.adv-chips + .cp-box) */}
        <div className="flex-none pt-1">
          <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto py-1.5">
            {suggestedActions.length > 0
              ? suggestedActions.map((action) => (
                  <button
                    key={action.id}
                    type="button"
                    disabled={generateMutation.isPending}
                    onClick={() => {
                      setMessages((prev) => [
                        ...prev,
                        { id: `u-${Date.now()}`, role: 'user', text: action.userMessage },
                      ]);
                      generateMutation.mutate({
                        requirementOverride: action.requirementOverride,
                      });
                    }}
                    className="h-7 shrink-0 rounded-full border border-input bg-transparent px-2.5 text-[11.5px] font-medium text-[var(--fg-2)] transition-colors hover:border-primary hover:bg-secondary hover:text-foreground"
                  >
                    {action.label}
                  </button>
                ))
              : [
                  'Gaming 2K tầm 25 triệu',
                  'Đồ họa 2D kèm màn 22 triệu',
                  'Văn phòng iGPU 12 triệu',
                ].map((starter) => (
                  <button
                    key={starter}
                    type="button"
                    disabled={generateMutation.isPending}
                    onClick={() => handleSendChat(starter)}
                    className="h-7 shrink-0 rounded-full border border-input bg-transparent px-2.5 text-[11.5px] font-medium text-[var(--fg-2)] transition-colors hover:border-primary hover:bg-secondary hover:text-foreground"
                  >
                    {starter}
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

      {/* RIGHT COLUMN (7/12): Flat Hairline Spec Sheet & Benchmark */}
      <section className="flex flex-col overflow-hidden bg-transparent lg:col-span-7 lg:min-h-[calc(100vh-57px)]">
        {/* Top Switch Bar */}
        <div className="flex flex-none flex-wrap items-center justify-between gap-2 border-b border-border px-8 py-3">
          <div className="flex flex-wrap items-center gap-2">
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
            {activeBuild && previousBuild && (
              <button
                type="button"
                onClick={() => {
                  setCompareOnlyDiff(true);
                  setCompareDialogOpen(true);
                }}
                className="inline-flex h-[34px] items-center gap-1.5 rounded-[8px] border border-input bg-card px-2.5 text-[12px] font-medium text-foreground transition-colors hover:border-primary"
              >
                <ArrowLeftRight size={13} aria-hidden="true" />
                <span>So sánh</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            {canvasTab === 'previous' && previousBuild && (
              <button
                type="button"
                onClick={() => {
                  const restored = previousDraftMeta && previousDraftMeta.build.id === previousBuild.id
                    ? previousDraftMeta
                    : {
                        build: previousBuild,
                        budget: previousBuild.totalPriceVnd || budget,
                        workloadId: previousBuild.workloadId || workloadId,
                        objectivePolicy,
                        useIgpu: Boolean(previousBuild.useIgpu),
                        includeMonitor: previousBuild.slots.some((s) => s.category === 'MONITOR'),
                        includeAddons: previousBuild.slots
                          .map((s) => s.category)
                          .filter(
                            (c): c is ExpansionComponentCategory =>
                              c === 'HDD' || c === 'CASE_FAN' || c === 'EXPANSION_CARD',
                          ),
                        includePeripherals: previousBuild.slots
                          .map((s) => s.category)
                          .filter(
                            (c): c is PeripheralComponentCategory =>
                              c === 'MONITOR' || c === 'KEYBOARD' || c === 'MOUSE' || c === 'AUDIO',
                          ),
                        suggestedActions,
                        surplusAdvice: null,
                        advisoryNotes: [],
                      };
                  const outgoingMeta: DraftMetaSnapshot | null = activeBuild
                    ? {
                        build: activeBuild,
                        budget,
                        workloadId,
                        objectivePolicy,
                        useIgpu,
                        includeMonitor,
                        includeAddons,
                        includePeripherals,
                        suggestedActions,
                        surplusAdvice,
                        advisoryNotes,
                      }
                    : null;

                  setRecentBuilds([restored.build, ...recentBuilds.filter((b) => b.id !== restored.build.id)]);
                  setActiveBuild(restored.build.id);
                  setBudget(restored.budget);
                  setWorkloadId(restored.workloadId);
                  setObjectivePolicy(restored.objectivePolicy);
                  setUseIgpu(restored.useIgpu);
                  setIncludeMonitor(restored.includeMonitor);
                  setIncludeAddons(restored.includeAddons);
                  setIncludePeripherals(restored.includePeripherals);
                  setSuggestedActions(restored.suggestedActions);
                  setSurplusAdvice(restored.surplusAdvice);
                  setAdvisoryNotes(restored.advisoryNotes);
                  setPreviousBuild(outgoingMeta?.build ?? null);
                  setPreviousDraftMeta(outgoingMeta);
                  setCanvasTab('active');
                  showToast('Đã khôi phục cấu hình tạm trước đó');

                  if (conversationId) {
                    void apiRequest('/api/assistant/chat', {
                      method: 'POST',
                      body: JSON.stringify({
                        conversationId,
                        restoreBuildId: restored.build.id,
                        requirementOverride: {
                          budgetVnd: restored.budget,
                          workloadId: restored.workloadId,
                          objectivePolicy: restored.objectivePolicy,
                          useIgpu: restored.useIgpu,
                          needsMonitor: restored.includeMonitor,
                          includeAddons: restored.includeAddons,
                          includePeripherals: restored.includePeripherals,
                          clearPinnedSlots: true,
                        },
                      }),
                    }).catch(() => undefined);
                  }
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
          {/* Trade-off 3-Option Card when budget is exceeded (active tab only) */}
          {solveError && canvasTab === 'active' && (
            <div className="mb-4 rounded-xl border border-[var(--warn)]/45 bg-[var(--warn-soft)]/40 p-4">
              <div className="flex items-start gap-2.5">
                <AlertTriangle size={17} className="mt-0.5 shrink-0 text-[var(--warn)]" />
                <div className="flex-1">
                  <h2 className="m-0 text-[13.5px] font-semibold text-foreground">
                    Ngân sách {formatVnd(budget)} chưa đủ cho cấu hình tối thiểu ({getWorkloadName(workloadId)})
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

          {salesAdvisory?.hasFindings && canvasTab === 'active' && (
            <div className="mb-4 rounded-xl border border-[var(--warn)]/45 bg-[var(--warn-soft)] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] font-semibold text-[var(--warn)]">
                <span className="flex items-center gap-1.5">
                  <Sparkles size={14} aria-hidden="true" />
                  <span>Góp ý từ kỹ thuật viên</span>
                </span>
                <span className="rounded-full bg-card px-2 py-0.5 text-[10.5px] font-medium text-muted-foreground">
                  {salesAdvisory.source === 'GEMINI' ? 'AI Gemini · đối chiếu kho' : 'Đối chiếu kho thực tế'}
                </span>
              </div>
              <p className="mt-1.5 mb-3 whitespace-pre-line text-[12.5px] leading-relaxed text-foreground">
                {salesAdvisory.summaryText}
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {salesAdvisory.options.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={generateMutation.isPending}
                    onClick={() => {
                      setMessages((prev) => [
                        ...prev,
                        { id: `u-adv-${Date.now()}`, role: 'user', text: opt.title },
                      ]);
                      generateMutation.mutate({
                        requirementOverride: opt.requirementOverride,
                        userSummary:
                          opt.id === 'KEEP_MENTIONS'
                            ? 'Đã giữ các linh kiện tương thích bạn nhắc và hoàn thiện phần còn lại.'
                            : 'Đã áp dụng phương án tối ưu do kỹ thuật viên đề xuất.',
                      });
                    }}
                    className={`flex flex-col justify-between rounded-xl border p-3 text-left transition-colors ${
                      opt.id === 'TECH_RECOMMENDED'
                        ? 'border-primary bg-card hover:bg-secondary/60'
                        : 'border-border bg-card hover:border-primary'
                    }`}
                  >
                    <div className="text-[12.5px] font-semibold text-foreground">{opt.title}</div>
                    <p className="mt-1 mb-0 text-[11.5px] leading-relaxed text-muted-foreground">
                      {opt.subtitle}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          )}

          {displayedBuild && surplusAdvice && canvasTab === 'active' && (
            <div className="mb-4 rounded-xl border border-[var(--ok)]/40 bg-[var(--ok-soft)] p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px] font-semibold text-[var(--ok)]">
                <span>Tiết kiệm được {formatVnd(surplusAdvice.surplusVnd)} ({surplusAdvice.surplusRatioPct}%)</span>
              </div>
              <p className="mt-1 mb-2 text-[12px] leading-relaxed text-foreground">
                {surplusAdvice.message}
              </p>
              {surplusAdvice.recommendedUpgrades.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {surplusAdvice.recommendedUpgrades.map((up) => (
                    <button
                      key={up.id}
                      type="button"
                      disabled={generateMutation.isPending}
                      onClick={() => {
                        const nextPeriphs = up.action.includePeripherals
                          ? Array.from(new Set([...includePeripherals, ...up.action.includePeripherals]))
                          : includePeripherals;
                        const nextAddons = up.action.includeAddons
                          ? Array.from(new Set([...includeAddons, ...up.action.includeAddons]))
                          : includeAddons;
                        setIncludePeripherals(nextPeriphs);
                        setIncludeAddons(nextAddons);
                        setIncludeMonitor(nextPeriphs.includes('MONITOR'));
                        setMessages((prev) => [
                          ...prev,
                          { id: `u-up-${Date.now()}`, role: 'user', text: up.label },
                        ]);
                        generateMutation.mutate({
                          requirementOverride: {
                            clearPinnedSlots: up.action.clearPinnedSlots ?? true,
                            ...(up.action.pinnedSlots ? { pinnedSlots: up.action.pinnedSlots } : {}),
                            budgetVnd: budget,
                            workloadId,
                            objectivePolicy,
                            useIgpu,
                            needsMonitor: nextPeriphs.includes('MONITOR'),
                            includeAddons: nextAddons,
                            includePeripherals: nextPeriphs,
                          },
                          ...(up.action.pinnedSlots
                            ? {
                                surplusApplied: {
                                  targetIds: Object.values(up.action.pinnedSlots).filter(
                                    (id): id is string => Boolean(id),
                                  ),
                                  prevSlotIds: displayedBuild.slots.map((s) => s.componentId),
                                },
                              }
                            : {}),
                        });
                      }}
                      className="rounded-full border border-border bg-card px-3 py-1 text-[11.5px] font-medium text-foreground transition-colors hover:border-primary"
                    >
                      + {up.label} (+{formatVnd(up.estimatedDeltaVnd)}
                      {up.benefitTag ? ` · ${up.benefitTag}` : ''})
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {displayedBuild && advisoryNotes.length > 0 && canvasTab === 'active' && (
            <div className="mb-3 rounded-lg bg-secondary/70 px-3 py-2 text-[11.5px] text-[var(--fg-2)]">
              {advisoryNotes.map((note, idx) => (
                <div key={idx}>• {note}</div>
              ))}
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
                    {getWorkloadName(workloadId)}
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
              {/* Build Header & Actions — 3-Row Left-Right Grid (Approved Direction A) */}
              <div className="pb-5">
                {/* Row 1: Compatibility status (left) | Balance score (right) */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                  <div className="flex items-center gap-2 text-[var(--ok)]">
                    <span className="inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--ok)]" />
                    <span>
                      {displayedBuild.isCompatible ? 'Tương thích hoàn toàn · Sẵn kho' : 'Cần rà soát tương thích'}
                    </span>
                  </div>
                  <span className="text-right text-muted-foreground">
                    {displayedBuild.scores.sBalance !== undefined
                      ? `Cân bằng CPU–GPU ${Math.round(displayedBuild.scores.sBalance)}/100`
                      : metrics?.bottleneckSide === 'BALANCED'
                        ? 'CPU & GPU cân bằng tốt'
                        : metrics
                          ? `Thiên nhẹ ${metrics.bottleneckSide} (${metrics.bottleneckPct}%)`
                          : OBJECTIVE_LABELS[displayedBuild.objectivePolicy]}
                  </span>
                </div>

                {/* Row 2: Build Title (left) | Total Price (right) */}
                <div className="mt-1.5 flex items-baseline justify-between gap-4">
                  <h2 className="m-0 min-w-0 text-[22px] font-semibold tracking-[-0.03em] text-foreground">
                    {getWorkloadName(displayedBuild.workloadId)}
                  </h2>
                  <div className="mono shrink-0 text-[24px] font-semibold tracking-[-0.03em] text-foreground">
                    {formatVnd(displayedBuild.totalPriceVnd)}
                  </div>
                </div>

                {/* Row 3: Tier count summary (left) | 3 Actions (right) */}
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                  <span className="text-[12px] text-muted-foreground">
                    {coreSlots.length} lõi PC · {expansionSlots.length} mở rộng · {peripheralSlots.length} ngoại vi
                    {(displayedBuild.peripheralsTotalPriceVnd ?? 0) > 0 && (
                      <> · Ngoại vi {formatVnd(displayedBuild.peripheralsTotalPriceVnd ?? 0)}</>
                    )}
                  </span>

                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (!user) {
                          setAuthModalOpen(true);
                          return;
                        }
                        setCustomBuildName(
                          `${getWorkloadName(displayedBuild.workloadId)} ${Math.round(displayedBuild.totalPriceVnd / 1_000_000)}tr`,
                        );
                        setSaveDialogOpen(true);
                      }}
                      className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-transparent px-3.5 text-[12.5px] font-medium text-[var(--fg-2)] transition-colors hover:border-foreground hover:text-foreground"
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
                      onClick={() =>
                        setPrintDoc({
                          kind: 'quote',
                          title: `Cấu hình ${getWorkloadName(displayedBuild.workloadId)}`,
                          subtitle: `Định hướng: ${OBJECTIVE_LABELS[displayedBuild.objectivePolicy]} · ${displayedBuild.slots.length} linh kiện`,
                          createdAt: displayedBuild.createdAt,
                          rows: displayedBuild.slots.map((s) => ({
                            category: s.category,
                            name: s.name,
                            quantity: s.quantity ?? 1,
                            unitPriceVnd: s.priceVnd,
                          })),
                          totalVnd: displayedBuild.totalPriceVnd,
                        })
                      }
                      aria-label="In phiếu báo giá"
                      title="In phiếu báo giá"
                      className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-transparent px-3 text-[12.5px] font-medium text-[var(--fg-2)] transition-colors hover:border-foreground hover:text-foreground"
                    >
                      <Printer size={13} aria-hidden="true" />
                      <span>Báo giá</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => cloneBuildToWorkbench(displayedBuild, allPartsQuery.data?.items ?? [])}
                      className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-transparent px-3.5 text-[12.5px] font-medium text-[var(--fg-2)] transition-colors hover:border-foreground hover:text-foreground"
                    >
                      <Wrench size={13} aria-hidden="true" />
                      <span>Sửa ở Tự lắp</span>
                    </button>

                    <button
                      type="button"
                      disabled={exportCartMutation.isPending}
                      onClick={() => exportCartMutation.mutate(displayedBuild.id)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-full border-0 bg-primary px-4 text-[12.5px] font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
                    >
                      <ShoppingBag size={13} aria-hidden="true" />
                      <span>Thêm vào giỏ</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Typographic 4-Column Benchmark Strip */}
              {metrics && (
                <div className="grid grid-cols-2 gap-4 border-y border-border py-4 sm:grid-cols-4">
                  <div>
                    <div className="text-[11px] text-muted-foreground">Game 1080p</div>
                    <div className="mono mt-1 text-[20px] font-semibold tracking-[-0.02em] text-foreground">
                      ~{metrics.fps1080p} FPS
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-muted-foreground">Game AAA 2K</div>
                    <div className="mono mt-1 text-[20px] font-semibold tracking-[-0.02em] text-foreground">
                      ~{metrics.fps2k} FPS
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-muted-foreground">Làm việc / 4K</div>
                    <div className="mono mt-1 text-[20px] font-semibold tracking-[-0.02em] text-foreground">
                      {metrics.render4kScore}/100
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-muted-foreground">Công suất &amp; Độ ồn</div>
                    <div className="mono mt-1 text-[20px] font-semibold tracking-[-0.02em] text-foreground">
                      {Math.round(metrics.estimatedWatts)}W · {Math.round(metrics.noiseDb)} dB
                    </div>
                  </div>
                </div>
              )}

              {/* Unified Budget Allocation Bar + Review Dialog Trigger */}
              <div className="border-b border-border py-3.5">
                {displayedBuild.scores.budgetAllocation ? (
                  <BudgetAllocationStrip
                    allocation={displayedBuild.scores.budgetAllocation}
                    action={
                      <button
                        type="button"
                        onClick={() => setReviewDialogOpen(true)}
                        className="inline-flex h-7 items-center gap-1.5 rounded-full border border-border bg-secondary px-3 text-[12px] font-medium text-foreground transition-opacity hover:opacity-85"
                      >
                        <Sparkles size={12} />
                        <span>Xem chi tiết nhận xét</span>
                      </button>
                    }
                  />
                ) : (
                  <div className="flex items-center justify-end">
                    <button
                      type="button"
                      onClick={() => setReviewDialogOpen(true)}
                      className="inline-flex h-7 items-center gap-1.5 rounded-full border border-border bg-secondary px-3 text-[12px] font-medium text-foreground transition-opacity hover:opacity-85"
                    >
                      <Sparkles size={12} />
                      <span>Xem chi tiết nhận xét</span>
                    </button>
                  </div>
                )}
              </div>

              {/* 3-Tier Spec Sheet Tabs (Lõi PC / Mở rộng / Ngoại vi) */}
              <div
                role="tablist"
                aria-label="Nhóm linh kiện cấu hình"
                className="mt-4 flex items-center gap-6 border-b border-border text-[13px]"
              >
                {(
                  [
                    ['CORE', `Lõi PC (${coreSlots.length})`],
                    ['EXPANSION', `Mở rộng (${expansionSlots.length})`],
                    ['PERIPHERAL', `Ngoại vi (${peripheralSlots.length})`],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={configTier === id}
                    onClick={() => setConfigTier(id)}
                    className={`border-0 border-b-[1.5px] bg-transparent px-0 pt-0 pb-2.5 font-medium transition-colors ${
                      configTier === id
                        ? 'border-b-foreground text-foreground'
                        : 'border-b-transparent text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {configTier === 'CORE' && (
                <div className="mt-1">
                  {coreSlots.map((slot) => (
                    <div
                      key={`${slot.category}-${slot.componentId}`}
                      className="grid grid-cols-[88px_minmax(0,1fr)_auto] items-center gap-3 border-b border-border/70 py-2.5 text-[13px] last:border-b-0"
                    >
                      <span className="text-[11.5px] font-medium text-muted-foreground">
                        {CATEGORY_SHORT[slot.category]}
                      </span>
                      <div className="flex min-w-0 items-center gap-2.5">
                        <PartThumbSm category={slot.category} imageUrl={slot.imageUrl} alt={slot.name} />
                        <div className="min-w-0">
                          <div className="truncate font-medium text-foreground">{slot.name}</div>
                          <div className="truncate text-[11.5px] text-muted-foreground">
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
                    <div className="grid grid-cols-[88px_minmax(0,1fr)_auto] items-center gap-3 border-t border-border/70 py-2.5 text-[13px]">
                      <span className="text-[11.5px] font-medium text-muted-foreground">GPU</span>
                      <div className="min-w-0">
                        <div className="font-medium text-foreground">Đồ họa tích hợp sẵn trên CPU</div>
                        <div className="text-[11.5px] text-muted-foreground">
                          Sẵn khe PCIe nâng cấp card rời bất kỳ lúc nào
                        </div>
                      </div>
                      <span className="mono shrink-0 text-[12.5px] font-medium text-[var(--ok)]">0 ₫</span>
                    </div>
                  )}
                </div>
              )}

              {configTier === 'EXPANSION' && (
                <div className="mt-3 space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    {(
                      [
                        { id: 'HDD', label: 'Ổ cứng HDD' },
                        { id: 'CASE_FAN', label: 'Quạt thùng máy' },
                        { id: 'EXPANSION_CARD', label: 'Card mở rộng / Wi-Fi' },
                      ] as const
                    ).map((opt) => {
                      const active =
                        includeAddons.includes(opt.id) ||
                        expansionSlots.some((s) => s.category === opt.id);
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={generateMutation.isPending}
                          onClick={() => handleToggleAddon(opt.id, opt.label)}
                          className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[12px] font-medium transition-colors disabled:opacity-50 ${
                            active
                              ? 'border-primary bg-primary text-primary-foreground'
                              : 'border-border bg-secondary/50 text-[var(--fg-2)] hover:border-foreground hover:text-foreground'
                          }`}
                        >
                          <span>{active ? '✓' : '+'}</span>
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {expansionSlots.length === 0 ? (
                    <div className="rounded-xl bg-secondary px-5 py-5 text-center text-[12.5px] text-muted-foreground">
                      Bấm nút phía trên để tự động thêm vào cấu hình, hoặc{' '}
                      <button
                        type="button"
                        onClick={() => cloneBuildToWorkbench(displayedBuild, allPartsQuery.data?.items ?? [])}
                        className="border-0 bg-transparent p-0 font-semibold text-foreground underline underline-offset-4"
                      >
                        Sửa ở Tự lắp
                      </button>{' '}
                      để chọn từng mẫu cụ thể.
                    </div>
                  ) : (
                    <div>
                      {expansionSlots.map((s) => (
                        <div
                          key={s.componentId}
                          className="grid grid-cols-[88px_minmax(0,1fr)_auto] items-center gap-3 border-b border-border/70 py-2.5 text-[13px] last:border-b-0"
                        >
                          <span className="text-[11.5px] font-medium text-muted-foreground">
                            {CATEGORY_SHORT[s.category]}
                          </span>
                          <div className="flex min-w-0 items-center gap-2.5">
                            <PartThumbSm category={s.category} imageUrl={s.imageUrl} alt={s.name} />
                            <div className="min-w-0">
                              <div className="truncate font-medium text-foreground">
                                {s.name} {(s.quantity ?? 1) > 1 ? `×${s.quantity}` : ''}
                              </div>
                              <div className="truncate text-[11.5px] text-muted-foreground">
                                {s.specSummary}
                              </div>
                            </div>
                          </div>
                          <span className="mono shrink-0 text-[12.5px] font-medium text-foreground">
                            {formatVnd(s.priceVnd * (s.quantity ?? 1))}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {configTier === 'PERIPHERAL' && (
                <div className="mt-3 space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    {(
                      [
                        { id: 'MONITOR', label: 'Màn hình' },
                        { id: 'KEYBOARD', label: 'Bàn phím' },
                        { id: 'MOUSE', label: 'Chuột' },
                        { id: 'AUDIO', label: 'Tai nghe / Loa' },
                      ] as const
                    ).map((opt) => {
                      const active =
                        includePeripherals.includes(opt.id) ||
                        peripheralSlots.some((s) => s.category === opt.id);
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={generateMutation.isPending}
                          onClick={() => handleTogglePeripheral(opt.id, opt.label)}
                          className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[12px] font-medium transition-colors disabled:opacity-50 ${
                            active
                              ? 'border-primary bg-primary text-primary-foreground'
                              : 'border-border bg-secondary/50 text-[var(--fg-2)] hover:border-foreground hover:text-foreground'
                          }`}
                        >
                          <span>{active ? '✓' : '+'}</span>
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {peripheralSlots.length === 0 ? (
                    <div className="rounded-xl bg-secondary px-5 py-5 text-center text-[12.5px] text-muted-foreground">
                      <Monitor size={16} className="mx-auto mb-1.5 text-muted-foreground" />
                      Bấm nút phía trên để tự động thêm &amp; cân đối ngân sách, hoặc{' '}
                      <button
                        type="button"
                        onClick={() => cloneBuildToWorkbench(displayedBuild, allPartsQuery.data?.items ?? [])}
                        className="border-0 bg-transparent p-0 font-semibold text-foreground underline underline-offset-4"
                      >
                        Sửa ở Tự lắp
                      </button>{' '}
                      để chọn từng mẫu cụ thể.
                    </div>
                  ) : (
                    <div>
                      {peripheralSlots.map((s) => (
                        <div
                          key={s.componentId}
                          className="grid grid-cols-[88px_minmax(0,1fr)_auto] items-center gap-3 border-b border-border/70 py-2.5 text-[13px] last:border-b-0"
                        >
                          <span className="text-[11.5px] font-medium text-muted-foreground">
                            {CATEGORY_SHORT[s.category]}
                          </span>
                          <div className="flex min-w-0 items-center gap-2.5">
                            <PartThumbSm category={s.category} imageUrl={s.imageUrl} alt={s.name} />
                            <div className="min-w-0">
                              <div className="truncate font-medium text-foreground">{s.name}</div>
                              <div className="truncate text-[11.5px] text-muted-foreground">
                                {s.specSummary}
                              </div>
                            </div>
                          </div>
                          <span className="mono shrink-0 text-[12.5px] font-medium text-foreground">
                            {formatVnd(s.priceVnd)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Build Review & XAI Rationale Dialog */}
      <Dialog open={reviewDialogOpen} onOpenChange={setReviewDialogOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto border-border bg-card text-card-foreground sm:max-w-[600px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-[18px] font-semibold">
              <Sparkles size={16} />
              <span>Nhận xét &amp; Đánh giá cấu hình</span>
            </DialogTitle>
            {displayedBuild && (
              <DialogDescription className="text-[12.5px] text-muted-foreground">
                {getWorkloadName(displayedBuild.workloadId)}
                {displayedBuild.scores.sBalance !== undefined
                  ? ` · Cân bằng CPU–GPU ${Math.round(displayedBuild.scores.sBalance)}/100`
                  : ''}
              </DialogDescription>
            )}
          </DialogHeader>

          {displayedBuild && (
            <div className="space-y-4 py-1 text-[13px]">
              <div className="text-[11.5px] text-muted-foreground">
                {explainQuery.isFetching
                  ? 'Đang tổng hợp phân tích...'
                  : explainQuery.data?.source === 'GEMINI'
                    ? 'Phân tích động bằng AI Gemini · bám sát thông số kho'
                    : 'Phân tích theo thông số thực tế trong kho'}
              </div>

              {(explainQuery.data?.summary ?? displayedBuild.scores.rationale) && (
                <div className="flex items-start gap-2.5 rounded-xl bg-secondary px-4 py-3 leading-relaxed text-[var(--fg-2)]">
                  <Sparkles size={14} className="mt-1 shrink-0 text-muted-foreground" />
                  <span>{explainQuery.data?.summary ?? displayedBuild.scores.rationale}</span>
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="rounded-xl border border-border p-3.5">
                  <div className="mb-1.5 text-[12.5px] font-semibold text-[var(--ok)]">
                    Điểm đạt thực tế
                  </div>
                  <ul className="m-0 space-y-1.5 pl-4 text-[12.5px] leading-relaxed text-[var(--fg-2)]">
                    {(explainQuery.data?.strengths && explainQuery.data.strengths.length > 0
                      ? explainQuery.data.strengths
                      : displayedBuild.scores.pros && displayedBuild.scores.pros.length > 0
                        ? displayedBuild.scores.pros
                        : verdictPros
                    ).map((p, i) => (
                      <li key={i}>{p}</li>
                    ))}
                  </ul>
                </div>
                <div className="rounded-xl border border-border p-3.5">
                  <div className="mb-1.5 text-[12.5px] font-semibold text-[var(--warn)]">
                    Lưu ý &amp; Giới hạn
                  </div>
                  <ul className="m-0 space-y-1.5 pl-4 text-[12.5px] leading-relaxed text-[var(--fg-2)]">
                    {(explainQuery.data?.limitations && explainQuery.data.limitations.length > 0
                      ? explainQuery.data.limitations
                      : displayedBuild.scores.tradeoffs && displayedBuild.scores.tradeoffs.length > 0
                        ? displayedBuild.scores.tradeoffs
                        : verdictCons
                    ).map((c, i) => (
                      <li key={i}>{c}</li>
                    ))}
                  </ul>
                </div>
              </div>

              {displayedBuild.scores.budgetAllocation && (
                <div>
                  <div className="mb-2 text-[12px] font-semibold text-foreground">
                    Phân bổ ngân sách chi tiết
                  </div>
                  <div className="border-t border-border">
                    {[
                      { ...ALLOCATION_META[0], pct: displayedBuild.scores.budgetAllocation.gpuPct },
                      { ...ALLOCATION_META[1], pct: displayedBuild.scores.budgetAllocation.platformPct },
                      { ...ALLOCATION_META[2], pct: displayedBuild.scores.budgetAllocation.cpuPct },
                      ...(displayedBuild.scores.budgetAllocation.peripheralsPct > 0
                        ? [
                            {
                              ...ALLOCATION_META[3],
                              pct: displayedBuild.scores.budgetAllocation.peripheralsPct,
                            },
                          ]
                        : []),
                    ].map((row) => (
                      <div
                        key={row.key}
                        className="flex items-center justify-between border-b border-border py-2 text-[12.5px]"
                      >
                        <span className="inline-flex items-center gap-2 text-[var(--fg-2)]">
                          <span
                            aria-hidden="true"
                            className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: row.color }}
                          />
                          <span>{row.longLabel}</span>
                        </span>
                        <span className="mono font-semibold text-foreground">{row.pct}%</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          <DialogFooter>
            <Button type="button" className="rounded-full" onClick={() => setReviewDialogOpen(false)}>
              Đã hiểu
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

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

      {/* Compare Active vs Previous Build Dialog */}
      <Dialog
        open={compareDialogOpen && Boolean(activeBuild && previousBuild)}
        onOpenChange={setCompareDialogOpen}
      >
        <DialogContent className="max-h-[85vh] overflow-y-auto border-border bg-card text-card-foreground sm:max-w-[780px]">
          <DialogHeader>
            <DialogTitle>So sánh cấu hình hiện tại và bản tạm trước đó</DialogTitle>
            {activeBuild && previousBuild && (
              <DialogDescription className="text-xs text-muted-foreground">
                {changedCompareRows.length} mục thay đổi · Tổng giá{' '}
                <span className="mono font-semibold text-foreground">
                  {activeBuild.totalPriceVnd - previousBuild.totalPriceVnd === 0
                    ? '0 ₫'
                    : `${activeBuild.totalPriceVnd > previousBuild.totalPriceVnd ? '+' : '-'}${formatVnd(Math.abs(activeBuild.totalPriceVnd - previousBuild.totalPriceVnd))}`}
                </span>
              </DialogDescription>
            )}
          </DialogHeader>

          {activeBuild && previousBuild && (() => {
            const pm = previousBuild.scores.metrics;
            const cm = activeBuild.scores.metrics;
            const priceDiff = activeBuild.totalPriceVnd - previousBuild.totalPriceVnd;
            const fps1080Diff = (cm?.fps1080p ?? 0) - (pm?.fps1080p ?? 0);
            const fps2kDiff = (cm?.fps2k ?? 0) - (pm?.fps2k ?? 0);
            const renderDiff = (cm?.render4kScore ?? 0) - (pm?.render4kScore ?? 0);
            const wattDiff = (cm?.estimatedWatts ?? 0) - (pm?.estimatedWatts ?? 0);
            const noiseDiff = Math.round((cm?.noiseDb ?? 0) - (pm?.noiseDb ?? 0));
            const prevBal = Math.round(previousBuild.scores.sBalance ?? previousBuild.scores.sFit);
            const currBal = Math.round(activeBuild.scores.sBalance ?? activeBuild.scores.sFit);
            const balDiff = currBal - prevBal;

            const fmtDelta = (val: number, unit: string) =>
              val === 0 ? 'Không đổi' : `${val > 0 ? '+' : ''}${val}${unit}`;

            return (
              <div className="space-y-4 py-1">
                {/* KPI Delta Strip */}
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                  <div className="rounded-xl border border-border bg-secondary/40 p-3">
                    <div className="text-[11px] text-muted-foreground">Tổng giá</div>
                    <div className="mono mt-0.5 text-[13.5px] font-semibold text-foreground">
                      {formatVnd(activeBuild.totalPriceVnd)}
                    </div>
                    <div
                      className={`mono mt-0.5 text-[11px] font-medium ${
                        priceDiff < 0
                          ? 'text-[var(--ok)]'
                          : priceDiff > 0
                            ? 'text-[var(--warn)]'
                            : 'text-muted-foreground'
                      }`}
                    >
                      {priceDiff === 0
                        ? 'Không đổi'
                        : `${priceDiff > 0 ? '+' : '-'}${formatVnd(Math.abs(priceDiff))}`}
                    </div>
                  </div>
                  <div className="rounded-xl border border-border bg-secondary/40 p-3">
                    <div className="text-[11px] text-muted-foreground">Game 1080p</div>
                    <div className="mono mt-0.5 text-[13.5px] font-semibold text-foreground">
                      ~{cm?.fps1080p ?? 0} FPS
                    </div>
                    <div
                      className={`mono mt-0.5 text-[11px] font-medium ${
                        fps1080Diff > 0
                          ? 'text-[var(--ok)]'
                          : fps1080Diff < 0
                            ? 'text-[var(--err)]'
                            : 'text-muted-foreground'
                      }`}
                    >
                      {fmtDelta(fps1080Diff, ' FPS')}
                    </div>
                  </div>
                  <div className="rounded-xl border border-border bg-secondary/40 p-3">
                    <div className="text-[11px] text-muted-foreground">Game AAA 2K</div>
                    <div className="mono mt-0.5 text-[13.5px] font-semibold text-foreground">
                      ~{cm?.fps2k ?? 0} FPS
                    </div>
                    <div
                      className={`mono mt-0.5 text-[11px] font-medium ${
                        fps2kDiff > 0
                          ? 'text-[var(--ok)]'
                          : fps2kDiff < 0
                            ? 'text-[var(--err)]'
                            : 'text-muted-foreground'
                      }`}
                    >
                      {fmtDelta(fps2kDiff, ' FPS')}
                    </div>
                  </div>
                  <div className="rounded-xl border border-border bg-secondary/40 p-3">
                    <div className="text-[11px] text-muted-foreground">Làm việc / 4K</div>
                    <div className="mono mt-0.5 text-[13.5px] font-semibold text-foreground">
                      {cm?.render4kScore ?? 0}/100
                    </div>
                    <div
                      className={`mono mt-0.5 text-[11px] font-medium ${
                        renderDiff > 0
                          ? 'text-[var(--ok)]'
                          : renderDiff < 0
                            ? 'text-[var(--err)]'
                            : 'text-muted-foreground'
                      }`}
                    >
                      {fmtDelta(renderDiff, ' điểm')}
                    </div>
                  </div>
                  <div className="rounded-xl border border-border bg-secondary/40 p-3">
                    <div className="text-[11px] text-muted-foreground">Công suất &amp; Độ ồn</div>
                    <div className="mono mt-0.5 text-[13.5px] font-semibold text-foreground">
                      {cm?.estimatedWatts ?? 0}W · {Math.round(cm?.noiseDb ?? 0)} dB
                    </div>
                    <div
                      className={`mono mt-0.5 text-[11px] font-medium ${
                        noiseDiff < 0
                          ? 'text-[var(--ok)]'
                          : noiseDiff > 0
                            ? 'text-[var(--err)]'
                            : 'text-muted-foreground'
                      }`}
                    >
                      {wattDiff === 0 && noiseDiff === 0
                        ? 'Không đổi'
                        : `${wattDiff > 0 ? '+' : ''}${wattDiff}W · ${noiseDiff > 0 ? '+' : ''}${noiseDiff} dB`}
                    </div>
                  </div>
                  <div className="rounded-xl border border-border bg-secondary/40 p-3">
                    <div className="text-[11px] text-muted-foreground">Cân bằng CPU–GPU</div>
                    <div className="mono mt-0.5 text-[13.5px] font-semibold text-foreground">
                      {currBal}/100
                    </div>
                    <div
                      className={`mono mt-0.5 text-[11px] font-medium ${
                        balDiff > 0
                          ? 'text-[var(--ok)]'
                          : balDiff < 0
                            ? 'text-[var(--err)]'
                            : 'text-muted-foreground'
                      }`}
                    >
                      {fmtDelta(balDiff, ' điểm')}
                    </div>
                  </div>
                </div>

                {/* Filter Toggle */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[12.5px] font-semibold text-foreground">
                    Chi tiết thay đổi linh kiện
                  </div>
                  <div className="inline-flex gap-1 rounded-[8px] border border-border bg-secondary p-0.5 text-[11.5px]">
                    <button
                      type="button"
                      onClick={() => setCompareOnlyDiff(true)}
                      className={`h-6 rounded-[6px] px-2.5 transition-colors ${
                        compareOnlyDiff
                          ? 'bg-card font-semibold text-foreground shadow-[var(--shadow-sm)]'
                          : 'font-medium text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      Chỉ xem mục thay đổi ({changedCompareRows.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setCompareOnlyDiff(false)}
                      className={`h-6 rounded-[6px] px-2.5 transition-colors ${
                        !compareOnlyDiff
                          ? 'bg-card font-semibold text-foreground shadow-[var(--shadow-sm)]'
                          : 'font-medium text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      Xem tất cả ({compareRows.length})
                    </button>
                  </div>
                </div>

                {/* Diff Rows */}
                {visibleCompareRows.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-border py-6 text-center text-[12.5px] text-muted-foreground">
                    Hai cấu hình có danh sách linh kiện giống nhau.
                  </div>
                ) : (
                  <div className="divide-y divide-border overflow-hidden rounded-xl border border-border">
                    <div className="hidden grid-cols-[120px_1fr_1fr_105px] gap-3 bg-secondary/60 px-3 py-2 text-[11px] font-semibold text-muted-foreground sm:grid">
                      <span>Hạng mục</span>
                      <span>Bản tạm trước đó</span>
                      <span>Cấu hình hiện tại</span>
                      <span className="text-right">Chênh giá</span>
                    </div>
                    {visibleCompareRows.map((row) => {
                      const statusMeta =
                        row.status === 'ADDED'
                          ? { label: 'Mới', cls: 'bg-[var(--ok-soft)] text-[var(--ok)]' }
                          : row.status === 'REMOVED'
                            ? { label: 'Đã bỏ', cls: 'bg-[var(--err-soft)] text-[var(--err)]' }
                            : row.status === 'CHANGED'
                              ? { label: 'Đổi', cls: 'bg-[var(--accent-soft)] text-[var(--accent-text)]' }
                              : { label: 'Giữ nguyên', cls: 'bg-secondary text-muted-foreground' };
                      return (
                        <div
                          key={row.category}
                          className="grid grid-cols-1 gap-2 px-3 py-2.5 text-[12px] sm:grid-cols-[120px_1fr_1fr_105px] sm:items-center sm:gap-3"
                        >
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-semibold text-foreground">
                              {CATEGORY_SHORT[row.category]}
                            </span>
                            <span
                              className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${statusMeta.cls}`}
                            >
                              {statusMeta.label}
                            </span>
                          </div>
                          <div className="min-w-0 text-muted-foreground">
                            {row.prevSlot ? (
                              <span className={row.status === 'CHANGED' || row.status === 'REMOVED' ? 'line-through decoration-muted-foreground/60' : ''}>
                                {row.prevSlot.name}
                                {row.prevQty > 1 ? ` ×${row.prevQty}` : ''}
                              </span>
                            ) : (
                              <span>—</span>
                            )}
                          </div>
                          <div className="min-w-0 font-medium text-foreground">
                            {row.currSlot ? (
                              <span>
                                {row.currSlot.name}
                                {row.currQty > 1 ? ` ×${row.currQty}` : ''}
                              </span>
                            ) : (
                              <span className="text-muted-foreground">—</span>
                            )}
                          </div>
                          <div
                            className={`mono text-left font-semibold sm:text-right ${
                              row.deltaPrice < 0
                                ? 'text-[var(--ok)]'
                                : row.deltaPrice > 0
                                  ? 'text-foreground'
                                  : 'text-muted-foreground'
                            }`}
                          >
                            {row.deltaPrice === 0
                              ? '0 ₫'
                              : `${row.deltaPrice > 0 ? '+' : '-'}${formatVnd(Math.abs(row.deltaPrice))}`}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })()}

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

      <PrintableDocumentDialog document={printDoc} onClose={() => setPrintDoc(null)} />
    </div>
  );
}
