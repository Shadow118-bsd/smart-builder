export interface DirectionATokens {
  bg: string;
  surface: string;
  surfaceAlt: string;
  fg: string;
  fg2: string;
  muted: string;
  line: string;
  ctaBg: string;
  ctaFg: string;
  ok: string;
  okBg: string;
  warn: string;
  warnBg: string;
  err: string;
  errBg: string;
  imgPedestal: string;
}

export const DIRECTION_A_LIGHT: DirectionATokens = {
  bg: '#FFFFFF',
  surface: '#F6F6F4',
  surfaceAlt: '#EFEFEC',
  fg: '#111111',
  fg2: '#3A3A3C',
  muted: '#737378',
  line: '#E6E6E2',
  ctaBg: '#111111',
  ctaFg: '#FFFFFF',
  ok: '#15803D',
  okBg: '#ECFDF3',
  warn: '#B45309',
  warnBg: '#FEF3C7',
  err: '#B91C1C',
  errBg: '#FEE2E2',
  imgPedestal: '#F4F4F2',
};

export const DIRECTION_A_DARK: DirectionATokens = {
  bg: '#09090B',
  surface: '#111113',
  surfaceAlt: '#18181B',
  fg: '#FAFAFA',
  fg2: '#D4D4D8',
  muted: '#71717A',
  line: 'rgba(255, 255, 255, 0.09)',
  ctaBg: '#FAFAFA',
  ctaFg: '#09090B',
  ok: '#4ADE80',
  okBg: 'rgba(74, 222, 128, 0.12)',
  warn: '#FBBF24',
  warnBg: 'rgba(251, 191, 36, 0.12)',
  err: '#F87171',
  errBg: 'rgba(248, 113, 113, 0.12)',
  imgPedestal: '#111113',
};

export type PreviewScreen =
  | 'home'
  | 'storefront'
  | 'configurator'
  | 'workbench'
  | 'saved'
  | 'cart'
  | 'admin';

export interface PreviewUser {
  id: string;
  fullName: string;
  email: string;
  role: 'USER' | 'ADMIN';
  phone: string;
  defaultAddress: string;
}

export interface PreviewProduct {
  sku: string;
  name: string;
  brand: string;
  tier: 'CORE' | 'EXPANSION' | 'PERIPHERAL';
  category: string;
  categoryLabel: string;
  shortSpec: string;
  specs: Array<[string, string]>;
  price: number;
  stock: number;
  img: string;
  compatibleNote: string;
}

export const PREVIEW_PRODUCTS: PreviewProduct[] = [
  {
    sku: 'CPU-INT-13400F',
    name: 'Intel Core i5-13400F',
    brand: 'Intel',
    tier: 'CORE',
    category: 'CPU',
    categoryLabel: 'Vi xử lý (CPU)',
    shortSpec: 'LGA1700 · 10 nhân 16 luồng · 65W',
    specs: [
      ['Chân cắm (Socket)', 'LGA1700'],
      ['Số nhân / luồng', '10 nhân · 16 luồng'],
      ['Xung nhịp tối đa', '4.6 GHz'],
      ['Công suất tiêu thụ', '65W (Turbo 148W)'],
      ['Đồ họa tích hợp', 'Không (cần VGA rời)'],
      ['Nguồn thông số', 'Intel ARK Official'],
    ],
    price: 4_290_000,
    stock: 12,
    img: '/assets/parts/products/cpu-int-13400f.webp',
    compatibleNote: 'Tương thích bo mạch chủ LGA1700 (H610 / B760), hỗ trợ RAM DDR4 và DDR5.',
  },
  {
    sku: 'GPU-AMD-7700XT-12G',
    name: 'ASRock Radeon RX 7700 XT Challenger 12GB',
    brand: 'ASRock',
    tier: 'CORE',
    category: 'GPU',
    categoryLabel: 'Card đồ họa (GPU)',
    shortSpec: '12GB GDDR6 · Chơi mượt 2K High · 245W',
    specs: [
      ['Bộ nhớ VRAM', '12GB GDDR6 (192-bit)'],
      ['Chiều dài card', '266 mm'],
      ['Nguồn đề xuất', 'Từ 650W (2× PCIe 8-pin)'],
      ['Mức tiêu thụ (TDP)', '245W'],
      ['Hiệu năng tối ưu', 'Gaming 2K AAA · Dựng phim'],
    ],
    price: 11_290_000,
    stock: 8,
    img: '/assets/parts/products/gpu-amd-7700xt-12g.webp',
    compatibleNote: 'Vừa vỏ máy hỗ trợ GPU ≥ 266mm; khuyến nghị đi cùng nguồn từ 650W trở lên.',
  },
  {
    sku: 'GPU-NV-4070S-12G',
    name: 'ASUS Dual GeForce RTX 4070 SUPER 12GB',
    brand: 'ASUS',
    tier: 'CORE',
    category: 'GPU',
    categoryLabel: 'Card đồ họa (GPU)',
    shortSpec: '12GB GDDR6X · DLSS 3 · Render & AI',
    specs: [
      ['Bộ nhớ VRAM', '12GB GDDR6X'],
      ['Chiều dài card', '267 mm'],
      ['Cổng cấp nguồn', '12VHPWR / 2× 8-pin'],
      ['Mức tiêu thụ (TDP)', '220W'],
      ['Công nghệ nổi bật', 'CUDA · DLSS 3 · Dual NVENC AV1'],
    ],
    price: 16_490_000,
    stock: 5,
    img: '/assets/parts/products/gpu-nv-4070s-12g.webp',
    compatibleNote: 'Phù hợp Gaming 2K/4K, Render 3D & AI cục bộ; yêu cầu nguồn 750W chuẩn ATX 3.0 hoặc đầu chuyển.',
  },
  {
    sku: 'MB-ASROCK-B650M-W',
    name: 'ASRock B650M Pro RS WiFi (Trắng)',
    brand: 'ASRock',
    tier: 'CORE',
    category: 'MAINBOARD',
    categoryLabel: 'Bo mạch chủ',
    shortSpec: 'AM5 · DDR5 · Wi-Fi 6E tích hợp · mATX',
    specs: [
      ['Socket hỗ trợ', 'AMD AM5'],
      ['Chuẩn & Số khe RAM', 'DDR5 · 4 khe (tối đa 192GB)'],
      ['Kích thước', 'Micro-ATX (mATX)'],
      ['Wi-Fi tích hợp', 'Có (Wi-Fi 6E + Bluetooth 5.2)'],
      ['Khe mở rộng PCIe', '2 khe khả dụng'],
    ],
    price: 3_890_000,
    stock: 9,
    img: '/assets/parts/products/mb-asrock-b650m-w.webp',
    compatibleNote: 'Dùng cho CPU AMD Ryzen 7000/8000 (AM5) và RAM DDR5; đã có sẵn Wi-Fi không cần mua card rời.',
  },
  {
    sku: 'CASE-NZXT-H5-FLOW',
    name: 'NZXT H5 Flow Mid-Tower',
    brand: 'NZXT',
    tier: 'CORE',
    category: 'CASE',
    categoryLabel: 'Vỏ máy tính',
    shortSpec: 'ATX / mATX · GPU ≤ 365mm · 2 khay 3.5"',
    specs: [
      ['Bo mạch chủ hỗ trợ', 'ATX · mATX · ITX'],
      ['Chiều dài GPU tối đa', '365 mm'],
      ['Chiều cao tản khí tối đa', '165 mm'],
      ['Khay ổ cứng 3.5"', '2 khay'],
      ['Số quạt 120mm tối đa', '6 quạt'],
    ],
    price: 2_290_000,
    stock: 7,
    img: '/assets/parts/products/case-nzxt-h5-flow.webp',
    compatibleNote: 'Mặt lưới thoáng khí, gắn vừa hầu hết card 3 quạt và tản nước 240mm.',
  },
  {
    sku: 'CLR-TR-PA120',
    name: 'Thermalright Peerless Assassin 120 SE',
    brand: 'Thermalright',
    tier: 'CORE',
    category: 'COOLER',
    categoryLabel: 'Tản nhiệt CPU',
    shortSpec: 'Tháp đôi 155mm · Êm ái · LGA1700 / AM5',
    specs: [
      ['Loại tản nhiệt', 'Tháp khí đôi (6 ống đồng)'],
      ['Chiều cao', '155 mm'],
      ['Socket hỗ trợ', 'LGA1700 · AM4 · AM5'],
      ['Độ ồn tối đa', '~25.6 dBA'],
    ],
    price: 950_000,
    stock: 14,
    img: '/assets/parts/products/clr-tr-pa120.webp',
    compatibleNote: 'Đáp ứng tốt tới i5-14600K / Ryzen 7 7700 mà vẫn cực kỳ êm ái.',
  },
  {
    sku: 'HDD-WD-BLUE-2TB',
    name: 'WD Blue 2TB 3.5" SATA III 7200RPM',
    brand: 'Western Digital',
    tier: 'EXPANSION',
    category: 'HDD',
    categoryLabel: 'Ổ cứng HDD mở rộng',
    shortSpec: '2TB · 3.5" SATA III · Lưu trữ dung lượng lớn',
    specs: [
      ['Dung lượng', '2TB (2000GB)'],
      ['Chuẩn kích thước', '3.5 inch · SATA III 6Gb/s'],
      ['Tốc độ quay', '7200 RPM'],
      ['Nhóm sử dụng', 'Lưu source video, ảnh RAW, game'],
    ],
    price: 1_590_000,
    stock: 15,
    img: '/assets/parts/products/hdd-wd-blue-2tb.webp',
    compatibleNote: 'Số lượng ổ HDD 3.5" gắn thêm không được vượt quá số khay của vỏ máy.',
  },
  {
    sku: 'MON-DELL-27QHD-SRGB',
    name: 'Dell UltraSharp U2724D 27" 2K IPS 100% sRGB',
    brand: 'Dell',
    tier: 'PERIPHERAL',
    category: 'MONITOR',
    categoryLabel: 'Màn hình',
    shortSpec: '27" · 2K QHD · IPS · 120Hz · 100% sRGB',
    specs: [
      ['Kích thước & Tấm nền', '27 inch · IPS Black'],
      ['Độ phân giải', '2560 × 1440 (2K QHD)'],
      ['Tần số quét', '120Hz'],
      ['Độ phủ màu', '100% sRGB · 98% DCI-P3'],
    ],
    price: 7_490_000,
    stock: 6,
    img: '/assets/parts/products/mon-dell-27qhd-srgb.webp',
    compatibleNote: 'Phù hợp thiết kế đồ họa 2D/4K, lập trình và giải trí 2K chuẩn màu.',
  },
  {
    sku: 'KB-KEYCHRON-K2',
    name: 'Keychron K2 Pro Mechanical Wireless',
    brand: 'Keychron',
    tier: 'PERIPHERAL',
    category: 'KEYBOARD',
    categoryLabel: 'Bàn phím cơ',
    shortSpec: '75% Hot-swap · Bluetooth / USB-C · PBT',
    specs: [
      ['Layout', '75% (84 phím gọn bàn)'],
      ['Kết nối', 'Bluetooth 5.1 · Dây USB-C'],
      ['Switch / Keycap', 'Keychron K Pro · PBT Double-shot'],
    ],
    price: 1_890_000,
    stock: 9,
    img: '/assets/parts/products/kb-keychron-k2.webp',
    compatibleNote: 'Hoạt động mượt trên Windows và macOS.',
  },
];

export interface ConfigHistoryVersion {
  id: string;
  label: string;
  promptSummary: string;
  title: string;
  priceVnd: number;
  sBalance: number;
  bottleneckNote: string;
  perf1080: string;
  perf1080Note: string;
  perf2k: string;
  perf2kNote: string;
  render4k: string;
  render4kNote: string;
  powerNoise: string;
  powerNote: string;
  pros: string[];
  tradeoffs: string[];
  rationale: string;
  budgetSegments: Array<{ key: string; label: string; pct: number; vnd: number; shadeLight: string; shadeDark: string }>;
  slots: Array<{ cat: string; name: string; spec: string; price: number }>;
  expansionSlots: Array<{ cat: string; name: string; spec: string; price: number }>;
  peripheralSlots: Array<{ cat: string; name: string; spec: string; price: number }>;
}

export const CONFIG_VERSIONS: ConfigHistoryVersion[] = [
  {
    id: 'v2-current',
    label: 'Cấu hình hiện tại',
    promptSummary: 'Gaming 2K · 26 triệu · Chạy êm',
    title: 'PC Gaming 2K AAA',
    priceVnd: 26_440_000,
    sBalance: 96,
    bottleneckNote: 'Cân bằng CPU–GPU 96/100 · Không nghẽn',
    perf1080: '~285 FPS',
    perf1080Note: 'Valorant / CS2 · Siêu mượt 240Hz+',
    perf2k: '~82 FPS',
    perf2kNote: 'Cyberpunk / AAA · Mượt ổn định 2K',
    render4k: '76/100',
    render4kNote: 'Premiere / Render 4K · Tốt',
    powerNoise: '380W · 34 dB',
    powerNote: 'Nguồn 650W tải 58% · Rất êm',
    pros: [
      'Cân bằng CPU ↔ GPU (lệch ~6%, không nghẽn cổ chai ở 2K).',
      '12GB VRAM & 32GB RAM đủ dư cho game AAA nặng và đa nhiệm.',
    ],
    tradeoffs: [
      'Nếu nâng lên màn 4K Ultra sẽ cần giảm thiết lập xuống High hoặc dùng FSR/DLSS.',
    ],
    rationale:
      'Ưu tiên 43% ngân sách cho RX 7700 XT 12GB VRAM để kéo mượt 2K, kết hợp i5-13400F vừa tầm, tản tháp đôi êm ái và nguồn 650W dư tải 42% cho nhu cầu nâng cấp sau.',
    budgetSegments: [
      { key: 'gpu', label: 'Card đồ họa', pct: 43, vnd: 11_290_000, shadeLight: '#111111', shadeDark: '#FAFAFA' },
      { key: 'platform', label: 'Nền tảng (Main/RAM/SSD/PSU/Case/Tản)', pct: 41, vnd: 10_860_000, shadeLight: '#8E8E93', shadeDark: '#71717A' },
      { key: 'cpu', label: 'CPU', pct: 16, vnd: 4_290_000, shadeLight: '#D1D1D6', shadeDark: '#3F3F46' },
    ],
    slots: [
      { cat: 'CPU', name: 'Intel Core i5-13400F', spec: 'LGA1700 · 65W', price: 4_290_000 },
      { cat: 'Mainboard', name: 'MSI PRO B760M-A WIFI DDR4', spec: 'LGA1700 · Wi-Fi tích hợp', price: 3_290_000 },
      { cat: 'RAM', name: 'Corsair Vengeance LPX 32GB (2×16GB)', spec: 'DDR4 3200MHz', price: 1_790_000 },
      { cat: 'Card đồ họa', name: 'ASRock Radeon RX 7700 XT 12GB', spec: '12GB VRAM · 245W', price: 11_290_000 },
      { cat: 'SSD', name: 'WD Black SN770 1TB NVMe Gen4', spec: 'PCIe Gen4 · 1TB', price: 1_890_000 },
      { cat: 'Nguồn', name: 'Cooler Master MWE 650W V2 Bronze', spec: '650W · Tải ~58%', price: 1_550_000 },
      { cat: 'Vỏ máy', name: 'DeepCool CH370 Mesh mATX', spec: 'mATX · GPU ≤ 320mm', price: 1_390_000 },
      { cat: 'Tản nhiệt', name: 'Thermalright Peerless Assassin 120 SE', spec: 'Tháp đôi · ~34 dB', price: 950_000 },
    ],
    expansionSlots: [
      { cat: 'HDD', name: 'WD Blue 2TB 3.5" SATA III', spec: '7200 RPM · Lưu game / tài liệu', price: 1_590_000 },
    ],
    peripheralSlots: [
      { cat: 'Màn hình', name: 'ASUS TUF VG27AQ3A 27" 2K 180Hz', spec: 'IPS · 2560×1440 · 1ms', price: 5_690_000 },
    ],
  },
  {
    id: 'v1-prev',
    label: 'Bản trước đó (21.5tr)',
    promptSummary: 'Gaming 1080p · ~22 triệu',
    title: 'PC Gaming Full HD Tiết kiệm',
    priceVnd: 21_590_000,
    sBalance: 92,
    bottleneckNote: 'Cân bằng CPU–GPU 92/100 · Tối ưu 1080p',
    perf1080: '~235 FPS',
    perf1080Note: 'Valorant / CS2 · Mượt 144Hz–240Hz',
    perf2k: '~56 FPS',
    perf2kNote: 'Cyberpunk / AAA · Khá ổn ở 2K Med',
    render4k: '64/100',
    render4kNote: 'Dựng video 1080p mượt',
    powerNoise: '295W · 35 dB',
    powerNote: 'Nguồn 550W tải 54% · Tiết kiệm điện',
    pros: [
      'Tiết kiệm 4.850.000 ₫ so với phương án sau nhưng vẫn cân mượt mọi game 1080p High.',
      'Vận hành mát mẻ ở 295W, phù hợp phòng nhỏ.',
    ],
    tradeoffs: [
      '8GB VRAM trên RTX 4060 sẽ hơi hẹp nếu bạn muốn chơi game AAA nặng ở độ phân giải 2K.',
    ],
    rationale:
      'Dùng Core i5-12400F kết hợp RTX 4060 8GB đạt tỉ lệ hiệu năng/chi phí tối ưu ở phân khúc 21 triệu cho màn hình 1080p.',
    budgetSegments: [
      { key: 'gpu', label: 'Card đồ họa', pct: 37, vnd: 7_890_000, shadeLight: '#111111', shadeDark: '#FAFAFA' },
      { key: 'platform', label: 'Nền tảng (Main/RAM/SSD/PSU/Case/Tản)', pct: 49, vnd: 10_710_000, shadeLight: '#8E8E93', shadeDark: '#71717A' },
      { key: 'cpu', label: 'CPU', pct: 14, vnd: 2_990_000, shadeLight: '#D1D1D6', shadeDark: '#3F3F46' },
    ],
    slots: [
      { cat: 'CPU', name: 'Intel Core i5-12400F', spec: 'LGA1700 · 65W', price: 2_990_000 },
      { cat: 'Mainboard', name: 'MSI PRO B760M-A WIFI DDR4', spec: 'LGA1700 · Wi-Fi tích hợp', price: 3_290_000 },
      { cat: 'RAM', name: 'Kingston Fury Beast 16GB (2×8GB)', spec: 'DDR4 3200MHz', price: 990_000 },
      { cat: 'Card đồ họa', name: 'MSI GeForce RTX 4060 VENTUS 2X 8GB', spec: '8GB VRAM · 115W', price: 7_890_000 },
      { cat: 'SSD', name: 'WD Black SN770 1TB NVMe Gen4', spec: 'PCIe Gen4 · 1TB', price: 1_890_000 },
      { cat: 'Nguồn', name: 'Cooler Master MWE 650W V2 Bronze', spec: '650W · Tải ~45%', price: 1_550_000 },
      { cat: 'Vỏ máy', name: 'Montech Air 100 Lite mATX', spec: 'mATX · GPU ≤ 330mm', price: 1_190_000 },
      { cat: 'Tản nhiệt', name: 'ID-COOLING SE-214-XT ARGB', spec: 'Tháp khí 150mm', price: 450_000 },
    ],
    expansionSlots: [],
    peripheralSlots: [],
  },
];

export interface SavedBuildSample {
  id: string;
  name: string;
  partsSummary: string;
  fps: string;
  price: number;
  date: string;
  status: string;
  notes: string;
  slots: Array<{ tier: 'CORE' | 'EXPANSION' | 'PERIPHERAL'; cat: string; name: string; price: number }>;
  scores: { sPerf: number; sFit: number; sValue: number; sQuiet: number; sUpgrade: number; sOverall: number };
}

export const INITIAL_SAVED_BUILDS: SavedBuildSample[] = [
  {
    id: 'sb1',
    name: 'PC Gaming 2K AAA · Cân bằng',
    partsSummary: 'Intel Core i5-13400F · RX 7700 XT 12GB · 32GB DDR4 · 1TB NVMe',
    fps: '~285 FPS 1080p · ~82 FPS 2K',
    price: 26_440_000,
    date: '24/12/2026',
    status: 'Khớp giá kho',
    notes: 'Cấu hình chốt cho màn hình 27 inch 2K 180Hz.',
    slots: CONFIG_VERSIONS[0]!.slots.map((s) => ({ tier: 'CORE', cat: s.cat, name: s.name, price: s.price })),
    scores: { sPerf: 84, sFit: 94, sValue: 86, sQuiet: 82, sUpgrade: 88, sOverall: 87 },
  },
  {
    id: 'sb2',
    name: 'Đồ họa 2D + Màn Dell 2K 100% sRGB',
    partsSummary: 'Intel Core i5-13400F · RTX 3060 12GB · 32GB RAM · Dell U2724D',
    fps: 'Photoshop rất mượt · 100% sRGB',
    price: 26_400_000,
    date: '22/12/2026',
    status: 'Giá mới -350.000 ₫',
    notes: 'Kèm màn hình Dell chuẩn màu thiết kế.',
    slots: [
      { tier: 'CORE', cat: 'CPU', name: 'Intel Core i5-13400F', price: 4_290_000 },
      { tier: 'CORE', cat: 'Mainboard', name: 'MSI PRO B760M-A WIFI DDR4', price: 3_290_000 },
      { tier: 'CORE', cat: 'RAM', name: 'Corsair Vengeance LPX 32GB DDR4', price: 1_790_000 },
      { tier: 'CORE', cat: 'Card đồ họa', name: 'NVIDIA GeForce RTX 3060 12GB (ASUS Dual)', price: 6_690_000 },
      { tier: 'CORE', cat: 'SSD', name: 'WD Black SN770 1TB NVMe', price: 1_890_000 },
      { tier: 'CORE', cat: 'Nguồn', name: 'MSI MAG A550BN 550W Bronze', price: 1_150_000 },
      { tier: 'CORE', cat: 'Vỏ máy', name: 'DeepCool CH370 Mesh mATX', price: 1_390_000 },
      { tier: 'CORE', cat: 'Tản nhiệt', name: 'ID-COOLING SE-214-XT ARGB', price: 450_000 },
      { tier: 'PERIPHERAL', cat: 'Màn hình', name: 'Dell UltraSharp U2724D 27" 2K 100% sRGB', price: 7_490_000 },
    ],
    scores: { sPerf: 71, sFit: 96, sValue: 82, sQuiet: 85, sUpgrade: 80, sOverall: 83 },
  },
  {
    id: 'sb3',
    name: 'Văn phòng siêu êm (iGPU)',
    partsSummary: 'Intel Core i5-12400 · 16GB DDR4 · 500GB NVMe · Màn LG 24" IPS',
    fps: '30+ tab mượt · ~28.5 dB',
    price: 13_480_000,
    date: '20/12/2026',
    status: 'Khớp giá kho',
    notes: 'Không lắp card rời, dễ nâng cấp sau.',
    slots: [
      { tier: 'CORE', cat: 'CPU', name: 'Intel Core i5-12400 (UHD 730 iGPU)', price: 3_490_000 },
      { tier: 'CORE', cat: 'Mainboard', name: 'ASRock H610M-HVS/M.2 R2.0', price: 1_850_000 },
      { tier: 'CORE', cat: 'RAM', name: 'Kingston Fury Beast 16GB DDR4', price: 990_000 },
      { tier: 'CORE', cat: 'SSD', name: 'Kingston NV2 500GB NVMe', price: 990_000 },
      { tier: 'CORE', cat: 'Nguồn', name: 'MSI MAG A550BN 550W Bronze', price: 1_150_000 },
      { tier: 'CORE', cat: 'Vỏ máy', name: 'Xigmatek NYX 3F mATX', price: 790_000 },
      { tier: 'CORE', cat: 'Tản nhiệt', name: 'ID-COOLING SE-214-XT ARGB', price: 450_000 },
      { tier: 'PERIPHERAL', cat: 'Màn hình', name: 'LG UltraGear 24GN65R 24" FHD IPS 144Hz', price: 3_290_000 },
    ],
    scores: { sPerf: 38, sFit: 92, sValue: 88, sQuiet: 91, sUpgrade: 78, sOverall: 74 },
  },
];

export interface PreviewWorkloadRow {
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

export const INITIAL_WORKLOADS: PreviewWorkloadRow[] = [
  {
    id: 'gaming_1080p',
    name: 'Gaming Full HD 1080p',
    description: 'Ưu tiên FPS cao cho eSports & game phổ thông 1080p.',
    alphaCpu: 0.35,
    betaPerf: 0.5,
    betaFit: 0.25,
    betaValue: 0.25,
    minRamGb: 16,
    minVramGb: 8,
    minSsdGb: 512,
  },
  {
    id: 'gaming_2k_aaa',
    name: 'Gaming 2K AAA',
    description: 'Ưu tiên card đồ họa VRAM lớn cho game nặng độ phân giải 2K.',
    alphaCpu: 0.25,
    betaPerf: 0.55,
    betaFit: 0.25,
    betaValue: 0.2,
    minRamGb: 32,
    minVramGb: 12,
    minSsdGb: 1000,
  },
  {
    id: 'video_editing_4k',
    name: 'Đồ họa & Dựng phim 4K',
    description: 'Cân bằng CPU đa nhân, RAM 32GB và VRAM cho Premiere/DaVinci.',
    alphaCpu: 0.55,
    betaPerf: 0.5,
    betaFit: 0.3,
    betaValue: 0.2,
    minRamGb: 32,
    minVramGb: 12,
    minSsdGb: 1000,
  },
  {
    id: 'web_dev_docker',
    name: 'Lập trình & Đa nhiệm',
    description: 'Tối ưu CPU đa nhân, RAM 32GB và SSD tốc độ cao cho Docker/IDE.',
    alphaCpu: 0.7,
    betaPerf: 0.45,
    betaFit: 0.3,
    betaValue: 0.25,
    minRamGb: 32,
    minVramGb: 0,
    minSsdGb: 1000,
  },
  {
    id: 'office_igpu',
    name: 'Văn phòng & Học tập (iGPU)',
    description: 'Tiết kiệm điện, êm ái, dùng đồ họa tích hợp sẵn trên CPU.',
    alphaCpu: 0.8,
    betaPerf: 0.35,
    betaFit: 0.3,
    betaValue: 0.35,
    minRamGb: 16,
    minVramGb: 0,
    minSsdGb: 512,
  },
  {
    id: 'graphic_design_2d',
    name: 'Thiết kế Đồ họa 2D (Ps / Ai / Figma)',
    description: 'Xung đơn nhân mạnh, RAM 32GB và khuyến nghị màn 100% sRGB.',
    alphaCpu: 0.6,
    betaPerf: 0.45,
    betaFit: 0.3,
    betaValue: 0.25,
    minRamGb: 32,
    minVramGb: 8,
    minSsdGb: 1000,
  },
  {
    id: '3d_render_ai',
    name: '3D Kiến trúc & AI Local',
    description: 'Ưu tiên GPU VRAM ≥ 12GB (CUDA/OptiX) và tản nhiệt bền bỉ.',
    alphaCpu: 0.3,
    betaPerf: 0.55,
    betaFit: 0.25,
    betaValue: 0.2,
    minRamGb: 32,
    minVramGb: 12,
    minSsdGb: 1000,
  },
];
