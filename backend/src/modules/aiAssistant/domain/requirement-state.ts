// Implements: BR-007, BR-010, FR-002, FR-004
import type { PeripheralComponentCategory } from '../../catalog/contracts/index.js';
import type { ObjectivePolicy } from '../../scoring/index.js';
import type {
  InterviewAnswerInput,
  InterviewQuestion,
  InterviewQuestionId,
  RequirementOverrideInput,
  RequirementState,
} from '../contracts/index.js';

export const MAX_INTERVIEW_QUESTIONS = 3;

export const DEFAULT_BUDGET_VND = 25_000_000;
export const DEFAULT_WORKLOAD_ID = 'gaming_2k_aaa';

export const WORKLOAD_DISPLAY_LABELS: Record<string, string> = {
  gaming_1080p: 'Gaming Full HD 1080p',
  gaming_2k_aaa: 'Gaming 2K AAA',
  video_editing_4k: 'Đồ họa & Dựng phim 4K',
  web_dev_docker: 'Lập trình & Đa nhiệm',
  office_igpu: 'Văn phòng & Học tập (đồ họa tích hợp)',
};

export function createDefaultRequirementState(): RequirementState {
  return {
    objectivePolicy: 'BEST_BALANCED',
    includePeripherals: [],
    pinnedSlots: {},
    softPreferences: {},
    askedQuestions: [],
    interviewSkipped: false,
    interviewCompleted: false,
  };
}

export function normalizeRequirementState(raw: unknown): RequirementState {
  const base = createDefaultRequirementState();
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Partial<RequirementState>;
  return {
    budgetVnd: typeof obj.budgetVnd === 'number' && obj.budgetVnd > 0 ? obj.budgetVnd : undefined,
    workloadId: typeof obj.workloadId === 'string' && obj.workloadId.length > 0 ? obj.workloadId : undefined,
    objectivePolicy: obj.objectivePolicy ?? 'BEST_BALANCED',
    needsMonitor: typeof obj.needsMonitor === 'boolean' ? obj.needsMonitor : undefined,
    useIgpu: typeof obj.useIgpu === 'boolean' ? obj.useIgpu : undefined,
    includePeripherals: Array.isArray(obj.includePeripherals) ? obj.includePeripherals : [],
    pinnedSlots: obj.pinnedSlots && typeof obj.pinnedSlots === 'object' ? obj.pinnedSlots : {},
    softPreferences:
      obj.softPreferences && typeof obj.softPreferences === 'object' ? obj.softPreferences : {},
    askedQuestions: Array.isArray(obj.askedQuestions) ? obj.askedQuestions : [],
    interviewSkipped: Boolean(obj.interviewSkipped),
    interviewCompleted: Boolean(obj.interviewCompleted),
  };
}

export interface MultiSlotExtractionResult {
  nextState: RequirementState;
  extractedFields: string[];
  changeNotes: string[];
  isReset: boolean;
}

export function extractMultiSlotRequirements(
  rawMessage: string,
  currentState: RequirementState,
): MultiSlotExtractionResult {
  const text = rawMessage.trim();
  const lower = text.toLowerCase();

  const isReset =
    lower.includes('làm mới') ||
    lower.includes('bắt đầu lại') ||
    lower.includes('reset cuộc hội thoại') ||
    lower.includes('cấu hình mới hoàn toàn');

  const nextState: RequirementState = isReset
    ? createDefaultRequirementState()
    : {
        ...currentState,
        includePeripherals: [...currentState.includePeripherals],
        pinnedSlots: { ...currentState.pinnedSlots },
        softPreferences: { ...currentState.softPreferences },
        askedQuestions: [...currentState.askedQuestions],
      };

  const extractedFields: string[] = [];
  const changeNotes: string[] = [];

  if (!text) {
    return { nextState, extractedFields, changeNotes, isReset };
  }

  // 1. Budget (relative delta or absolute VND/triệu)
  const deltaDown = lower.match(
    /(?:hạ|giảm|bớt)(?:\s+(?:ngân sách|tầm giá|giá|xuống|đi|bớt|khoảng))*\s+(\d{1,2})\s*(?:tr|triệu|trieu|củ)?/,
  );
  const deltaUp = lower.match(
    /(?:tăng|thêm|nâng)(?:\s+(?:ngân sách|tầm giá|giá|lên|thêm|khoảng))*\s+(\d{1,2})\s*(?:tr|triệu|trieu|củ)?/,
  );
  const absBudget = lower.match(/(\d{1,3}(?:[.,]\d)?)\s*(?:tr|triệu|trieu|củ|m\b)/);

  const baseBudget = nextState.budgetVnd ?? DEFAULT_BUDGET_VND;
  if (deltaDown) {
    const diff = Number(deltaDown[1]) * 1_000_000;
    nextState.budgetVnd = Math.max(8_000_000, baseBudget - diff);
    extractedFields.push('budgetVnd');
    changeNotes.push(`hạ ngân sách xuống khoảng ${Math.round(nextState.budgetVnd / 1_000_000)} triệu`);
  } else if (deltaUp) {
    const diff = Number(deltaUp[1]) * 1_000_000;
    nextState.budgetVnd = Math.min(150_000_000, baseBudget + diff);
    extractedFields.push('budgetVnd');
    changeNotes.push(`tăng ngân sách lên khoảng ${Math.round(nextState.budgetVnd / 1_000_000)} triệu`);
  } else if (absBudget) {
    const millions = Number(absBudget[1]!.replace(',', '.'));
    if (millions >= 5 && millions <= 200) {
      nextState.budgetVnd = Math.round(millions * 1_000_000);
      extractedFields.push('budgetVnd');
      changeNotes.push(`đặt ngân sách ${millions} triệu`);
    }
  }

  // 2. iGPU vs Dedicated GPU
  const wantsIgpu =
    lower.includes('igpu') ||
    lower.includes('đồ họa tích hợp') ||
    lower.includes('không card rời') ||
    lower.includes('bỏ card rời') ||
    lower.includes('không cần card') ||
    lower.includes('văn phòng') ||
    lower.includes('học tập');

  const wantsDedicatedGpu =
    !wantsIgpu &&
    (lower.includes('card rời') ||
      lower.includes('card đồ họa rời') ||
      lower.includes('rtx') ||
      lower.includes('rx ') ||
      lower.includes('chơi game nặng'));

  if (wantsIgpu) {
    nextState.useIgpu = true;
    nextState.workloadId = 'office_igpu';
    extractedFields.push('useIgpu', 'workloadId');
    changeNotes.push('chuyển sang đồ họa tích hợp sẵn trên CPU (không cần card rời)');
  } else if (wantsDedicatedGpu) {
    nextState.useIgpu = false;
    if (!nextState.workloadId || nextState.workloadId === 'office_igpu') {
      nextState.workloadId = 'gaming_2k_aaa';
    }
    extractedFields.push('useIgpu');
    changeNotes.push('bổ sung card đồ họa rời');
  }

  // 3. Workload detection
  if (
    !wantsIgpu &&
    (lower.includes('đồ họa') ||
      lower.includes('render') ||
      lower.includes('premiere') ||
      lower.includes('thiết kế') ||
      lower.includes('dựng phim') ||
      lower.includes('4k'))
  ) {
    nextState.workloadId = 'video_editing_4k';
    nextState.useIgpu = false;
    extractedFields.push('workloadId');
    changeNotes.push('tối ưu cho đồ họa & dựng phim 4K');
  } else if (
    lower.includes('docker') ||
    lower.includes('lập trình') ||
    lower.includes('code') ||
    lower.includes('dev')
  ) {
    nextState.workloadId = 'web_dev_docker';
    extractedFields.push('workloadId');
    changeNotes.push('tối ưu cho lập trình & đa nhiệm');
  } else if (lower.includes('1080') || lower.includes('esport') || lower.includes('valorant') || lower.includes('cs2')) {
    nextState.workloadId = 'gaming_1080p';
    nextState.useIgpu = false;
    extractedFields.push('workloadId');
    changeNotes.push('tối ưu cho Gaming Full HD 1080p');
  } else if ((lower.includes('2k') && !lower.includes('màn')) || lower.includes('aaa') || lower.includes('chơi game')) {
    nextState.workloadId = 'gaming_2k_aaa';
    nextState.useIgpu = false;
    extractedFields.push('workloadId');
    changeNotes.push('tối ưu cho Gaming 2K AAA');
  }

  // 4. Monitor & Tier 3 peripherals
  const peripherals = new Set<PeripheralComponentCategory>(nextState.includePeripherals);
  if (lower.includes('bỏ màn') || lower.includes('không cần màn') || lower.includes('chỉ thùng')) {
    nextState.needsMonitor = false;
    peripherals.delete('MONITOR');
    extractedFields.push('needsMonitor');
    changeNotes.push('bỏ màn hình để dồn toàn bộ ngân sách cho thùng PC');
  } else if (
    lower.includes('màn hình') ||
    lower.includes('màn 2k') ||
    lower.includes('kèm màn') ||
    lower.includes('trọn bộ')
  ) {
    nextState.needsMonitor = true;
    peripherals.add('MONITOR');
    extractedFields.push('needsMonitor');
    changeNotes.push('kèm màn hình phù hợp và cân đối ngân sách tự động');
  }
  if (lower.includes('bàn phím')) {
    peripherals.add('KEYBOARD');
    extractedFields.push('includePeripherals');
  }
  if (lower.includes('chuột')) {
    peripherals.add('MOUSE');
    extractedFields.push('includePeripherals');
  }
  if (lower.includes('tai nghe') || lower.includes('loa')) {
    peripherals.add('AUDIO');
    extractedFields.push('includePeripherals');
  }
  nextState.includePeripherals = [...peripherals];

  // 5. Objective policy
  let nextObjective: ObjectivePolicy | undefined;
  if (lower.includes('êm') || lower.includes('im lặng') || lower.includes('ít ồn')) {
    nextObjective = 'MIN_NOISE';
    changeNotes.push('ưu tiên máy chạy êm ái');
  } else if (lower.includes('nâng cấp')) {
    nextObjective = 'MAX_UPGRADEABILITY';
    changeNotes.push('ưu tiên nền tảng dễ nâng cấp về sau');
  } else if (lower.includes('mạnh nhất') || lower.includes('hiệu năng tối đa')) {
    nextObjective = 'BEST_PERFORMANCE';
    changeNotes.push('ưu tiên hiệu năng tối đa');
  } else if (lower.includes('tiết kiệm') || lower.includes('đáng tiền') || lower.includes('p/p')) {
    nextObjective = 'BEST_VALUE';
    changeNotes.push('ưu tiên tối ưu chi phí');
  } else if (lower.includes('cân bằng')) {
    nextObjective = 'BEST_BALANCED';
    changeNotes.push('ưu tiên cấu hình cân bằng toàn diện');
  }
  if (nextObjective) {
    nextState.objectivePolicy = nextObjective;
    extractedFields.push('objectivePolicy');
  }

  // 6. Soft preferences (brand, color theme)
  if (lower.includes('intel')) {
    nextState.softPreferences.preferredBrand = 'Intel';
    extractedFields.push('preferredBrand');
  } else if (lower.includes('amd') || lower.includes('ryzen')) {
    nextState.softPreferences.preferredBrand = 'AMD';
    extractedFields.push('preferredBrand');
  }
  if (lower.includes('màu trắng') || lower.includes('full trắng') || lower.includes('case trắng')) {
    nextState.softPreferences.colorTheme = 'WHITE';
    extractedFields.push('colorTheme');
  } else if (lower.includes('màu đen') || lower.includes('full đen')) {
    nextState.softPreferences.colorTheme = 'BLACK';
    extractedFields.push('colorTheme');
  }

  return { nextState, extractedFields, changeNotes, isReset };
}

export function applyInterviewAnswer(
  currentState: RequirementState,
  answer: InterviewAnswerInput,
): RequirementState {
  const next: RequirementState = {
    ...currentState,
    includePeripherals: [...currentState.includePeripherals],
    pinnedSlots: { ...currentState.pinnedSlots },
    softPreferences: { ...currentState.softPreferences },
    askedQuestions: currentState.askedQuestions.includes(answer.questionId)
      ? [...currentState.askedQuestions]
      : [...currentState.askedQuestions, answer.questionId],
  };

  if (answer.workloadId) {
    next.workloadId = answer.workloadId;
    if (answer.workloadId === 'office_igpu' && answer.useIgpu === undefined) {
      next.useIgpu = true;
    } else if (answer.useIgpu === undefined) {
      next.useIgpu = false;
    }
  }
  if (answer.useIgpu !== undefined) {
    next.useIgpu = answer.useIgpu;
  }
  if (answer.budgetVnd && answer.budgetVnd > 0) {
    next.budgetVnd = answer.budgetVnd;
  }
  if (answer.objectivePolicy) {
    next.objectivePolicy = answer.objectivePolicy;
  }
  if (answer.needsMonitor !== undefined) {
    next.needsMonitor = answer.needsMonitor;
    const set = new Set<PeripheralComponentCategory>(next.includePeripherals);
    if (answer.needsMonitor) set.add('MONITOR');
    else set.delete('MONITOR');
    next.includePeripherals = [...set];
  }

  return next;
}

export function applyRequirementOverride(
  currentState: RequirementState,
  override: RequirementOverrideInput,
): RequirementState {
  const next: RequirementState = {
    ...currentState,
    includePeripherals: override.includePeripherals
      ? [...override.includePeripherals]
      : [...currentState.includePeripherals],
    pinnedSlots: { ...currentState.pinnedSlots },
    softPreferences: { ...currentState.softPreferences },
    askedQuestions: [...currentState.askedQuestions],
  };
  if (override.budgetVnd !== undefined) next.budgetVnd = override.budgetVnd;
  if (override.workloadId !== undefined) next.workloadId = override.workloadId;
  if (override.objectivePolicy !== undefined) next.objectivePolicy = override.objectivePolicy;
  if (override.useIgpu !== undefined) next.useIgpu = override.useIgpu;
  if (override.needsMonitor !== undefined) {
    next.needsMonitor = override.needsMonitor;
    const set = new Set<PeripheralComponentCategory>(next.includePeripherals);
    if (override.needsMonitor) set.add('MONITOR');
    else set.delete('MONITOR');
    next.includePeripherals = [...set];
  }
  return next;
}

export function getNextInterviewQuestion(state: RequirementState): InterviewQuestion | null {
  if (state.interviewSkipped || state.interviewCompleted) return null;
  if (state.askedQuestions.length >= MAX_INTERVIEW_QUESTIONS) return null;

  const missing: InterviewQuestionId[] = [];
  if (!state.workloadId && !state.askedQuestions.includes('workload')) {
    missing.push('workload');
  }
  if (!state.budgetVnd && !state.askedQuestions.includes('budget')) {
    missing.push('budget');
  }
  if (state.needsMonitor === undefined && !state.askedQuestions.includes('monitor')) {
    missing.push('monitor');
  }

  const nextId = missing[0];
  if (!nextId) return null;

  const stepNumber = Math.min(MAX_INTERVIEW_QUESTIONS, state.askedQuestions.length + 1);

  if (nextId === 'workload') {
    return {
      id: 'workload',
      stepNumber,
      maxSteps: MAX_INTERVIEW_QUESTIONS,
      prompt: 'Bạn dùng bộ máy này cho mục đích chính nào?',
      options: [
        {
          id: 'gaming_2k_aaa',
          label: 'Gaming 2K AAA',
          description: 'Ưu tiên card đồ họa mạnh cho game nặng',
          answer: { questionId: 'workload', workloadId: 'gaming_2k_aaa', useIgpu: false },
        },
        {
          id: 'gaming_1080p',
          label: 'Gaming Full HD 1080p',
          description: 'Tối ưu FPS cao trên chi phí hợp lý',
          answer: { questionId: 'workload', workloadId: 'gaming_1080p', useIgpu: false },
        },
        {
          id: 'video_editing_4k',
          label: 'Đồ họa & Dựng phim 4K',
          description: 'CPU đa nhân + RAM 32GB ổn định',
          answer: { questionId: 'workload', workloadId: 'video_editing_4k', useIgpu: false },
        },
        {
          id: 'web_dev_docker',
          label: 'Lập trình & Đa nhiệm',
          description: 'Mạnh CPU, RAM rộng và SSD tốc độ cao',
          answer: { questionId: 'workload', workloadId: 'web_dev_docker', useIgpu: false },
        },
        {
          id: 'office_igpu',
          label: 'Văn phòng & Học tập (Đồ họa tích hợp)',
          description: 'Tiết kiệm chi phí, vận hành mát mẻ không cần card rời',
          answer: { questionId: 'workload', workloadId: 'office_igpu', useIgpu: true },
        },
      ],
    };
  }

  if (nextId === 'budget') {
    return {
      id: 'budget',
      stepNumber,
      maxSteps: MAX_INTERVIEW_QUESTIONS,
      prompt: 'Mức ngân sách dự kiến của bạn là bao nhiêu?',
      options: [
        { id: '15m', label: 'Khoảng 15 triệu', answer: { questionId: 'budget', budgetVnd: 15_000_000 } },
        { id: '22m', label: 'Khoảng 22 triệu', answer: { questionId: 'budget', budgetVnd: 22_000_000 } },
        { id: '28m', label: 'Khoảng 28 triệu', answer: { questionId: 'budget', budgetVnd: 28_000_000 } },
        { id: '35m', label: 'Khoảng 35 triệu', answer: { questionId: 'budget', budgetVnd: 35_000_000 } },
      ],
    };
  }

  return {
    id: 'monitor',
    stepNumber,
    maxSteps: MAX_INTERVIEW_QUESTIONS,
    prompt: 'Ngân sách trên có cần tính kèm Màn hình không?',
    options: [
      {
        id: 'pc_only',
        label: 'Chỉ thùng PC (dồn 100% ngân sách cho hiệu năng)',
        answer: { questionId: 'monitor', needsMonitor: false },
      },
      {
        id: 'with_monitor',
        label: 'Trọn bộ Thùng PC + Màn hình phù hợp tác vụ',
        answer: { questionId: 'monitor', needsMonitor: true },
      },
    ],
  };
}

// Implements: BR-010 (Strip internal technical/rule codes from customer-facing copy)
export function sanitizeCustomerCopy(text: string): string {
  return text
    .replace(/\bR1[–-]R10\b/gi, 'tiêu chuẩn tương thích phần cứng')
    .replace(/\bR1[–-]R7\b/gi, 'tiêu chuẩn tương thích phần cứng')
    .replace(/\bR8[–-]R10\b/gi, 'tiêu chuẩn mở rộng thùng máy')
    .replace(/\bGrill-Me\b/gi, 'hỏi nhanh nhu cầu')
    .replace(/\bMulti-Slot NLP\b/gi, 'phân tích yêu cầu tự nhiên')
    .replace(/\bNLP\b/g, 'phân tích ngôn ngữ tự nhiên')
    .replace(/\b(?:Two-Phase|2-Phase)\s*(?:Budget\s*Split)?\b/gi, 'cân đối ngân sách PC và màn hình')
    .replace(/\bBUDGET_EXCEEDED\b/g, 'vượt ngân sách dự kiến')
    .replace(/\bNO_CATALOG_SOLUTION\b/g, 'chưa có cấu hình phù hợp trong kho')
    .replace(/\bDATA_INCOMPLETE_ERROR\b/g, 'dữ liệu linh kiện chưa đầy đủ')
    .replace(/\bVERIFIED\b/g, 'đã xác minh tương thích')
    .replace(/\bPARTIAL\b/g, 'kiểm tra một phần')
    .replace(/\bACID\b/g, 'đảm bảo an toàn đơn hàng')
    .replace(/\bSolver\b/g, 'bộ tối ưu cấu hình')
    .replace(/\s{2,}/g, ' ')
    .trim();
}
