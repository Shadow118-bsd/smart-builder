// Implements: BR-007, BR-010, FR-002, FR-004
import type {
  ComponentRecord,
  ExpansionComponentCategory,
  PeripheralComponentCategory,
  WorkloadRecord,
} from '../../catalog/contracts/index.js';
import type { BuildSnapshotDto } from '../../buildHistory/contracts/index.js';
import type { ObjectivePolicy } from '../../scoring/index.js';
import type {
  InterviewAnswerInput,
  InterviewQuestion,
  InterviewQuestionId,
  RequirementOverrideInput,
  RequirementState,
  SuggestedAction,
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
  graphic_design_2d: 'Thiết kế Đồ họa 2D (Ps / Ai / Figma)',
  '3d_render_ai': '3D Kiến trúc & AI Local',
};

export function createDefaultRequirementState(): RequirementState {
  return {
    objectivePolicy: 'BEST_BALANCED',
    includeAddons: [],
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
    includeAddons: Array.isArray(obj.includeAddons) ? obj.includeAddons : [],
    addonSpecs: Array.isArray(obj.addonSpecs) ? obj.addonSpecs : [],
    includePeripherals: Array.isArray(obj.includePeripherals) ? obj.includePeripherals : [],
    experienceFilters:
      obj.experienceFilters && typeof obj.experienceFilters === 'object'
        ? obj.experienceFilters
        : undefined,
    pinnedSlots: obj.pinnedSlots && typeof obj.pinnedSlots === 'object' ? obj.pinnedSlots : {},
    mentionedPartIds: Array.isArray(obj.mentionedPartIds) ? obj.mentionedPartIds : undefined,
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
        includeAddons: [...(currentState.includeAddons ?? [])],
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
    (lower.includes('blender') ||
      lower.includes('3ds max') ||
      lower.includes('lumion') ||
      lower.includes('kiến trúc') ||
      lower.includes('ai local') ||
      lower.includes('stable diffusion') ||
      lower.includes('llm local'))
  ) {
    nextState.workloadId = '3d_render_ai';
    nextState.useIgpu = false;
    extractedFields.push('workloadId');
    changeNotes.push('tối ưu cho 3D kiến trúc & AI cục bộ (ưu tiên GPU CUDA VRAM lớn)');
  } else if (
    !wantsIgpu &&
    (lower.includes('photoshop') ||
      lower.includes('illustrator') ||
      lower.includes('figma') ||
      lower.includes('thiết kế đồ họa') ||
      lower.includes('đồ họa 2d'))
  ) {
    nextState.workloadId = 'graphic_design_2d';
    nextState.useIgpu = false;
    extractedFields.push('workloadId');
    changeNotes.push('tối ưu cho thiết kế đồ họa 2D & màn hình chuẩn màu');
  } else if (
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
  if (/bỏ\s+(?:bàn\s+)?phím|không\s+cần\s+(?:bàn\s+)?phím/i.test(lower)) {
    peripherals.delete('KEYBOARD');
    extractedFields.push('includePeripherals');
    changeNotes.push('bỏ bàn phím');
  } else if (lower.includes('bàn phím')) {
    peripherals.add('KEYBOARD');
    extractedFields.push('includePeripherals');
    changeNotes.push('thêm bàn phím');
  }
  if (/bỏ\s+chuột|không\s+cần\s+chuột/i.test(lower)) {
    peripherals.delete('MOUSE');
    extractedFields.push('includePeripherals');
    changeNotes.push('bỏ chuột');
  } else if (lower.includes('chuột')) {
    peripherals.add('MOUSE');
    extractedFields.push('includePeripherals');
    changeNotes.push('thêm chuột');
  }
  if (/bỏ\s+(?:tai\s+nghe|loa)|không\s+cần\s+(?:tai\s+nghe|loa)/i.test(lower)) {
    peripherals.delete('AUDIO');
    extractedFields.push('includePeripherals');
    changeNotes.push('bỏ tai nghe / loa');
  } else if (lower.includes('tai nghe') || lower.includes('loa')) {
    peripherals.add('AUDIO');
    extractedFields.push('includePeripherals');
    changeNotes.push('thêm tai nghe / loa');
  }
  nextState.includePeripherals = [...peripherals];

  // 4B. Tier 2 internal expansion (HDD, CASE_FAN, EXPANSION_CARD)
  const addons = new Set<ExpansionComponentCategory>(nextState.includeAddons ?? []);
  if (/bỏ\s+(?:ổ\s+)?hdd|không\s+cần\s+(?:ổ\s+)?hdd/i.test(lower)) {
    addons.delete('HDD');
    extractedFields.push('includeAddons');
    changeNotes.push('bỏ ổ cứng HDD');
  } else if (/\bhdd\b|ổ\s+cứng\s+lưu\s+trữ|ổ\s+lưu\s+trữ/i.test(lower)) {
    addons.add('HDD');
    extractedFields.push('includeAddons');
    changeNotes.push('thêm ổ cứng HDD lưu trữ');
  }
  if (/bỏ\s+quạt|không\s+cần\s+quạt/i.test(lower)) {
    addons.delete('CASE_FAN');
    extractedFields.push('includeAddons');
    changeNotes.push('bỏ quạt thùng máy');
  } else if (/quạt\s+case|quạt\s+thùng|thêm\s+quạt/i.test(lower)) {
    addons.add('CASE_FAN');
    extractedFields.push('includeAddons');
    changeNotes.push('thêm quạt thùng máy');
  }
  if (/bỏ\s+card\s+(?:wi-?fi|mở\s+rộng)/i.test(lower)) {
    addons.delete('EXPANSION_CARD');
    extractedFields.push('includeAddons');
    changeNotes.push('bỏ card mở rộng');
  } else if (/card\s+wi-?fi|thêm\s+wi-?fi|card\s+mở\s+rộng|capture\s+card|card\s+thu\s+hình/i.test(lower)) {
    addons.add('EXPANSION_CARD');
    extractedFields.push('includeAddons');
    changeNotes.push('thêm card mở rộng / Wi-Fi');
  }
  nextState.includeAddons = [...addons];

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

  // 7. Experience-to-Spec mapping (zero-tech natural language desires)
  const expFilters = { ...(nextState.experienceFilters ?? {}) };
  let expChanged = false;
  if (/màn\s+(?:hình\s+)?(?:sắc\s+nét|chuẩn\s+màu|đẹp|chuyên\s+thiết\s+kế|làm\s+màu)|chuẩn\s+màu|srgb/i.test(lower)) {
    expFilters.minMonitorResolution = /4k/i.test(lower) ? '4K' : '2K';
    expFilters.minMonitorSrgb = 99;
    expFilters.preferIps = true;
    expChanged = true;
    if (!/bỏ\s+màn|không\s+cần\s+màn/i.test(lower)) {
      peripherals.add('MONITOR');
      nextState.includePeripherals = [...peripherals];
      nextState.needsMonitor = true;
    }
    changeNotes.push('ưu tiên màn hình sắc nét chuẩn màu (IPS, >=99% sRGB)');
  }
  if (/màn\s+(?:hình\s+)?(?:mượt|chơi\s+game|tần\s+số\s+quét\s+cao)|144hz|165hz|180hz|240hz/i.test(lower)) {
    expFilters.minMonitorRefreshHz = 144;
    expFilters.preferIps = true;
    expChanged = true;
    if (!/bỏ\s+màn|không\s+cần\s+màn/i.test(lower)) {
      peripherals.add('MONITOR');
      nextState.includePeripherals = [...peripherals];
      nextState.needsMonitor = true;
    }
    changeNotes.push('ưu tiên màn hình tần số quét cao mượt mà (>=144Hz)');
  }
  if (/chuột\s+(?:mượt|nhẹ|không\s+dây|công\s+thái|dễ\s+dùng|đỡ\s+mỏi)/i.test(lower)) {
    expFilters.preferErgonomicMouse = true;
    expChanged = true;
    if (!/bỏ\s+chuột|không\s+cần\s+chuột/i.test(lower)) {
      peripherals.add('MOUSE');
      nextState.includePeripherals = [...peripherals];
    }
    changeNotes.push('ưu tiên chuột nhẹ, mượt dễ dùng');
  }
  if (/phòng\s+ngủ|chạy\s+êm|ít\s+ồn|yên\s+tĩnh/i.test(lower)) {
    expFilters.preferQuiet = true;
    expChanged = true;
    if (!nextObjective) {
      nextState.objectivePolicy = 'MIN_NOISE';
      extractedFields.push('objectivePolicy');
    }
    changeNotes.push('ưu tiên máy chạy êm, ít ồn');
  }
  if (expChanged) {
    nextState.experienceFilters = expFilters;
    extractedFields.push('experienceFilters');
  }

  // 8. Structured Tier 2 Addon quantities/capacities (e.g. "HDD 2TB", "3 quạt case")
  const addonSpecs = [...(nextState.addonSpecs ?? [])];
  const hddCapMatch = lower.match(/(?:hdd|ổ\s+(?:lưu|cứng)\s+(?:lưu\s+trữ\s+)?)\s*(\d+)\s*tb/i);
  if (hddCapMatch) {
    const capGb = Number(hddCapMatch[1]) * 1000;
    const idx = addonSpecs.findIndex((s) => s.category === 'HDD');
    if (idx >= 0) addonSpecs[idx] = { ...addonSpecs[idx]!, minCapacityGb: capGb };
    else addonSpecs.push({ category: 'HDD', minCapacityGb: capGb, quantity: 1 });
    addons.add('HDD');
    nextState.includeAddons = [...addons];
    nextState.addonSpecs = addonSpecs;
    extractedFields.push('addonSpecs');
    changeNotes.push(`yêu cầu ổ lưu trữ HDD tối thiểu ${hddCapMatch[1]}TB`);
  }
  const fanQtyMatch = lower.match(/(\d)\s*(?:cái\s+)?quạt(?:\s+(?:case|thùng|tản))?/i);
  if (fanQtyMatch) {
    const qty = Math.min(6, Math.max(1, Number(fanQtyMatch[1])));
    const idx = addonSpecs.findIndex((s) => s.category === 'CASE_FAN');
    if (idx >= 0) addonSpecs[idx] = { ...addonSpecs[idx]!, quantity: qty };
    else addonSpecs.push({ category: 'CASE_FAN', quantity: qty });
    addons.add('CASE_FAN');
    nextState.includeAddons = [...addons];
    nextState.addonSpecs = addonSpecs;
    extractedFields.push('addonSpecs');
    changeNotes.push(`yêu cầu lắp ${qty} quạt thùng máy`);
  }

  return { nextState, extractedFields, changeNotes, isReset };
}

/**
 * Matches natural customer mentions of hardware (e.g. "rtx 4070 super", "i5-14600k", "h610", "rx 6600")
 * against the active DB catalog without matching generic words.
 */
export function resolveMentionedParts(
  rawMessage: string,
  activeComponents: ComponentRecord[],
): ComponentRecord[] {
  const lower = rawMessage.toLowerCase();
  if (lower.trim().length < 3) return [];

  const matchedByCat = new Map<string, { part: ComponentRecord; score: number }>();

  const modelPatterns: Array<{ regex: RegExp; matchText: (c: ComponentRecord) => boolean; score: number }> = [
    // GPUs
    { regex: /\brtx\s*4070\s*super\b|\b4070\s*super\b|\b4070s\b/i, matchText: (c) => c.category === 'GPU' && /4070\s*super/i.test(c.name), score: 10 },
    { regex: /\brtx\s*4070\b(?!\s*(super|ti))/i, matchText: (c) => c.category === 'GPU' && /4070/i.test(c.name), score: 8 },
    { regex: /\brtx\s*4060\s*ti\b|\b4060\s*ti\b/i, matchText: (c) => c.category === 'GPU' && /4060\s*ti/i.test(c.name), score: 10 },
    { regex: /\brtx\s*4060\b(?!\s*ti)/i, matchText: (c) => c.category === 'GPU' && /4060(?!\s*ti)/i.test(c.name), score: 9 },
    { regex: /\brtx\s*3060\b(?!\s*ti)/i, matchText: (c) => c.category === 'GPU' && /3060(?!\s*ti)/i.test(c.name), score: 9 },
    { regex: /\brtx\s*3050\b/i, matchText: (c) => c.category === 'GPU' && /3050/i.test(c.name), score: 9 },
    { regex: /\brx\s*7700\s*xt\b|\b7700\s*xt\b/i, matchText: (c) => c.category === 'GPU' && /7700\s*xt/i.test(c.name), score: 10 },
    { regex: /\brx\s*6600\b/i, matchText: (c) => c.category === 'GPU' && /6600/i.test(c.name), score: 9 },
    // CPUs
    { regex: /\b14700kf?\b/i, matchText: (c) => c.category === 'CPU' && /14700/i.test(c.name), score: 10 },
    { regex: /\b14600kf?\b/i, matchText: (c) => c.category === 'CPU' && /14600/i.test(c.name), score: 10 },
    { regex: /\b13400f?\b/i, matchText: (c) => c.category === 'CPU' && /13400/i.test(c.name), score: 10 },
    { regex: /\b12400f\b/i, matchText: (c) => c.category === 'CPU' && /12400f/i.test(c.name), score: 10 },
    { regex: /\b12400\b(?!f)/i, matchText: (c) => c.category === 'CPU' && /12400(?!f)/i.test(c.name), score: 9 },
    { regex: /\b7700\b/i, matchText: (c) => c.category === 'CPU' && /7700/i.test(c.name), score: 9 },
    { regex: /\b7600\b/i, matchText: (c) => c.category === 'CPU' && /7600/i.test(c.name), score: 9 },
    { regex: /\b8600g\b/i, matchText: (c) => c.category === 'CPU' && /8600g/i.test(c.name), score: 10 },
    { regex: /\b5600\b/i, matchText: (c) => c.category === 'CPU' && /5600/i.test(c.name), score: 9 },
    // Chipsets / Mainboards
    { regex: /\bh610m?\b/i, matchText: (c) => c.category === 'MAINBOARD' && /h610/i.test(c.name), score: 8 },
    { regex: /\bb760m?\b/i, matchText: (c) => c.category === 'MAINBOARD' && /b760/i.test(c.name), score: 8 },
    { regex: /\bb650m?\b/i, matchText: (c) => c.category === 'MAINBOARD' && /b650/i.test(c.name), score: 8 },
    { regex: /\bb550m?\b/i, matchText: (c) => c.category === 'MAINBOARD' && /b550/i.test(c.name), score: 8 },
    { regex: /\ba520m?\b/i, matchText: (c) => c.category === 'MAINBOARD' && /a520/i.test(c.name), score: 8 },
    { regex: /\bz790\b/i, matchText: (c) => c.category === 'MAINBOARD' && /z790/i.test(c.name), score: 8 },
  ];

  for (const pat of modelPatterns) {
    if (!pat.regex.test(lower)) continue;
    const hit = activeComponents
      .filter((c) => c.isActive && c.stockQuantity > 0 && pat.matchText(c))
      .sort((a, b) => a.priceVnd - b.priceVnd)[0];
    if (hit) {
      const prev = matchedByCat.get(hit.category);
      if (!prev || pat.score > prev.score) {
        matchedByCat.set(hit.category, { part: hit, score: pat.score });
      }
    }
  }

  // Also check explicit SKU, distinctive product substring, and dynamic alphanumeric model tokens
  // so newly added Admin catalog items (e.g. "9800X3D", "B850M", "RTX 5070 Ti") match automatically.
  const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const STOP_MODEL_TOKEN_RE =
    /^(?:ddr[345]|gddr[567]x?|lpddr[45]x?|pcie\s*[345](?:\.\d)?|gen\s*[345]|sata\s*[23]?|m\.?2|cl\d+|nvme|argb|rgb|wifi\d?e?|wi-fi\d?|matx|atx|itx|e-?atx|aio|pwm|fhd|qhd|uhd|\d+(?:gb|tb|mb|mhz|ghz|hz|mm|w|v|a|pin|k|p|rpm|db|nm|ms|inch)|[1234]x\d+(?:gb)?|r\d+(?:\.\d+)?|v\d+(?:\.\d+)?|x\d{1,2}|s\d|m\d)$/i;
  const hasBoundaryMatch = (haystack: string, phrase: string): boolean => {
    const pattern = new RegExp(`(?<![a-z0-9])${escapeRegex(phrase)}(?![a-z0-9])`, 'i');
    return pattern.test(haystack);
  };
  const considerMatch = (part: ComponentRecord, score: number) => {
    const prev = matchedByCat.get(part.category);
    if (!prev || score > prev.score || (score === prev.score && part.priceVnd < prev.part.priceVnd)) {
      matchedByCat.set(part.category, { part, score });
    }
  };

  for (const c of activeComponents) {
    if (!c.isActive || c.stockQuantity <= 0) continue;
    if (c.externalSku && c.externalSku.length >= 6 && lower.includes(c.externalSku.toLowerCase())) {
      considerMatch(c, 15);
      continue;
    }
    const cleanName = c.name.toLowerCase().trim();
    if (cleanName.length >= 10 && lower.includes(cleanName)) {
      considerMatch(c, 14);
      continue;
    }

    // Dynamic compound GPU/CPU model phrases (e.g. "rtx 5070 ti", "rx 7800 xt", "i7 14700k")
    const compoundRe =
      /\b(?:rtx|gtx|rx|arc)\s+[a-z]?\d{3,4}(?:\s*(?:ti\s*super|super|ti|xtx|xt))?\b/gi;
    const compoundMatches = c.name.match(compoundRe) ?? [];
    let matchedDynamic = false;
    for (const rawPhrase of compoundMatches) {
      const normalizedPhrase = rawPhrase.toLowerCase().replace(/\s+/g, ' ').trim();
      const flexiblePattern = new RegExp(
        `(?<![a-z0-9])${normalizedPhrase.split(' ').map(escapeRegex).join('\\s*')}(?![a-z0-9])`,
        'i',
      );
      if (flexiblePattern.test(lower)) {
        // Prefer exact suffix specificity (e.g. "rtx 5070 ti" beats "rtx 5070")
        const specificityBonus = /super|ti|xtx|xt/i.test(normalizedPhrase) ? 1 : 0;
        considerMatch(c, 11 + specificityBonus);
        matchedDynamic = true;
      }
    }
    if (matchedDynamic) continue;

    // Single distinctive alphanumeric model tokens (e.g. "9800x3d", "7950x3d", "b850m", "b850", "x870", "z890", "5070ti")
    const rawTokens = c.name.split(/[^a-zA-Z0-9]+/).filter(Boolean);
    for (const tok of rawTokens) {
      const tLower = tok.toLowerCase();
      if (tLower.length < 4 || tLower.length > 12) continue;
      if (!/[a-z]/.test(tLower) || !/\d/.test(tLower)) continue;
      if (STOP_MODEL_TOKEN_RE.test(tLower)) continue;

      if (hasBoundaryMatch(lower, tLower)) {
        considerMatch(c, 9);
        continue;
      }

      // Mainboard chipset base tolerance: "B850M" in catalog also matches user typing "B850"
      if (c.category === 'MAINBOARD' && /^[abxz]\d{3}m$/i.test(tLower)) {
        const baseChipset = tLower.slice(0, -1);
        if (hasBoundaryMatch(lower, baseChipset)) {
          considerMatch(c, 8);
        }
      }
    }
  }

  return [...matchedByCat.values()].map((v) => v.part);
}

export function applyInterviewAnswer(
  currentState: RequirementState,
  answer: InterviewAnswerInput,
): RequirementState {
  const next: RequirementState = {
    ...currentState,
    includeAddons: [...(currentState.includeAddons ?? [])],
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
    includeAddons: override.includeAddons
      ? [...override.includeAddons]
      : [...(currentState.includeAddons ?? [])],
    addonSpecs: override.addonSpecs
      ? [...override.addonSpecs]
      : currentState.addonSpecs
        ? [...currentState.addonSpecs]
        : [],
    includePeripherals: override.includePeripherals
      ? [...override.includePeripherals]
      : [...currentState.includePeripherals],
    experienceFilters: override.experienceFilters
      ? { ...(currentState.experienceFilters ?? {}), ...override.experienceFilters }
      : currentState.experienceFilters
        ? { ...currentState.experienceFilters }
        : undefined,
    pinnedSlots: override.clearPinnedSlots
      ? { ...(override.pinnedSlots ?? {}) }
      : { ...currentState.pinnedSlots, ...(override.pinnedSlots ?? {}) },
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

export function getNextInterviewQuestion(
  state: RequirementState,
  dynamicWorkloads?: WorkloadRecord[],
): InterviewQuestion | null {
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
    const dynamicOptions =
      dynamicWorkloads && dynamicWorkloads.length > 0
        ? dynamicWorkloads.map((wl) => {
            const igpuDefault = wl.minVramGb === 0 && wl.alphaCpu >= 0.75;
            return {
              id: wl.id,
              label: wl.name,
              description: wl.description,
              answer: {
                questionId: 'workload' as const,
                workloadId: wl.id,
                useIgpu: igpuDefault,
              },
            };
          })
        : null;

    return {
      id: 'workload',
      stepNumber,
      maxSteps: MAX_INTERVIEW_QUESTIONS,
      prompt: 'Bạn dùng bộ máy này cho mục đích chính nào?',
      options: dynamicOptions ?? [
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
          id: 'graphic_design_2d',
          label: 'Thiết kế Đồ họa 2D',
          description: 'Photoshop, Illustrator, Figma kèm màn chuẩn màu',
          answer: { questionId: 'workload', workloadId: 'graphic_design_2d', useIgpu: false },
        },
        {
          id: '3d_render_ai',
          label: '3D Kiến trúc & AI Local',
          description: 'GPU CUDA VRAM lớn cho Blender, Lumion, AI cục bộ',
          answer: { questionId: 'workload', workloadId: '3d_render_ai', useIgpu: false },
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

// Implements: Context-aware iterative suggestions derived from the current build & live catalog
function ceilMillion(vnd: number): number {
  return Math.ceil(vnd / 1_000_000) * 1_000_000;
}

export function buildSuggestedActions(params: {
  state: RequirementState;
  build: BuildSnapshotDto;
  workload: WorkloadRecord;
  catalogParts: ComponentRecord[];
}): SuggestedAction[] {
  const { state, build, workload, catalogParts } = params;
  const byId = new Map(catalogParts.map((p) => [p.id, p]));
  const inStock = catalogParts.filter((p) => p.isActive && p.priceVnd > 0 && p.stockQuantity > 0);
  const minPriceOf = (cat: string): number | null => {
    const items = inStock.filter((p) => p.category === cat);
    if (items.length === 0) return null;
    return Math.min(...items.map((p) => p.priceVnd));
  };

  const budget = state.budgetVnd ?? build.totalPriceVnd;
  const remaining = Math.max(0, budget - build.totalPriceVnd);
  const currentAddons = new Set<ExpansionComponentCategory>(state.includeAddons ?? []);
  const currentPeriphs = new Set<PeripheralComponentCategory>(state.includePeripherals ?? []);

  const baseOverride = (): RequirementOverrideInput => ({
    budgetVnd: budget,
    workloadId: state.workloadId ?? build.workloadId,
    objectivePolicy: state.objectivePolicy,
    useIgpu: state.useIgpu ?? build.useIgpu,
    needsMonitor: currentPeriphs.has('MONITOR'),
    includeAddons: [...currentAddons],
    includePeripherals: [...currentPeriphs],
  });

  const findPart = (cat: string): ComponentRecord | undefined => {
    const slot = build.slots.find((s) => s.category === cat);
    return slot ? byId.get(slot.componentId) : undefined;
  };

  const ssdPart = findPart('SSD');
  const ramPart = findPart('RAM');
  const gpuPart = findPart('GPU');
  const mainPart = findPart('MAINBOARD');
  const metrics = build.scores.metrics;

  const actions: SuggestedAction[] = [];
  const pushUnique = (action: SuggestedAction) => {
    if (actions.length >= 4 || actions.some((a) => a.id === action.id)) return;
    actions.push(action);
  };

  // 1. Small SSD (<= 512GB) & no HDD yet
  const minHdd = minPriceOf('HDD');
  if (ssdPart && (ssdPart.ssdCapacityGb ?? 0) > 0 && (ssdPart.ssdCapacityGb ?? 0) <= 512 && !currentAddons.has('HDD') && minHdd !== null) {
    const nextAddons = [...currentAddons, 'HDD' as const];
    const targetBudget = remaining >= minHdd ? budget : ceilMillion(build.totalPriceVnd + minHdd);
    const label =
      remaining >= minHdd
        ? '+ Thêm ổ HDD lưu trữ'
        : `Lên ${Math.round(targetBudget / 1_000_000)}tr thêm ổ HDD`;
    pushUnique({
      id: 'add_hdd',
      label,
      userMessage: label,
      requirementOverride: { ...baseOverride(), budgetVnd: targetBudget, includeAddons: nextAddons },
    });
  }

  // 2. High noise (>= 40 dB) & not yet MIN_NOISE
  if (metrics && metrics.noiseDb >= 40 && state.objectivePolicy !== 'MIN_NOISE') {
    pushUnique({
      id: 'optimize_quiet',
      label: 'Tối ưu máy chạy êm hơn',
      userMessage: 'Tối ưu máy chạy êm hơn',
      requirementOverride: { ...baseOverride(), objectivePolicy: 'MIN_NOISE' },
    });
  }

  // 3. Low RAM vs workload or GPU bottleneck / low VRAM on demanding workloads
  const ramGb = ramPart?.ramCapacityGb ?? 0;
  const vramGb = gpuPart?.vramGb ?? 0;
  const needsMorePower =
    (ramGb > 0 && ramGb < workload.minRamGb) ||
    metrics?.bottleneckSide === 'GPU' ||
    (!build.useIgpu && vramGb > 0 && vramGb <= 8 && (workload.minVramGb >= 10 || workload.id === 'gaming_2k_aaa' || workload.id === '3d_render_ai'));
  if (needsMorePower) {
    const nextBudget = budget + 3_000_000;
    pushUnique({
      id: 'boost_budget_3m',
      label: 'Tăng +3tr nâng hiệu năng',
      userMessage: `Tăng ngân sách lên ${Math.round(nextBudget / 1_000_000)} triệu để nâng hiệu năng`,
      requirementOverride: {
        ...baseOverride(),
        budgetVnd: nextBudget,
        objectivePolicy: 'BEST_PERFORMANCE',
      },
    });
  }

  // 4. Mainboard lacks integrated Wi-Fi & no expansion card yet
  const minCard = minPriceOf('EXPANSION_CARD');
  if (mainPart?.hasIntegratedWifi === false && !currentAddons.has('EXPANSION_CARD') && minCard !== null) {
    const nextAddons = [...currentAddons, 'EXPANSION_CARD' as const];
    const targetBudget = remaining >= minCard ? budget : ceilMillion(build.totalPriceVnd + minCard);
    const label =
      remaining >= minCard
        ? '+ Thêm card Wi-Fi rời'
        : `Lên ${Math.round(targetBudget / 1_000_000)}tr thêm Wi-Fi`;
    pushUnique({
      id: 'add_wifi_card',
      label,
      userMessage: label,
      requirementOverride: { ...baseOverride(), budgetVnd: targetBudget, includeAddons: nextAddons },
    });
  }

  // 5. No monitor yet — compute feasible budget matching the workload's target monitor tier
  const monitors = inStock.filter((p) => p.category === 'MONITOR');
  const minMonitorPriceForWorkload = (): number | null => {
    if (monitors.length === 0) return null;
    const sorted = [...monitors].sort((a, b) => a.priceVnd - b.priceVnd);
    if (
      workload.id === 'gaming_2k_aaa' ||
      workload.id === 'video_editing_4k' ||
      workload.id === '3d_render_ai'
    ) {
      const highRes = sorted.find((m) =>
        /2K|1440|QHD|4K|2160|UHD/i.test(m.resolution ?? ''),
      );
      if (highRes) return highRes.priceVnd;
    } else if (workload.id === 'graphic_design_2d') {
      const colorAcc = sorted.find((m) => (m.srgbCoverage ?? 0) >= 99);
      if (colorAcc) return colorAcc.priceVnd;
    } else if (workload.id === 'gaming_1080p') {
      const highHz = sorted.find((m) => (m.refreshRateHz ?? 0) >= 144);
      if (highHz) return highHz.priceVnd;
    }
    return sorted[0]!.priceVnd;
  };
  const minMon = minMonitorPriceForWorkload();
  if (!currentPeriphs.has('MONITOR') && minMon !== null) {
    const nextPeriphs = [...currentPeriphs, 'MONITOR' as const];
    const targetBudget = remaining >= minMon ? budget : ceilMillion(build.totalPriceVnd + minMon);
    const label =
      remaining >= minMon
        ? '+ Kèm màn hình phù hợp'
        : `Lên ${Math.round(targetBudget / 1_000_000)}tr kèm màn hình`;
    pushUnique({
      id: 'add_monitor',
      label,
      userMessage: label,
      requirementOverride: {
        ...baseOverride(),
        budgetVnd: targetBudget,
        needsMonitor: true,
        includePeripherals: nextPeriphs,
      },
    });
  } else if (currentPeriphs.has('MONITOR') && (!currentPeriphs.has('KEYBOARD') || !currentPeriphs.has('MOUSE'))) {
    // 6. Already has monitor — suggest keyboard + mouse if available
    const minKb = currentPeriphs.has('KEYBOARD') ? 0 : (minPriceOf('KEYBOARD') ?? -1);
    const minMouse = currentPeriphs.has('MOUSE') ? 0 : (minPriceOf('MOUSE') ?? -1);
    if (minKb >= 0 && minMouse >= 0) {
      const addCost = minKb + minMouse;
      const nextPeriphs = Array.from(new Set<PeripheralComponentCategory>([...currentPeriphs, 'KEYBOARD', 'MOUSE']));
      const targetBudget = remaining >= addCost ? budget : ceilMillion(build.totalPriceVnd + addCost);
      const label =
        remaining >= addCost
          ? '+ Thêm phím & chuột'
          : `Lên ${Math.round(targetBudget / 1_000_000)}tr thêm phím & chuột`;
      pushUnique({
        id: 'add_kb_mouse',
        label,
        userMessage: label,
        requirementOverride: { ...baseOverride(), budgetVnd: targetBudget, includePeripherals: nextPeriphs },
      });
    }
  }

  // 7. Safe budget reduction ONLY when budget has real headroom above minimum PC price
  const minSafeBudget = build.useIgpu ? 13_000_000 : 19_000_000;
  if (budget >= minSafeBudget) {
    const lowerBudget = budget - 3_000_000;
    pushUnique({
      id: 'reduce_budget_3m',
      label: 'Hạ ngân sách 3 triệu',
      userMessage: `Hạ ngân sách xuống ${Math.round(lowerBudget / 1_000_000)} triệu`,
      requirementOverride: { ...baseOverride(), budgetVnd: lowerBudget },
    });
  }

  // 8. Contrast fillers
  if (state.objectivePolicy !== 'MAX_UPGRADEABILITY') {
    pushUnique({
      id: 'optimize_upgrade',
      label: 'Ưu tiên dễ nâng cấp',
      userMessage: 'Ưu tiên nền tảng dễ nâng cấp về sau',
      requirementOverride: { ...baseOverride(), objectivePolicy: 'MAX_UPGRADEABILITY' },
    });
  }
  if (build.useIgpu) {
    const dgpuBudget = Math.max(budget, 18_000_000);
    pushUnique({
      id: 'add_dgpu',
      label: `Lên ${Math.round(dgpuBudget / 1_000_000)}tr gắn card rời`,
      userMessage: `Gắn thêm card đồ họa rời tầm ${Math.round(dgpuBudget / 1_000_000)} triệu`,
      requirementOverride: {
        ...baseOverride(),
        budgetVnd: dgpuBudget,
        useIgpu: false,
        workloadId: workload.id === 'office_igpu' ? 'gaming_1080p' : workload.id,
      },
    });
  }

  return actions.slice(0, 4);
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
