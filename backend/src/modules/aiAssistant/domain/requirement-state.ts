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
  gaming_1080p: 'Gaming eSports / Full HD',
  gaming_2k_aaa: 'Gaming 2K / Đồ họa nặng',
  video_editing_4k: 'Dựng phim & Hậu kỳ Video',
  web_dev_docker: 'Lập trình, CNTT & Đa nhiệm',
  office_igpu: 'Văn phòng & Học tập cơ bản',
  graphic_design_2d: 'Thiết kế 2D & Sáng tạo nội dung',
  '3d_render_ai': 'Kỹ thuật 3D, Kiến trúc & AI',
};

interface DomainTaxonomyRule {
  workloadId: string;
  forceIgpu?: boolean;
  terms: Array<{ pattern: string; label: string }>;
}

const DOMAIN_TAXONOMY: DomainTaxonomyRule[] = [
  {
    workloadId: '3d_render_ai',
    forceIgpu: false,
    terms: [
      { pattern: 'kiến trúc', label: 'kiến trúc' },
      { pattern: 'nội thất', label: 'nội thất' },
      { pattern: 'xây dựng', label: 'xây dựng' },
      { pattern: 'kết cấu', label: 'kết cấu' },
      { pattern: 'cơ khí', label: 'cơ khí' },
      { pattern: 'kỹ thuật 3d', label: 'kỹ thuật 3D' },
      { pattern: 'mô phỏng 3d', label: 'mô phỏng 3D' },
      { pattern: 'autocad', label: 'AutoCAD' },
      { pattern: 'revit', label: 'Revit' },
      { pattern: 'sketchup', label: 'SketchUp' },
      { pattern: 'lumion', label: 'Lumion' },
      { pattern: 'v-ray', label: 'V-Ray' },
      { pattern: 'vray', label: 'V-Ray' },
      { pattern: 'enscape', label: 'Enscape' },
      { pattern: 'corona', label: 'Corona Render' },
      { pattern: 'solidworks', label: 'SolidWorks' },
      { pattern: 'catia', label: 'CATIA' },
      { pattern: 'inventor', label: 'Inventor' },
      { pattern: 'ansys', label: 'Ansys' },
      { pattern: 'blender', label: 'Blender' },
      { pattern: '3ds max', label: '3ds Max' },
      { pattern: '3dsmax', label: '3ds Max' },
      { pattern: 'maya', label: 'Maya' },
      { pattern: 'cinema 4d', label: 'Cinema 4D' },
      { pattern: 'c4d', label: 'Cinema 4D' },
      { pattern: 'houdini', label: 'Houdini' },
      { pattern: 'zbrush', label: 'ZBrush' },
      { pattern: 'unreal engine', label: 'Unreal Engine' },
      { pattern: 'ue5', label: 'UE5' },
      { pattern: 'ai local', label: 'AI local' },
      { pattern: 'stable diffusion', label: 'Stable Diffusion' },
      { pattern: 'comfyui', label: 'ComfyUI' },
      { pattern: 'ollama', label: 'Ollama' },
      { pattern: 'llm local', label: 'LLM local' },
      { pattern: 'machine learning', label: 'Machine Learning' },
      { pattern: 'deep learning', label: 'Deep Learning' },
      { pattern: 'pytorch', label: 'PyTorch' },
      { pattern: 'tensorflow', label: 'TensorFlow' },
      { pattern: 'train ai', label: 'train AI' },
      { pattern: 'khoa học dữ liệu', label: 'khoa học dữ liệu' },
      { pattern: 'data science', label: 'Data Science' },
    ],
  },
  {
    workloadId: 'video_editing_4k',
    forceIgpu: false,
    terms: [
      { pattern: 'premiere', label: 'Premiere' },
      { pattern: 'davinci', label: 'DaVinci Resolve' },
      { pattern: 'after effects', label: 'After Effects' },
      { pattern: 'after effect', label: 'After Effects' },
      { pattern: 'adobe ae', label: 'After Effects' },
      { pattern: 'dùng ae', label: 'After Effects' },
      { pattern: 'chạy ae', label: 'After Effects' },
      { pattern: 'làm ae', label: 'After Effects' },
      { pattern: 'capcut', label: 'CapCut' },
      { pattern: 'final cut', label: 'Final Cut' },
      { pattern: 'sony vegas', label: 'Sony Vegas' },
      { pattern: 'filmora', label: 'Filmora' },
      { pattern: 'camtasia', label: 'Camtasia' },
      { pattern: 'dựng phim', label: 'dựng phim' },
      { pattern: 'hậu kỳ', label: 'hậu kỳ video' },
      { pattern: 'edit video', label: 'edit video' },
      { pattern: 'chỉnh sửa video', label: 'chỉnh sửa video' },
      { pattern: 'làm video', label: 'làm video' },
      { pattern: 'làm youtube', label: 'làm YouTube' },
      { pattern: 'làm tiktok', label: 'làm TikTok' },
      { pattern: 'motion graphic', label: 'motion graphic' },
      { pattern: 'vfx', label: 'VFX' },
      { pattern: 'kỹ xảo', label: 'kỹ xảo' },
      { pattern: 'render video', label: 'render video' },
      { pattern: 'render 4k', label: 'render 4K' },
      { pattern: 'render', label: 'render' },
      { pattern: 'quay dựng', label: 'quay dựng' },
      { pattern: '4k', label: 'video 4K' },
      { pattern: 'media', label: 'media' },
    ],
  },
  {
    workloadId: 'graphic_design_2d',
    forceIgpu: false,
    terms: [
      { pattern: 'photoshop', label: 'Photoshop' },
      { pattern: 'illustrator', label: 'Illustrator' },
      { pattern: 'figma', label: 'Figma' },
      { pattern: 'lightroom', label: 'Lightroom' },
      { pattern: 'indesign', label: 'InDesign' },
      { pattern: 'coreldraw', label: 'CorelDRAW' },
      { pattern: 'corel', label: 'Corel' },
      { pattern: 'canva', label: 'Canva' },
      { pattern: 'affinity', label: 'Affinity' },
      { pattern: 'clip studio', label: 'Clip Studio' },
      { pattern: 'thiết kế đồ họa', label: 'thiết kế đồ họa' },
      { pattern: 'đồ họa 2d', label: 'đồ họa 2D' },
      { pattern: 'thiết kế 2d', label: 'thiết kế 2D' },
      { pattern: 'đồ họa', label: 'đồ họa' },
      { pattern: 'thiết kế', label: 'thiết kế' },
      { pattern: 'chỉnh ảnh', label: 'chỉnh ảnh' },
      { pattern: 'nhiếp ảnh', label: 'nhiếp ảnh' },
      { pattern: 'studio ảnh', label: 'studio ảnh' },
      { pattern: 'ui/ux', label: 'UI/UX' },
      { pattern: 'marketing', label: 'marketing' },
      { pattern: 'content creator', label: 'content creator' },
      { pattern: 'sáng tạo nội dung', label: 'sáng tạo nội dung' },
      { pattern: 'in ấn', label: 'in ấn' },
      { pattern: 'quảng cáo', label: 'quảng cáo' },
      { pattern: 'thiết kế thời trang', label: 'thiết kế thời trang' },
      { pattern: 'vẽ minh họa', label: 'vẽ minh họa' },
    ],
  },
  {
    workloadId: 'web_dev_docker',
    terms: [
      { pattern: 'docker', label: 'Docker' },
      { pattern: 'kubernetes', label: 'Kubernetes' },
      { pattern: 'k8s', label: 'Kubernetes' },
      { pattern: 'lập trình', label: 'lập trình' },
      { pattern: 'lập trình web', label: 'lập trình web' },
      { pattern: 'code web', label: 'code web' },
      { pattern: 'học it', label: 'CNTT / IT' },
      { pattern: 'ngành it', label: 'CNTT / IT' },
      { pattern: 'sinh viên it', label: 'CNTT / IT' },
      { pattern: 'cntt', label: 'CNTT' },
      { pattern: 'công nghệ thông tin', label: 'CNTT' },
      { pattern: 'khoa học máy tính', label: 'khoa học máy tính' },
      { pattern: 'kỹ thuật phần mềm', label: 'kỹ thuật phần mềm' },
      { pattern: 'an toàn thông tin', label: 'an toàn thông tin' },
      { pattern: 'cybersecurity', label: 'cybersecurity' },
      { pattern: 'coding', label: 'coding' },
      { pattern: 'code', label: 'code' },
      { pattern: 'developer', label: 'developer' },
      { pattern: 'dev', label: 'dev' },
      { pattern: 'backend', label: 'backend' },
      { pattern: 'frontend', label: 'frontend' },
      { pattern: 'fullstack', label: 'fullstack' },
      { pattern: 'android studio', label: 'Android Studio' },
      { pattern: 'flutter', label: 'Flutter' },
      { pattern: 'react native', label: 'React Native' },
      { pattern: 'unity', label: 'Unity' },
      { pattern: 'vs code', label: 'VS Code' },
      { pattern: 'visual studio', label: 'Visual Studio' },
      { pattern: 'intellij', label: 'IntelliJ' },
      { pattern: 'pycharm', label: 'PyCharm' },
      { pattern: 'java', label: 'Java' },
      { pattern: 'python', label: 'Python' },
      { pattern: 'node.js', label: 'Node.js' },
      { pattern: 'nodejs', label: 'Node.js' },
      { pattern: 'c++', label: 'C++' },
      { pattern: 'c#', label: 'C#' },
      { pattern: 'sql', label: 'SQL' },
      { pattern: 'máy ảo', label: 'máy ảo' },
      { pattern: 'vmware', label: 'VMware' },
      { pattern: 'virtualbox', label: 'VirtualBox' },
      { pattern: 'wsl', label: 'WSL' },
      { pattern: 'linux', label: 'Linux' },
      { pattern: 'data analyst', label: 'Data Analyst' },
      { pattern: 'phân tích dữ liệu', label: 'phân tích dữ liệu' },
      { pattern: 'power bi', label: 'Power BI' },
      { pattern: 'tableau', label: 'Tableau' },
      { pattern: 'chứng khoán', label: 'chứng khoán' },
      { pattern: 'trading', label: 'trading' },
      { pattern: 'forex', label: 'forex' },
      { pattern: 'nhiều màn hình', label: 'nhiều màn hình' },
      { pattern: 'đa nhiệm nặng', label: 'đa nhiệm nặng' },
      { pattern: 'làm nhạc', label: 'làm nhạc' },
      { pattern: 'fl studio', label: 'FL Studio' },
      { pattern: 'ableton', label: 'Ableton' },
      { pattern: 'cubase', label: 'Cubase' },
      { pattern: 'thu âm', label: 'thu âm' },
    ],
  },
  {
    workloadId: 'gaming_1080p',
    forceIgpu: false,
    terms: [
      { pattern: '1080p', label: '1080p' },
      { pattern: 'full hd', label: 'Full HD' },
      { pattern: 'fhd', label: 'Full HD' },
      { pattern: 'esports', label: 'eSports' },
      { pattern: 'esport', label: 'eSports' },
      { pattern: 'valorant', label: 'Valorant' },
      { pattern: 'cs2', label: 'CS2' },
      { pattern: 'csgo', label: 'CS:GO' },
      { pattern: 'liên minh', label: 'Liên Minh' },
      { pattern: 'lmht', label: 'LMHT' },
      { pattern: 'lol', label: 'LoL' },
      { pattern: 'fc online', label: 'FC Online' },
      { pattern: 'fifa', label: 'FIFA' },
      { pattern: 'dota', label: 'Dota' },
      { pattern: 'pubg', label: 'PUBG' },
      { pattern: 'apex', label: 'Apex Legends' },
      { pattern: 'overwatch', label: 'Overwatch' },
      { pattern: 'genshin', label: 'Genshin Impact' },
      { pattern: 'naraka', label: 'Naraka' },
      { pattern: 'minecraft', label: 'Minecraft' },
      { pattern: 'roblox', label: 'Roblox' },
      { pattern: 'đột kích', label: 'Đột Kích' },
      { pattern: 'game online', label: 'game online' },
      { pattern: 'game nhẹ', label: 'game nhẹ' },
    ],
  },
  {
    workloadId: 'gaming_2k_aaa',
    forceIgpu: false,
    terms: [
      { pattern: 'gaming', label: 'gaming' },
      { pattern: 'chơi game', label: 'chơi game' },
      { pattern: 'aaa', label: 'game AAA' },
      { pattern: '1440p', label: '1440p' },
      { pattern: 'wukong', label: 'Black Myth: Wukong' },
      { pattern: 'black myth', label: 'Black Myth: Wukong' },
      { pattern: 'cyberpunk', label: 'Cyberpunk 2077' },
      { pattern: 'gta', label: 'GTA' },
      { pattern: 'elden ring', label: 'Elden Ring' },
      { pattern: 'red dead', label: 'Red Dead Redemption' },
      { pattern: 'rdr2', label: 'RDR2' },
      { pattern: 'god of war', label: 'God of War' },
      { pattern: 'hogwarts', label: 'Hogwarts Legacy' },
      { pattern: 'witcher', label: 'The Witcher' },
      { pattern: 'call of duty', label: 'Call of Duty' },
      { pattern: 'warzone', label: 'Warzone' },
      { pattern: 'livestream', label: 'livestream' },
      { pattern: 'stream game', label: 'stream game' },
      { pattern: 'obs', label: 'OBS' },
      { pattern: 'vtuber', label: 'VTuber' },
    ],
  },
  {
    workloadId: 'office_igpu',
    forceIgpu: true,
    terms: [
      { pattern: 'văn phòng', label: 'văn phòng' },
      { pattern: 'office', label: 'Office' },
      { pattern: 'học tập', label: 'học tập' },
      { pattern: 'học online', label: 'học online' },
      { pattern: 'học sinh', label: 'học sinh' },
      { pattern: 'kế toán', label: 'kế toán' },
      { pattern: 'kiểm toán', label: 'kiểm toán' },
      { pattern: 'tài chính', label: 'tài chính' },
      { pattern: 'ngân hàng', label: 'ngân hàng' },
      { pattern: 'kinh tế', label: 'kinh tế' },
      { pattern: 'quản trị kinh doanh', label: 'quản trị kinh doanh' },
      { pattern: 'luật', label: 'luật' },
      { pattern: 'nhân sự', label: 'nhân sự' },
      { pattern: 'hành chính', label: 'hành chính' },
      { pattern: 'giáo viên', label: 'giáo viên' },
      { pattern: 'giảng dạy', label: 'giảng dạy' },
      { pattern: 'bán hàng', label: 'bán hàng' },
      { pattern: 'kiotviet', label: 'KiotViet' },
      { pattern: 'sapo', label: 'Sapo' },
      { pattern: 'misa', label: 'MISA' },
      { pattern: 'excel', label: 'Excel' },
      { pattern: 'word', label: 'Word' },
      { pattern: 'powerpoint', label: 'PowerPoint' },
      { pattern: 'nhập liệu', label: 'nhập liệu' },
      { pattern: 'soạn thảo', label: 'soạn thảo' },
      { pattern: 'lướt web', label: 'lướt web' },
      { pattern: 'xem phim', label: 'xem phim' },
      { pattern: 'y khoa', label: 'y khoa' },
      { pattern: 'dược', label: 'dược' },
      { pattern: 'ngoại ngữ', label: 'ngoại ngữ' },
      { pattern: 'sư phạm', label: 'sư phạm' },
      { pattern: 'báo chí', label: 'báo chí' },
      { pattern: 'du lịch', label: 'du lịch' },
      { pattern: 'logistics', label: 'logistics' },
    ],
  },
];

const BUILTIN_WORKLOAD_IDS = new Set(Object.keys(WORKLOAD_DISPLAY_LABELS));

function escapeDomainRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function stripVietnameseAccents(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D');
}

function matchDomainTerm(lowerText: string, pattern: string): boolean {
  const escaped = escapeDomainRegex(pattern);
  return new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, 'iu').test(lowerText);
}

function parseVietnameseMillions(intStr?: string, fracStr?: string): number {
  if (!intStr) return NaN;
  const normalized = intStr.replace(',', '.');
  const base = Number(normalized);
  if (!Number.isFinite(base)) return NaN;
  if (fracStr && fracStr.length > 0 && !intStr.includes('.') && !intStr.includes(',')) {
    return base + Number(`0.${fracStr}`);
  }
  return base;
}

function findMatchedCustomWorkload(
  lowerText: string,
  availableWorkloads?: Array<{ id: string; name: string; description: string }>,
): { id: string; name: string; matchedTerms: string[] } | null {
  if (!availableWorkloads || availableWorkloads.length === 0) return null;
  const stopWords = new Set(['cho', 'của', 'với', 'các', 'và', 'một', 'trong', 'theo', 'nhu', 'cầu', 'tối', 'ưu', 'máy', 'tính', 'bộ', 'pc', 'nhiều', 'cao', 'tốt', 'để', 'làm', 'dùng', 'hỗ', 'trợ']);

  let best: { id: string; name: string; matchedTerms: string[]; score: number } | null = null;
  for (const w of availableWorkloads) {
    if (BUILTIN_WORKLOAD_IDS.has(w.id)) continue;
    const matchedTerms: string[] = [];
    let score = 0;
    const parts = [w.name, w.description]
      .flatMap((s) => s.toLowerCase().split(/[,.;:/()|–—-]+/))
      .map((s) => s.trim())
      .filter((s) => s.length >= 3);
    for (const phrase of parts) {
      if (matchDomainTerm(lowerText, phrase)) {
        if (!matchedTerms.includes(phrase)) matchedTerms.push(phrase);
        score += 4;
      } else {
        const words = phrase.split(/\s+/).filter((t) => t.length >= 2 && !stopWords.has(t));
        let wordHits = 0;
        for (const word of words) {
          if (matchDomainTerm(lowerText, word) && !matchedTerms.includes(word)) {
            wordHits += 1;
            matchedTerms.push(word);
          }
        }
        if (wordHits >= 2) score += wordHits * 2;
      }
    }
    if (score >= 4 && (!best || score > best.score)) {
      best = { id: w.id, name: w.name, matchedTerms: matchedTerms.slice(0, 3), score };
    }
  }
  return best ? { id: best.id, name: best.name, matchedTerms: best.matchedTerms } : null;
}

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
  availableWorkloads?: Array<{ id: string; name: string; description: string }>,
): MultiSlotExtractionResult {
  const text = rawMessage.trim();
  const lower = text.toLowerCase();
  const asciiLower = stripVietnameseAccents(lower);

  const isReset =
    lower.includes('làm mới') ||
    asciiLower.includes('lam moi') ||
    lower.includes('bắt đầu lại') ||
    asciiLower.includes('bat dau lai') ||
    lower.includes('reset cuộc hội thoại') ||
    lower.includes('cấu hình mới hoàn toàn') ||
    asciiLower.includes('cau hinh moi hoan toan');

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

  // 1. Budget (strictly require currency unit OR explicit budget keyword; never match hardware qty/capacity like "3 quạt", "2TB HDD", "32GB RAM", "1 màn hình")
  const NON_BUDGET_UNIT_LOOKAHEAD =
    '(?!\\s*(?:gb|tb|mb|hz|inch|mm|w\\b|ram|ssd|hdd|cpu|gpu|fan|quat|man|thanh|o\\b|khe|cai|pc\\b|card))';
  const targetBudgetWithUnit = asciiLower.match(
    new RegExp(
      `(?:tang|nang|doi|dat|chinh|ha|giam)\\s+(?:(?:ngan\\s+sach|tam\\s+gia|gia|tien)\\s+)?(?:len|xuong|thanh|ve)(?:\\s+(?:tam|khoang|muc))?\\s+(?:(\\d{1,3})\\s*(?:tr|trieu|cu)\\s*(\\d)(?![a-z0-9])|(\\d{1,3}(?:[.,]\\d)?)\\s*(?:tr|trieu|cu|m(?![a-z0-9])))`,
      'i',
    ),
  );
  const targetBudgetExplicitKeyword = asciiLower.match(
    new RegExp(
      `(?:tang|nang|doi|dat|chinh|ha|giam)\\s+(?:ngan\\s+sach|tam\\s+gia|gia|tien)\\s+(?:len|xuong|thanh|ve)(?:\\s+(?:tam|khoang|muc))?\\s+(\\d{1,3}(?:[.,]\\d)?)(?![a-z0-9.])${NON_BUDGET_UNIT_LOOKAHEAD}`,
      'i',
    ),
  );
  const deltaDown = asciiLower.match(
    /(?:ha|giam|bot)(?:\s+(?:ngan\s+sach|tam\s+gia|gia|di|bot|khoang))*\s+(?:(\d{1,2})\s*(?:tr|trieu|cu)\s*(\d)(?![a-z0-9])|(\d{1,2}(?:[.,]\d)?)\s*(?:tr|trieu|cu|m(?![a-z0-9])))/i,
  );
  const deltaUp = asciiLower.match(
    /(?:tang|them|nang)(?:\s+(?:ngan\s+sach|tam\s+gia|gia|them|khoang))*\s+(?:(\d{1,2})\s*(?:tr|trieu|cu)\s*(\d)(?![a-z0-9])|(\d{1,2}(?:[.,]\d)?)\s*(?:tr|trieu|cu|m(?![a-z0-9])))/i,
  );
  const absBudget = asciiLower.match(
    /(?:(\d{1,3})\s*(?:tr|trieu|cu)\s*(\d)(?![a-z0-9])|(\d{1,3}(?:[.,]\d)?)\s*(?:tr|trieu|cu|m(?![a-z0-9])))/i,
  );

  const baseBudget = nextState.budgetVnd ?? DEFAULT_BUDGET_VND;
  const formatMil = (vnd: number) => `${(vnd / 1_000_000).toFixed(1).replace(/\.0$/, '')}`;
  if (targetBudgetWithUnit) {
    const millions = parseVietnameseMillions(
      targetBudgetWithUnit[1] ?? targetBudgetWithUnit[3],
      targetBudgetWithUnit[2],
    );
    if (millions >= 5 && millions <= 200) {
      nextState.budgetVnd = Math.round(millions * 1_000_000);
      extractedFields.push('budgetVnd');
      changeNotes.push(`đặt ngân sách ${formatMil(nextState.budgetVnd)} triệu`);
    }
  } else if (targetBudgetExplicitKeyword) {
    const millions = parseVietnameseMillions(targetBudgetExplicitKeyword[1]);
    if (millions >= 5 && millions <= 200) {
      nextState.budgetVnd = Math.round(millions * 1_000_000);
      extractedFields.push('budgetVnd');
      changeNotes.push(`đặt ngân sách ${formatMil(nextState.budgetVnd)} triệu`);
    }
  } else if (deltaDown) {
    const diffMil = parseVietnameseMillions(deltaDown[1] ?? deltaDown[3], deltaDown[2]);
    if (Number.isFinite(diffMil) && diffMil > 0) {
      const diff = Math.round(diffMil * 1_000_000);
      nextState.budgetVnd = Math.max(8_000_000, baseBudget - diff);
      extractedFields.push('budgetVnd');
      changeNotes.push(`hạ ngân sách xuống khoảng ${formatMil(nextState.budgetVnd)} triệu`);
    }
  } else if (deltaUp) {
    const diffMil = parseVietnameseMillions(deltaUp[1] ?? deltaUp[3], deltaUp[2]);
    if (Number.isFinite(diffMil) && diffMil > 0) {
      const diff = Math.round(diffMil * 1_000_000);
      nextState.budgetVnd = Math.min(150_000_000, baseBudget + diff);
      extractedFields.push('budgetVnd');
      changeNotes.push(`tăng ngân sách lên khoảng ${formatMil(nextState.budgetVnd)} triệu`);
    }
  } else if (absBudget) {
    const millions = parseVietnameseMillions(absBudget[1] ?? absBudget[3], absBudget[2]);
    if (millions >= 5 && millions <= 200) {
      nextState.budgetVnd = Math.round(millions * 1_000_000);
      extractedFields.push('budgetVnd');
      changeNotes.push(`đặt ngân sách ${formatMil(nextState.budgetVnd)} triệu`);
    }
  }

  // 2. Explicit iGPU vs Dedicated GPU intent
  const explicitWantsIgpu =
    lower.includes('igpu') ||
    lower.includes('đồ họa tích hợp') ||
    asciiLower.includes('do hoa tich hop') ||
    lower.includes('không card rời') ||
    asciiLower.includes('khong card roi') ||
    lower.includes('bỏ card rời') ||
    asciiLower.includes('bo card roi') ||
    lower.includes('không cần card') ||
    asciiLower.includes('khong can card');

  const wantsDedicatedGpu =
    !explicitWantsIgpu &&
    (lower.includes('card rời') ||
      asciiLower.includes('card roi') ||
      lower.includes('card đồ họa rời') ||
      asciiLower.includes('card do hoa roi') ||
      matchDomainTerm(lower, 'rtx') ||
      lower.includes('rx ') ||
      lower.includes('chơi game nặng') ||
      asciiLower.includes('choi game nang'));

  // Disambiguation context flags to prevent workload drift on monitor/GPU follow-up turns
  const mentionsMonitorContext =
    matchDomainTerm(lower, 'màn') ||
    matchDomainTerm(lower, 'monitor') ||
    matchDomainTerm(lower, 'oled') ||
    lower.includes('màn hình') ||
    asciiLower.includes('man hinh') ||
    /(?:them|kem|doi|bo|mua|lay)\s+man(?![a-z0-9])/i.test(asciiLower);
  const hasVideoContext =
    /dựng|render|edit|premiere|davinci|video|phim|hậu kỳ|capcut|dung phim|hau ky/i.test(
      `${lower} ${asciiLower}`,
    );
  const hasGameContext =
    /game|chơi|choi|fps|esport|valorant|cs2|lol|lmht|liên minh|lien minh|pubg|wukong|aaa/i.test(
      `${lower} ${asciiLower}`,
    );
  // Strip GPU component phrases before taxonomy matching so "card đồ họa" never triggers graphic_design_2d
  const domainLower = lower
    .replace(/card\s+đồ\s+họa(?:\s+rời)?/gi, ' ')
    .replace(/đồ\s+họa\s+tích\s+hợp/gi, ' ');
  const domainAscii = asciiLower
    .replace(/card\s+do\s+hoa(?:\s+roi)?/gi, ' ')
    .replace(/do\s+hoa\s+tich\s+hop/gi, ' ');

  // 3. Domain & Software Taxonomy detection (specialized domains BEFORE office_igpu so
  //    "Sinh viên học tập ngành kiến trúc" routes to 3d_render_ai, NOT office_igpu!)
  let matchedWorkloadId: string | null = null;
  let matchedDomainTerms: string[] = [];

  if (explicitWantsIgpu) {
    nextState.useIgpu = true;
    nextState.workloadId = 'office_igpu';
    matchedWorkloadId = 'office_igpu';
    extractedFields.push('useIgpu', 'workloadId');
    changeNotes.push('chuyển sang đồ họa tích hợp sẵn trên CPU (không cần card rời)');
  } else {
    // Check dynamic custom Admin workloads first if specifically mentioned
    const customMatch = findMatchedCustomWorkload(domainLower, availableWorkloads);
    if (customMatch) {
      matchedWorkloadId = customMatch.id;
      matchedDomainTerms = customMatch.matchedTerms;
      nextState.workloadId = customMatch.id;
      extractedFields.push('workloadId');
      const termsSuffix = matchedDomainTerms.length > 0 ? ` (phù hợp ${matchedDomainTerms.join(', ')})` : '';
      changeNotes.push(`chọn nhóm ${customMatch.name}${termsSuffix}`);
    } else {
      for (const rule of DOMAIN_TAXONOMY) {
        if (rule.workloadId === 'office_igpu' && wantsDedicatedGpu) continue;
        const hits: string[] = [];
        for (const term of rule.terms) {
          // Prevent monitor resolution requests from hijacking workloadId
          if (term.pattern === '4k' && mentionsMonitorContext && !hasVideoContext) continue;
          if (
            (term.pattern === '1080p' || term.pattern === 'full hd' || term.pattern === 'fhd') &&
            mentionsMonitorContext &&
            !hasGameContext
          ) {
            continue;
          }
          const matchedExact = matchDomainTerm(domainLower, term.pattern);
          const isMultiWordVi = term.pattern.includes(' ') && term.pattern.length >= 5;
          const matchedAscii =
            !matchedExact && isMultiWordVi
              ? matchDomainTerm(domainAscii, stripVietnameseAccents(term.pattern))
              : false;
          if ((matchedExact || matchedAscii) && !hits.includes(term.label)) {
            hits.push(term.label);
          }
          if (hits.length >= 3) break;
        }
        // Special handling: "2k" only triggers gaming_2k_aaa if not talking about a monitor alone
        if (
          hits.length === 0 &&
          rule.workloadId === 'gaming_2k_aaa' &&
          matchDomainTerm(domainLower, '2k') &&
          !mentionsMonitorContext
        ) {
          hits.push('2K');
        }
        if (hits.length > 0) {
          matchedWorkloadId = rule.workloadId;
          matchedDomainTerms = hits;
          nextState.workloadId = rule.workloadId;
          if (rule.forceIgpu !== undefined) {
            nextState.useIgpu = rule.forceIgpu;
            if (rule.forceIgpu) extractedFields.push('useIgpu');
          }
          extractedFields.push('workloadId');
          const wlLabel =
            availableWorkloads?.find((w) => w.id === rule.workloadId)?.name ??
            WORKLOAD_DISPLAY_LABELS[rule.workloadId] ??
            rule.workloadId;
          changeNotes.push(`chọn nhóm ${wlLabel} (phù hợp ${hits.join(', ')})`);
          break;
        }
      }
    }

    if (wantsDedicatedGpu) {
      nextState.useIgpu = false;
      if (!matchedWorkloadId && (!nextState.workloadId || nextState.workloadId === 'office_igpu')) {
        nextState.workloadId = 'gaming_2k_aaa';
      }
      extractedFields.push('useIgpu');
      changeNotes.push('bổ sung card đồ họa rời');
    }
  }
  void matchedDomainTerms;

  // 4. Monitor & Tier 3 peripherals
  const peripherals = new Set<PeripheralComponentCategory>(nextState.includePeripherals);
  const negatesMonitor =
    /bỏ\s+màn|không\s+(?:cần\s+|lấy\s+)?màn|chỉ\s+(?:lấy\s+)?thùng/iu.test(lower) ||
    /bo\s+man|khong\s+(?:can\s+|lay\s+)?man|chi\s+(?:lay\s+)?thung/i.test(asciiLower);
  let monitorTriggered = false;
  if (negatesMonitor) {
    nextState.needsMonitor = false;
    peripherals.delete('MONITOR');
    if (nextState.experienceFilters) {
      const cleanedExp = { ...nextState.experienceFilters };
      delete cleanedExp.preferOled;
      delete cleanedExp.preferIps;
      delete cleanedExp.minMonitorResolution;
      delete cleanedExp.minMonitorRefreshHz;
      delete cleanedExp.minMonitorSrgb;
      nextState.experienceFilters = Object.keys(cleanedExp).length > 0 ? cleanedExp : undefined;
    }
    extractedFields.push('needsMonitor');
    changeNotes.push('bỏ màn hình để dồn toàn bộ ngân sách cho thùng PC');
  } else if (
    mentionsMonitorContext ||
    lower.includes('trọn bộ') ||
    asciiLower.includes('tron bo')
  ) {
    nextState.needsMonitor = true;
    peripherals.add('MONITOR');
    monitorTriggered = true;
    extractedFields.push('needsMonitor');
  }
  if (
    /bỏ\s+(?:bàn\s+)?phím|không\s+cần\s+(?:bàn\s+)?phím/iu.test(lower) ||
    /bo\s+(?:ban\s+)?phim|khong\s+can\s+(?:ban\s+)?phim/i.test(asciiLower)
  ) {
    peripherals.delete('KEYBOARD');
    extractedFields.push('includePeripherals');
    changeNotes.push('bỏ bàn phím');
  } else if (
    matchDomainTerm(lower, 'bàn phím') ||
    matchDomainTerm(asciiLower, 'ban phim') ||
    matchDomainTerm(lower, 'phím cơ') ||
    matchDomainTerm(asciiLower, 'phim co') ||
    /(?:thêm|kèm|lấy|mua)\s+phím(?![\p{L}\p{N}])/iu.test(lower) ||
    /(?:them|kem|lay|mua)\s+phim(?![a-z0-9])/i.test(asciiLower)
  ) {
    peripherals.add('KEYBOARD');
    extractedFields.push('includePeripherals');
    changeNotes.push('thêm bàn phím');
  }
  if (
    /bỏ\s+chuột|không\s+cần\s+chuột/iu.test(lower) ||
    /bo\s+chuot|khong\s+can\s+chuot/i.test(asciiLower)
  ) {
    peripherals.delete('MOUSE');
    extractedFields.push('includePeripherals');
    changeNotes.push('bỏ chuột');
  } else if (matchDomainTerm(lower, 'chuột') || matchDomainTerm(asciiLower, 'chuot')) {
    peripherals.add('MOUSE');
    extractedFields.push('includePeripherals');
    changeNotes.push('thêm chuột');
  }
  if (
    /(?:bỏ|không\s+cần)\s+(?:tai\s+nghe|loa(?![\p{L}\p{N}]))/iu.test(lower) ||
    /(?:bo|khong\s+can)\s+(?:tai\s+nghe|loa(?![a-z0-9]))/i.test(asciiLower)
  ) {
    peripherals.delete('AUDIO');
    extractedFields.push('includePeripherals');
    changeNotes.push('bỏ tai nghe / loa');
  } else if (
    lower.includes('tai nghe') ||
    asciiLower.includes('tai nghe') ||
    matchDomainTerm(lower, 'loa')
  ) {
    peripherals.add('AUDIO');
    extractedFields.push('includePeripherals');
    changeNotes.push('thêm tai nghe / loa');
  }
  nextState.includePeripherals = [...peripherals];

  // 4B. Tier 2 internal expansion (HDD, CASE_FAN, EXPANSION_CARD) + addonSpecs
  const addons = new Set<ExpansionComponentCategory>(nextState.includeAddons ?? []);
  const addonSpecs = [...(nextState.addonSpecs ?? [])];
  const upsertExpansionKeyword = (keyword: string) => {
    const idx = addonSpecs.findIndex((s) => s.category === 'EXPANSION_CARD');
    if (idx >= 0) addonSpecs[idx] = { ...addonSpecs[idx]!, keyword, quantity: 1 };
    else addonSpecs.push({ category: 'EXPANSION_CARD', keyword, quantity: 1 });
    nextState.addonSpecs = addonSpecs;
    extractedFields.push('addonSpecs');
  };

  if (
    /bỏ\s+(?:ổ\s+)?hdd|không\s+cần\s+(?:ổ\s+)?hdd/i.test(lower) ||
    /bo\s+(?:o\s+)?hdd|khong\s+can\s+(?:o\s+)?hdd/i.test(asciiLower)
  ) {
    addons.delete('HDD');
    extractedFields.push('includeAddons');
    changeNotes.push('bỏ ổ cứng HDD');
  } else if (/\bhdd\b|ổ\s+cứng\s+lưu\s+trữ|ổ\s+lưu\s+trữ|o\s+cung\s+luu\s+tru|o\s+luu\s+tru/i.test(`${lower} ${asciiLower}`)) {
    addons.add('HDD');
    extractedFields.push('includeAddons');
    changeNotes.push('thêm ổ cứng HDD lưu trữ');
  }
  if (
    /bỏ\s+quạt|không\s+cần\s+quạt/i.test(lower) ||
    /bo\s+quat|khong\s+can\s+quat/i.test(asciiLower)
  ) {
    addons.delete('CASE_FAN');
    extractedFields.push('includeAddons');
    changeNotes.push('bỏ quạt thùng máy');
  } else if (/quạt\s+case|quạt\s+thùng|thêm\s+quạt|quat\s+case|quat\s+thung|them\s+quat|\d+\s+quat\b/i.test(`${lower} ${asciiLower}`)) {
    addons.add('CASE_FAN');
    extractedFields.push('includeAddons');
    changeNotes.push('thêm quạt thùng máy');
  }
  if (
    /bỏ\s+card\s+(?:wi-?fi|mở\s+rộng|capture|âm\s+thanh|mạng)|không\s+cần\s+card\s+(?:wi-?fi|mở\s+rộng|capture)/i.test(lower) ||
    /bo\s+card\s+(?:wi-?fi|mo\s+rong|capture|am\s+thanh|mang)|khong\s+can\s+card\s+(?:wi-?fi|mo\s+rong|capture)/i.test(asciiLower)
  ) {
    addons.delete('EXPANSION_CARD');
    nextState.addonSpecs = addonSpecs.filter((s) => s.category !== 'EXPANSION_CARD');
    extractedFields.push('includeAddons');
    changeNotes.push('bỏ card mở rộng');
  } else if (/capture\s*card|card\s+thu\s+hinh|elgato|avermedia/i.test(asciiLower)) {
    addons.add('EXPANSION_CARD');
    upsertExpansionKeyword('capture');
    extractedFields.push('includeAddons');
    changeNotes.push('thêm capture card thu hình');
  } else if (/sound\s*card|card\s+am\s+thanh|sound\s+blaster|xonar/i.test(asciiLower)) {
    addons.add('EXPANSION_CARD');
    upsertExpansionKeyword('sound');
    extractedFields.push('includeAddons');
    changeNotes.push('thêm card âm thanh rời');
  } else if (/card\s+(?:mang|lan)|10gbe|2\.5g/i.test(asciiLower)) {
    addons.add('EXPANSION_CARD');
    upsertExpansionKeyword('network');
    extractedFields.push('includeAddons');
    changeNotes.push('thêm card mạng LAN PCIe');
  } else if (/card\s+usb|card\s+m\.?2/i.test(asciiLower)) {
    addons.add('EXPANSION_CARD');
    upsertExpansionKeyword(asciiLower.includes('usb') ? 'usb' : 'm.2');
    extractedFields.push('includeAddons');
    changeNotes.push('thêm card mở rộng PCIe');
  } else if (/card\s+wi-?fi|thêm\s+wi-?fi|them\s+wi-?fi|card\s+mo\s+rong/i.test(`${lower} ${asciiLower}`)) {
    addons.add('EXPANSION_CARD');
    upsertExpansionKeyword('wifi');
    extractedFields.push('includeAddons');
    changeNotes.push('thêm card Wi-Fi rời');
  }
  nextState.includeAddons = [...addons];

  // 5. Objective policy (accent-free checks use safe multi-word phrases so "them" never triggers "em")
  let nextObjective: ObjectivePolicy | undefined;
  if (
    matchDomainTerm(lower, 'êm') ||
    lower.includes('êm ái') ||
    asciiLower.includes('em ai') ||
    lower.includes('chạy êm') ||
    asciiLower.includes('chay em') ||
    lower.includes('im lặng') ||
    asciiLower.includes('im lang') ||
    lower.includes('ít ồn') ||
    asciiLower.includes('it on') ||
    lower.includes('yên tĩnh') ||
    asciiLower.includes('yen tinh') ||
    lower.includes('giảm ồn') ||
    asciiLower.includes('giam on')
  ) {
    nextObjective = 'MIN_NOISE';
    changeNotes.push('ưu tiên máy chạy êm ái');
  } else if (lower.includes('nâng cấp') || asciiLower.includes('nang cap')) {
    nextObjective = 'MAX_UPGRADEABILITY';
    changeNotes.push('ưu tiên nền tảng dễ nâng cấp về sau');
  } else if (
    lower.includes('mạnh nhất') ||
    asciiLower.includes('manh nhat') ||
    lower.includes('hiệu năng tối đa') ||
    asciiLower.includes('hieu nang toi da')
  ) {
    nextObjective = 'BEST_PERFORMANCE';
    changeNotes.push('ưu tiên hiệu năng tối đa');
  } else if (
    lower.includes('tiết kiệm') ||
    asciiLower.includes('tiet kiem') ||
    lower.includes('đáng tiền') ||
    asciiLower.includes('dang tien') ||
    matchDomainTerm(lower, 'p/p')
  ) {
    nextObjective = 'BEST_VALUE';
    changeNotes.push('ưu tiên tối ưu chi phí');
  } else if (lower.includes('cân bằng') || asciiLower.includes('can bang')) {
    nextObjective = 'BEST_BALANCED';
    changeNotes.push('ưu tiên cấu hình cân bằng toàn diện');
  }
  if (nextObjective) {
    nextState.objectivePolicy = nextObjective;
    extractedFields.push('objectivePolicy');
  }

  // 6. Soft preferences (brand, color theme)
  if (matchDomainTerm(lower, 'intel')) {
    nextState.softPreferences.preferredBrand = 'Intel';
    extractedFields.push('preferredBrand');
  } else if (matchDomainTerm(lower, 'amd') || matchDomainTerm(lower, 'ryzen')) {
    nextState.softPreferences.preferredBrand = 'AMD';
    extractedFields.push('preferredBrand');
  }
  if (
    lower.includes('màu trắng') ||
    asciiLower.includes('mau trang') ||
    lower.includes('full trắng') ||
    asciiLower.includes('full trang') ||
    lower.includes('case trắng') ||
    asciiLower.includes('case trang')
  ) {
    nextState.softPreferences.colorTheme = 'WHITE';
    extractedFields.push('colorTheme');
  } else if (
    lower.includes('màu đen') ||
    asciiLower.includes('mau den') ||
    lower.includes('full đen') ||
    asciiLower.includes('full den')
  ) {
    nextState.softPreferences.colorTheme = 'BLACK';
    extractedFields.push('colorTheme');
  }

  // 7. Experience-to-Spec mapping (zero-tech natural language desires)
  const expFilters = { ...(nextState.experienceFilters ?? {}) };
  let expChanged = false;
  let specificMonitorNoteAdded = false;
  if (
    !negatesMonitor &&
    (matchDomainTerm(lower, 'oled') || lower.includes('qd-oled') || lower.includes('woled'))
  ) {
    expFilters.preferOled = true;
    delete expFilters.preferIps;
    expChanged = true;
    peripherals.add('MONITOR');
    nextState.includePeripherals = [...peripherals];
    nextState.needsMonitor = true;
    changeNotes.push('thêm màn hình tấm nền OLED');
    specificMonitorNoteAdded = true;
  } else if (!negatesMonitor && matchDomainTerm(lower, 'ips')) {
    expFilters.preferIps = true;
    delete expFilters.preferOled;
    expChanged = true;
    peripherals.add('MONITOR');
    nextState.includePeripherals = [...peripherals];
    nextState.needsMonitor = true;
    changeNotes.push('ưu tiên màn hình tấm nền IPS');
    specificMonitorNoteAdded = true;
  }
  if (!negatesMonitor && monitorTriggered) {
    if (matchDomainTerm(lower, '4k') || matchDomainTerm(lower, 'uhd')) {
      expFilters.minMonitorResolution = '4K';
      expChanged = true;
    } else if (matchDomainTerm(lower, '2k') || matchDomainTerm(lower, 'qhd')) {
      expFilters.minMonitorResolution = '2K';
      expChanged = true;
    }
  }
  if (/màn\s+(?:hình\s+)?(?:sắc\s+nét|chuẩn\s+màu|đẹp|chuyên\s+thiết\s+kế|làm\s+màu)|chuẩn\s+màu|srgb/i.test(lower)) {
    expFilters.minMonitorResolution = /4k/i.test(lower) ? '4K' : '2K';
    expFilters.minMonitorSrgb = 99;
    if (!expFilters.preferOled) {
      expFilters.preferIps = true;
    }
    expChanged = true;
    if (!negatesMonitor) {
      peripherals.add('MONITOR');
      nextState.includePeripherals = [...peripherals];
      nextState.needsMonitor = true;
    }
    changeNotes.push(
      expFilters.preferOled
        ? 'ưu tiên màn hình sắc nét chuẩn màu (>=99% sRGB)'
        : 'ưu tiên màn hình sắc nét chuẩn màu (IPS, >=99% sRGB)',
    );
    specificMonitorNoteAdded = true;
  }
  if (/màn\s+(?:hình\s+)?(?:mượt|chơi\s+game|tần\s+số\s+quét\s+cao)|144hz|165hz|180hz|240hz/i.test(lower)) {
    expFilters.minMonitorRefreshHz = 144;
    if (!expFilters.preferOled) {
      expFilters.preferIps = true;
    }
    expChanged = true;
    if (!negatesMonitor) {
      peripherals.add('MONITOR');
      nextState.includePeripherals = [...peripherals];
      nextState.needsMonitor = true;
    }
    changeNotes.push('ưu tiên màn hình tần số quét cao mượt mà (>=144Hz)');
    specificMonitorNoteAdded = true;
  }
  if (monitorTriggered && !specificMonitorNoteAdded) {
    changeNotes.push('kèm màn hình phù hợp và cân đối ngân sách tự động');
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

  // 8. Structured Tier 2 Addon quantities/capacities (e.g. "HDD 2TB", "2TB HDD", "3 quạt case")
  const hddCapMatch =
    lower.match(/(?:hdd|ổ\s+(?:lưu|cứng)\s+(?:lưu\s+trữ\s+)?)\s*(\d+)\s*tb/i) ??
    lower.match(/(\d+)\s*tb\s*(?:hdd|ổ\s+(?:lưu|cứng))/i) ??
    asciiLower.match(/(?:hdd|o\s+(?:luu|cung)\s+(?:luu\s+tru\s+)?)\s*(\d+)\s*tb/i) ??
    asciiLower.match(/(\d+)\s*tb\s*(?:hdd|o\s+(?:luu|cung))/i);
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
  const fanQtyMatch =
    lower.match(/(\d)\s*(?:cái\s+)?quạt(?:\s+(?:case|thùng|tản))?/i) ??
    asciiLower.match(/(\d)\s*(?:cai\s+)?quat(?:\s+(?:case|thung|tan))?/i);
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
    clearPinnedSlots: true,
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
