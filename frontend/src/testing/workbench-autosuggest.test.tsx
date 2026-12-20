import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { WorkbenchPage } from '../features/workbench/WorkbenchPage';
import { useAppStore } from '../stores/app-store';
import type { BuildSnapshot, ComponentItem } from '../lib/types';

function renderWorkbench() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <WorkbenchPage />
    </QueryClientProvider>,
  );
}

function makePart(
  partial: Partial<ComponentItem> & Pick<ComponentItem, 'id' | 'name' | 'brand' | 'category' | 'priceVnd'>,
): ComponentItem {
  return {
    externalSku: partial.id,
    slotGroup: 'CORE',
    stockQuantity: 10,
    imageUrl: '/assets/parts/cpu.svg',
    colorTheme: 'BLACK',
    specVerified: true,
    specSource: 'SEED',
    socket: null,
    tdpWatts: null,
    ramType: null,
    ramCapacityGb: null,
    formFactor: null,
    psuWattage: null,
    gpuLengthMm: null,
    vramGb: null,
    coolerHeightMm: null,
    ssdCapacityGb: null,
    benchmarkScore: null,
    isEstimated: false,
    ...partial,
  };
}

const CATALOG_PARTS: ComponentItem[] = [
  makePart({
    id: '11111111-1111-4111-8111-111111111101',
    externalSku: 'CPU-I5-12400F',
    name: 'Intel Core i5-12400F',
    brand: 'Intel',
    category: 'CPU',
    priceVnd: 2_990_000,
    socket: 'LGA1700',
    hasIntegratedGpu: false,
    tdpWatts: 65,
    benchmarkScore: 12000,
  }),
  makePart({
    id: '11111111-1111-4111-8111-111111111102',
    externalSku: 'CPU-R5-5600',
    name: 'AMD Ryzen 5 5600',
    brand: 'AMD',
    category: 'CPU',
    priceVnd: 2_790_000,
    socket: 'AM4',
    hasIntegratedGpu: false,
    tdpWatts: 65,
    benchmarkScore: 11800,
  }),
  makePart({
    id: '11111111-1111-4111-8111-111111111103',
    externalSku: 'CPU-I5-12400-IGPU',
    name: 'Intel Core i5-12400 (UHD 730 iGPU)',
    brand: 'Intel',
    category: 'CPU',
    priceVnd: 3_490_000,
    socket: 'LGA1700',
    hasIntegratedGpu: true,
    tdpWatts: 65,
    benchmarkScore: 12000,
  }),
  makePart({
    id: '22222222-2222-4222-8222-222222222201',
    externalSku: 'MB-H610M-D4',
    name: 'ASRock H610M-HVS/M.2 R2.0 (DDR4)',
    brand: 'ASRock',
    category: 'MAINBOARD',
    priceVnd: 1_850_000,
    imageUrl: '/assets/parts/mainboard.svg',
    socket: 'LGA1700',
    ramType: 'DDR4',
    ramSlots: 2,
    formFactor: 'mATX',
  }),
  makePart({
    id: '33333333-3333-4333-8333-333333333301',
    externalSku: 'RAM-16G-D4',
    name: 'Kingston Fury Beast 16GB DDR4',
    brand: 'Kingston',
    category: 'RAM',
    priceVnd: 990_000,
    imageUrl: '/assets/parts/ram.svg',
    ramType: 'DDR4',
    ramSticks: 2,
    ramCapacityGb: 16,
  }),
  makePart({
    id: '44444444-4444-4444-8444-444444444401',
    externalSku: 'GPU-RTX-4060',
    name: 'RTX 4060 8GB',
    brand: 'ASUS',
    category: 'GPU',
    priceVnd: 7_990_000,
    imageUrl: '/assets/parts/gpu.svg',
    gpuLengthMm: 227,
    vramGb: 8,
    tdpWatts: 115,
    benchmarkScore: 10500,
  }),
  makePart({
    id: '44444444-4444-4444-8444-444444444402',
    externalSku: 'GPU-RTX-4070',
    name: 'ASUS Dual GeForce RTX 4070',
    brand: 'ASUS',
    category: 'GPU',
    priceVnd: 16_490_000,
    stockQuantity: 5,
    imageUrl: '/assets/parts/gpu.svg',
    gpuLengthMm: 267,
    vramGb: 12,
    tdpWatts: 200,
    benchmarkScore: 16500,
  }),
  makePart({
    id: '55555555-5555-4555-8555-555555555501',
    externalSku: 'PSU-650W',
    name: 'MSI MAG A650BN 650W',
    brand: 'MSI',
    category: 'PSU',
    priceVnd: 1_250_000,
    imageUrl: '/assets/parts/psu.svg',
    psuWattage: 650,
  }),
  makePart({
    id: '66666666-6666-4666-8666-666666666601',
    externalSku: 'CASE-MATX',
    name: 'Xigmatek NYX 3F mATX',
    brand: 'Xigmatek',
    category: 'CASE',
    priceVnd: 790_000,
    imageUrl: '/assets/parts/case.svg',
    maxGpuLengthMm: 280,
    maxCoolerHeightMm: 160,
    supportedFormFactors: ['mATX'],
  }),
  makePart({
    id: '77777777-7777-4777-8777-777777777701',
    externalSku: 'COOLER-214',
    name: 'ID-COOLING SE-214-XT',
    brand: 'ID-COOLING',
    category: 'COOLER',
    priceVnd: 450_000,
    imageUrl: '/assets/parts/cooler.svg',
    coolerHeightMm: 150,
  }),
  makePart({
    id: '88888888-8888-4888-8888-888888888801',
    externalSku: 'SSD-NV2-500',
    name: 'Kingston NV2 500GB',
    brand: 'Kingston',
    category: 'SSD',
    priceVnd: 990_000,
    imageUrl: '/assets/parts/ssd.svg',
    ssdCapacityGb: 500,
  }),
];

function makeBuildSnapshot(opts: { id: string; useIgpu?: boolean; cpuIdx?: number; gpuIdx?: number }): BuildSnapshot {
  const cpu = CATALOG_PARTS[opts.cpuIdx ?? 0]!;
  const mb = CATALOG_PARTS[3]!;
  const ram = CATALOG_PARTS[4]!;
  const gpu = opts.useIgpu ? null : CATALOG_PARTS[opts.gpuIdx ?? 5]!;
  const psu = CATALOG_PARTS[7]!;
  const pcCase = CATALOG_PARTS[8]!;
  const cooler = CATALOG_PARTS[9]!;
  const ssd = CATALOG_PARTS[10]!;
  const chosen = [cpu, mb, ram, ...(gpu ? [gpu] : []), psu, pcCase, cooler, ssd];
  const totalPriceVnd = chosen.reduce((s, p) => s + p.priceVnd, 0);

  return {
    id: opts.id,
    sessionId: null,
    parentBuildId: null,
    workloadId: opts.useIgpu ? 'office_igpu' : 'gaming_2k_aaa',
    objectivePolicy: 'BEST_BALANCED',
    useIgpu: Boolean(opts.useIgpu),
    isCompatible: true,
    verificationStatus: 'VERIFIED',
    checkedRules: ['R1', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7'],
    issues: [],
    warnings: [],
    totalPriceVnd,
    pcTotalPriceVnd: totalPriceVnd,
    peripheralsTotalPriceVnd: 0,
    createdAt: new Date().toISOString(),
    scores: {
      sPerf: 80,
      sValue: 82,
      sFit: 90,
      sQuiet: 78,
      sUpgrade: 75,
      sOverall: 82,
      psuLoadPercent: 49,
      hasEstimatedBenchmark: false,
      metrics: {
        fps1080p: 165,
        fps2k: 95,
        render4kScore: 76,
        estimatedWatts: 320,
        noiseDb: 34,
        bottleneckPct: 4,
        bottleneckSide: 'BALANCED',
      },
    },
    slots: chosen.map((p) => ({
      category: p.category,
      tier: 'CORE',
      quantity: 1,
      componentId: p.id,
      name: p.name,
      brand: p.brand,
      priceVnd: p.priceVnd,
      imageUrl: p.imageUrl,
      specSummary: '',
    })),
  };
}

describe('Workbench Smart Auto-Suggest & Compatibility Guard', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAppStore.getState().clearWorkbench();
    useAppStore.setState({ toastMessage: null });
  });

  it('TH1: auto-runs on empty desk, blocks duplicate click without changes, auto-replaces on criteria change, and resets useIgpu when switching away from office_igpu', async () => {
    const recommendCalls: Array<Record<string, unknown>> = [];

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/api/catalog/components')) {
        return new Response(JSON.stringify({ success: true, data: { items: CATALOG_PARTS } }), {
          status: 200,
        });
      }
      if (url.includes('/api/compatibility/check')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              isCompatible: true,
              verificationStatus: 'VERIFIED',
              checkedRules: ['R1', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7'],
              issues: [],
              warnings: [],
              totalPriceVnd: 17_300_000,
              filledSlotsCount: 8,
              scores: null,
            },
          }),
          { status: 200 },
        );
      }
      if (url.includes('/api/recommendations/generate')) {
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
        recommendCalls.push(body);
        const build = makeBuildSnapshot({
          id: `b-${recommendCalls.length}`,
          useIgpu: Boolean(body.useIgpu),
          cpuIdx: body.useIgpu ? 2 : 0,
        });
        return new Response(JSON.stringify({ success: true, data: { builds: [build] } }), {
          status: 200,
        });
      }
      return new Response(JSON.stringify({ success: true, data: {} }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    renderWorkbench();
    // Wait for catalog to load
    expect(await screen.findByText('Intel Core i5-12400F')).toBeInTheDocument();

    const suggestBtn = screen.getByRole('button', { name: /Gợi ý tối ưu/i });

    // 1. Empty desk -> runs immediately (call #1)
    fireEvent.click(suggestBtn);
    await waitFor(() => expect(recommendCalls).toHaveLength(1));
    expect(recommendCalls[0]).toMatchObject({
      budget: 25_000_000,
      workloadId: 'gaming_2k_aaa',
      objectivePolicy: 'BEST_BALANCED',
      useIgpu: false,
    });

    // 2. Click again WITHOUT changing anything -> 0 extra API calls + toast
    fireEvent.click(suggestBtn);
    await waitFor(() => {
      expect(useAppStore.getState().toastMessage).toMatch(/đã là phương án tối ưu/i);
    });
    expect(recommendCalls).toHaveLength(1);

    // 3. Switch workload to office_igpu -> auto-replaces without dialog (call #2)
    fireEvent.change(screen.getByLabelText('Mục đích sử dụng'), {
      target: { value: 'office_igpu' },
    });
    fireEvent.click(suggestBtn);
    await waitFor(() => expect(recommendCalls).toHaveLength(2));
    expect(recommendCalls[1]).toMatchObject({
      workloadId: 'office_igpu',
      useIgpu: true,
    });
    expect(useAppStore.getState().workbenchUseIgpu).toBe(true);

    // 4. Switch back to gaming_2k_aaa + 15tr + MAX_UPGRADEABILITY -> MUST NOT stay stuck on office_igpu! (call #3)
    fireEvent.change(screen.getByLabelText('Mục đích sử dụng'), {
      target: { value: 'gaming_2k_aaa' },
    });
    fireEvent.change(screen.getByLabelText('Ngân sách gợi ý'), {
      target: { value: '15000000' },
    });
    fireEvent.change(screen.getByLabelText('Ưu tiên tối ưu'), {
      target: { value: 'MAX_UPGRADEABILITY' },
    });
    fireEvent.click(suggestBtn);
    await waitFor(() => expect(recommendCalls).toHaveLength(3));
    expect(recommendCalls[2]).toMatchObject({
      budget: 15_000_000,
      workloadId: 'gaming_2k_aaa',
      objectivePolicy: 'MAX_UPGRADEABILITY',
      useIgpu: false,
    });
  });

  it('TH2: detects socket conflict even if backend check errors (never fake "Tương thích 100%"), prompts conflict dialog with Có/Không', async () => {
    const recommendCalls: Array<Record<string, unknown>> = [];

    // Pre-mount incompatible AM4 CPU + LGA1700 Mainboard + 6 other core parts (8/8)
    useAppStore.setState({
      workbenchSlots: {
        CPU: CATALOG_PARTS[1]!, // AM4
        MAINBOARD: CATALOG_PARTS[3]!, // LGA1700
        RAM: CATALOG_PARTS[4]!,
        GPU: CATALOG_PARTS[5]!,
        PSU: CATALOG_PARTS[7]!,
        CASE: CATALOG_PARTS[8]!,
        COOLER: CATALOG_PARTS[9]!,
        SSD: CATALOG_PARTS[10]!,
      },
    });

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/api/catalog/components')) {
        return new Response(JSON.stringify({ success: true, data: { items: CATALOG_PARTS } }), {
          status: 200,
        });
      }
      if (url.includes('/api/compatibility/check')) {
        // Simulate backend compatibility error -> local conflict fallback MUST still catch socket mismatch!
        return new Response(
          JSON.stringify({ success: false, error: { code: 'ERR', message: 'Server error' } }),
          { status: 500 },
        );
      }
      if (url.includes('/api/recommendations/generate')) {
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
        recommendCalls.push(body);
        return new Response(
          JSON.stringify({ success: true, data: { builds: [makeBuildSnapshot({ id: 'b-fixed' })] } }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ success: true, data: {} }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    renderWorkbench();
    // Wait for catalog to finish loading in left picker (i5-12400F is compatible with H610M LGA1700)
    expect(await screen.findByText('Intel Core i5-12400F')).toBeInTheDocument();
    expect(screen.getByText('AMD Ryzen 5 5600')).toBeInTheDocument();

    // Must NOT show fake green "Tương thích 100%", must show "1 xung đột"
    expect(screen.queryByText(/Tương thích 100%/i)).not.toBeInTheDocument();
    expect(screen.getByText(/1 xung đột/i)).toBeInTheDocument();

    // Click Gợi ý tối ưu -> Conflict AlertDialog appears
    fireEvent.click(screen.getByRole('button', { name: /Gợi ý tối ưu/i }));
    expect(
      await screen.findByText(
        /Hiện tại có các linh kiện đang bị xung đột, bạn có muốn đổi sang phương án tối ưu khác không/i,
      ),
    ).toBeInTheDocument();

    // Click "Không" -> keeps current conflicted build, 0 API calls
    fireEvent.click(screen.getByRole('button', { name: /^Không$/i }));
    expect(recommendCalls).toHaveLength(0);
    expect(useAppStore.getState().workbenchSlots.CPU?.id).toBe(CATALOG_PARTS[1]!.id);

    // Click Gợi ý tối ưu again -> Click "Có" -> replaces with fresh optimal build
    fireEvent.click(screen.getByRole('button', { name: /Gợi ý tối ưu/i }));
    fireEvent.click(await screen.findByRole('button', { name: /^Có$/i }));

    await waitFor(() => expect(recommendCalls).toHaveLength(1));
    expect(recommendCalls[0]?.pinnedSlots).toBeUndefined();
    expect(useAppStore.getState().workbenchSlots.CPU?.id).toBe(CATALOG_PARTS[0]!.id);
  });

  it('TH3 + Fallback: asks to keep compatible manually picked parts; handles Có (pinnedSlots), fallback on BUDGET_EXCEEDED, and Không (fresh rebuild)', async () => {
    const recommendCalls: Array<Record<string, unknown>> = [];

    // User manually picked expensive RTX 4070 (16.49M) with no conflict
    useAppStore.setState({
      workbenchSlots: {
        GPU: CATALOG_PARTS[6]!,
      },
    });

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/api/catalog/components')) {
        return new Response(JSON.stringify({ success: true, data: { items: CATALOG_PARTS } }), {
          status: 200,
        });
      }
      if (url.includes('/api/compatibility/check')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              isCompatible: true,
              verificationStatus: 'PARTIAL',
              checkedRules: ['R1'],
              issues: [],
              warnings: [],
              totalPriceVnd: 16_490_000,
              filledSlotsCount: 1,
              scores: null,
            },
          }),
          { status: 200 },
        );
      }
      if (url.includes('/api/recommendations/generate')) {
        const body = JSON.parse(String(init?.body)) as {
          budget: number;
          pinnedSlots?: Record<string, string>;
        };
        recommendCalls.push(body);
        // Simulate BUDGET_EXCEEDED when pinning RTX 4070 at 15M
        if (body.pinnedSlots?.GPU === CATALOG_PARTS[6]!.id && body.budget < 24_000_000) {
          return new Response(
            JSON.stringify({
              success: false,
              error: {
                code: 'BUDGET_EXCEEDED',
                message: 'Ngân sách 15 triệu chưa đủ khi giữ RTX 4070.',
                details: { minFeasiblePriceVnd: 23_800_000, deficitVnd: 8_800_000 },
              },
            }),
            { status: 422 },
          );
        }
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              builds: [
                makeBuildSnapshot({
                  id: `b-pin-${recommendCalls.length}`,
                  gpuIdx: body.pinnedSlots?.GPU === CATALOG_PARTS[6]!.id ? 6 : 5,
                }),
              ],
            },
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ success: true, data: {} }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    renderWorkbench();
    // Wait for catalog to load (i5-12400F appears in left picker)
    expect(await screen.findByText('Intel Core i5-12400F')).toBeInTheDocument();
    expect(screen.getByText('ASUS Dual GeForce RTX 4070')).toBeInTheDocument();

    // Set budget to 15M & click Gợi ý tối ưu
    fireEvent.change(screen.getByLabelText('Ngân sách gợi ý'), {
      target: { value: '15000000' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Gợi ý tối ưu/i }));

    // Keep-or-replace AlertDialog appears
    expect(
      await screen.findByText(/Bạn có muốn giữ lại những linh kiện trước đó đã chọn rồi hay không/i),
    ).toBeInTheDocument();

    // Click "Có" -> tries with pinnedSlots -> hits 422 BUDGET_EXCEEDED -> Fallback dialog appears
    fireEvent.click(screen.getByRole('button', { name: /^Có$/i }));
    expect(
      await screen.findByText(/Không thể giữ toàn bộ linh kiện đã chọn/i),
    ).toBeInTheDocument();
    expect(recommendCalls[0]?.pinnedSlots).toEqual({ GPU: CATALOG_PARTS[6]!.id });

    // Click "Nâng lên 24 triệu" -> retries with budget 24M & pinnedSlots -> succeeds keeping RTX 4070!
    fireEvent.click(screen.getByRole('button', { name: /Nâng lên 24 triệu/i }));
    await waitFor(() => expect(recommendCalls).toHaveLength(2));
    expect(recommendCalls[1]).toMatchObject({
      budget: 24_000_000,
      pinnedSlots: { GPU: CATALOG_PARTS[6]!.id },
    });
    expect(useAppStore.getState().workbenchSlots.GPU?.id).toBe(CATALOG_PARTS[6]!.id);

    // Manually swap to a different compatible LGA1700 CPU via UI picker -> click Gợi ý tối ưu -> choose "Không" -> runs fresh rebuild WITHOUT pinnedSlots
    fireEvent.click(screen.getByText('Intel Core i5-12400 (UHD 730 iGPU)'));
    await waitFor(() => {
      expect(useAppStore.getState().workbenchSlots.CPU?.id).toBe(CATALOG_PARTS[2]!.id);
    });
    fireEvent.click(screen.getByRole('button', { name: /Gợi ý tối ưu/i }));
    expect(
      await screen.findByText(/Bạn có muốn giữ lại những linh kiện trước đó đã chọn rồi hay không/i),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Không$/i }));
    await waitFor(() => expect(recommendCalls).toHaveLength(3));
    expect(recommendCalls[2]?.pinnedSlots).toBeUndefined();
    expect(useAppStore.getState().workbenchSlots.GPU?.id).toBe(CATALOG_PARTS[5]!.id);
  });

  it('System errors: handles fresh BUDGET_EXCEEDED with budget-bump dialog and gracefully reports 500 server error without crashing', async () => {
    let callNum = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/api/catalog/components')) {
        return new Response(JSON.stringify({ success: true, data: { items: CATALOG_PARTS } }), {
          status: 200,
        });
      }
      if (url.includes('/api/compatibility/check')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              isCompatible: true,
              verificationStatus: 'VERIFIED',
              checkedRules: ['R1'],
              issues: [],
              warnings: [],
              totalPriceVnd: 18_500_000,
              filledSlotsCount: 8,
              scores: null,
            },
          }),
          { status: 200 },
        );
      }
      if (url.includes('/api/recommendations/generate')) {
        callNum++;
        const body = JSON.parse(String(init?.body)) as { budget: number };
        if (callNum === 1) {
          return new Response(
            JSON.stringify({
              success: false,
              error: {
                code: 'BUDGET_EXCEEDED',
                message: 'Cấu hình tối thiểu cần 18.200.000 VND.',
                details: { minFeasiblePriceVnd: 18_200_000, deficitVnd: 3_200_000 },
              },
            }),
            { status: 422 },
          );
        }
        if (callNum === 2) {
          expect(body.budget).toBe(19_000_000);
          return new Response(
            JSON.stringify({ success: true, data: { builds: [makeBuildSnapshot({ id: 'b-19m' })] } }),
            { status: 200 },
          );
        }
        return new Response(
          JSON.stringify({
            success: false,
            error: { code: 'INTERNAL_ERROR', message: 'Lỗi máy chủ tạm thời' },
          }),
          { status: 500 },
        );
      }
      return new Response(JSON.stringify({ success: true, data: {} }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    renderWorkbench();
    expect(await screen.findByText('Intel Core i5-12400F')).toBeInTheDocument();

    // Fresh solve at 15M -> hits 422 BUDGET_EXCEEDED -> opens budget-too-low dialog
    fireEvent.change(screen.getByLabelText('Ngân sách gợi ý'), { target: { value: '15000000' } });
    fireEvent.click(screen.getByRole('button', { name: /Gợi ý tối ưu/i }));
    expect(
      await screen.findByText(/Ngân sách chưa đủ cho cấu hình tối thiểu/i),
    ).toBeInTheDocument();

    // Click "Nâng ngân sách lên 19 triệu" -> retries & succeeds
    fireEvent.click(screen.getByRole('button', { name: /Nâng ngân sách lên 19 triệu/i }));
    await waitFor(() => expect(callNum).toBe(2));
    expect(useAppStore.getState().workbenchSlots.CPU?.id).toBe(CATALOG_PARTS[0]!.id);

    // Change budget to 32M -> trigger 500 error -> toast shown cleanly, existing build preserved
    fireEvent.change(screen.getByLabelText('Ngân sách gợi ý'), { target: { value: '32000000' } });
    fireEvent.click(screen.getByRole('button', { name: /Gợi ý tối ưu/i }));
    await waitFor(() => {
      expect(useAppStore.getState().toastMessage).toMatch(/Lỗi máy chủ tạm thời/i);
    });
    expect(useAppStore.getState().workbenchSlots.CPU?.id).toBe(CATALOG_PARTS[0]!.id);
  });
});
