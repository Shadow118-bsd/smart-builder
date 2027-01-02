import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ConfiguratorPage } from '../features/configurator/ConfiguratorPage';
import { HomePage } from '../features/home/HomePage';
import { AdminPage } from '../features/admin/AdminPage';
import { CartCheckoutPage } from '../features/commerce/CartCheckoutPage';
import { WorkbenchPage } from '../features/workbench/WorkbenchPage';
import { useAppStore } from '../stores/app-store';
import type { BuildSnapshot, ComponentItem, WorkloadItem } from '../lib/types';

function renderWithQuery(ui: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

const SAMPLE_WORKLOADS: WorkloadItem[] = [
  {
    id: 'graphic_design_2d',
    name: 'Thiết kế Đồ họa 2D',
    description: 'Photoshop, Illustrator, Figma',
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
    description: 'GPU CUDA VRAM lớn cho render 3D',
    alphaCpu: 0.3,
    betaPerf: 0.55,
    betaFit: 0.25,
    betaValue: 0.2,
    minRamGb: 32,
    minVramGb: 12,
    minSsdGb: 1000,
  },
];

const SAMPLE_BUILD: BuildSnapshot = {
  id: 'b-m3-1',
  sessionId: null,
  parentBuildId: null,
  workloadId: 'graphic_design_2d',
  objectivePolicy: 'BEST_BALANCED',
  useIgpu: false,
  totalPriceVnd: 26_440_000,
  pcTotalPriceVnd: 20_750_000,
  peripheralsTotalPriceVnd: 5_690_000,
  isCompatible: true,
  verificationStatus: 'VERIFIED',
  checkedRules: ['R1', 'R2', 'R3'],
  issues: [],
  warnings: [],
  scores: {
    sPerf: 84,
    sValue: 86,
    sFit: 94,
    sOverall: 87,
    sQuiet: 82,
    sUpgrade: 88,
    sBalance: 96,
    psuLoadPercent: 58,
    hasEstimatedBenchmark: false,
    metrics: {
      fps1080p: 285,
      fps2k: 82,
      render4kScore: 76,
      estimatedWatts: 380,
      noiseDb: 34,
      bottleneckPct: 6,
      bottleneckSide: 'BALANCED',
    },
    rationale: 'Phân bổ cân đối CPU đa nhân và GPU VRAM lớn cho thiết kế 2D kèm màn 2K.',
    pros: ['Cân bằng CPU ↔ GPU ổn định', 'Màn hình chuẩn màu 100% sRGB'],
    tradeoffs: ['Không tối ưu bằng máy trạm Xeon cho render farm'],
    budgetAllocation: {
      cpuPct: 16,
      gpuPct: 43,
      platformPct: 21,
      peripheralsPct: 20,
    },
  },
  slots: [
    {
      category: 'CPU',
      tier: 'CORE',
      componentId: 'cpu-1',
      name: 'Intel Core i5-13400F',
      brand: 'Intel',
      priceVnd: 4_290_000,
      imageUrl: '/assets/parts/cpu.svg',
      specSummary: 'LGA1700 · 65W',
    },
    {
      category: 'HDD',
      tier: 'EXPANSION',
      componentId: 'hdd-1',
      name: 'WD Blue 2TB 3.5"',
      brand: 'WD',
      priceVnd: 1_590_000,
      imageUrl: '/assets/parts/ssd.svg',
      specSummary: '2TB SATA III',
    },
    {
      category: 'MONITOR',
      tier: 'PERIPHERAL',
      componentId: 'mon-1',
      name: 'Dell UltraSharp U2724D 27" 2K',
      brand: 'Dell',
      priceVnd: 7_490_000,
      imageUrl: '/assets/parts/case.svg',
      specSummary: '27" · 2K IPS',
    },
  ],
  createdAt: new Date().toISOString(),
};

describe('Member 3 Chặng 2B — Dynamic Workloads, XAI Review Dialog, 3-Tier Tabs & Real SePay', () => {
  beforeEach(() => {
    useAppStore.setState({
      token: 'jwt-test',
      user: {
        id: 'u-admin',
        email: 'admin@smartpc.example',
        fullName: 'Quản trị Viên',
        role: 'ADMIN',
        phone: '0909123456',
        defaultAddress: '268 Lý Thường Kiệt, Quận 10, TP.HCM',
      },
      adminSection: 'workloads',
      recentBuilds: [SAMPLE_BUILD],
      activeBuildId: SAMPLE_BUILD.id,
      cartTab: 'cart',
    });
  });

  it('ConfiguratorPage renders dynamic workload title, sBalance, static budget bar, Review dialog & 3-tier tabs', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/api/catalog/workloads')) {
          return new Response(JSON.stringify({ success: true, data: { items: SAMPLE_WORKLOADS } }), {
            status: 200,
          });
        }
        return new Response(JSON.stringify({ success: true, data: { items: [] } }), { status: 200 });
      }),
    );

    renderWithQuery(<ConfiguratorPage />);

    expect((await screen.findAllByText('Thiết kế Đồ họa 2D')).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/Cân bằng CPU–GPU 96\/100/i)).toBeInTheDocument();
    expect(screen.getByText('GPU 43%')).toBeInTheDocument();
    expect(screen.getByText('Nền tảng 21%')).toBeInTheDocument();
    expect(screen.getByText('CPU 16%')).toBeInTheDocument();
    expect(screen.getByText('Ngoại vi 20%')).toBeInTheDocument();
    expect(
      screen.getByRole('img', {
        name: /Phân bổ ngân sách: GPU 43%, Nền tảng 21%, CPU 16%, Ngoại vi 20%/i,
      }),
    ).toBeInTheDocument();

    // Open XAI review dialog
    fireEvent.click(screen.getByRole('button', { name: /Xem chi tiết nhận xét/i }));
    expect(
      await screen.findByText(/Phân bổ cân đối CPU đa nhân và GPU VRAM lớn/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/Màn hình chuẩn màu 100% sRGB/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Đã hiểu/i }));

    // Switch 3-tier spec tabs
    fireEvent.click(screen.getByRole('tab', { name: /Mở rộng \(1\)/i }));
    expect(await screen.findByText(/WD Blue 2TB/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /Ngoại vi \(1\)/i }));
    expect(await screen.findByText(/Dell UltraSharp U2724D/i)).toBeInTheDocument();
  });

  it('AdminPage workloads tab lists API workloads, creates a new workload, and confirms delete', async () => {
    let items = [...SAMPLE_WORKLOADS];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/api/catalog/workloads') && (!init?.method || init.method === 'GET')) {
        return new Response(JSON.stringify({ success: true, data: { items } }), { status: 200 });
      }
      if (url.endsWith('/api/catalog/workloads') && init?.method === 'POST') {
        const body = JSON.parse(String(init.body)) as WorkloadItem;
        items = [...items, body];
        return new Response(JSON.stringify({ success: true, data: body }), { status: 201 });
      }
      if (url.includes('/api/catalog/workloads/3d_render_ai') && init?.method === 'DELETE') {
        items = items.filter((x) => x.id !== '3d_render_ai');
        return new Response(
          JSON.stringify({ success: true, data: { deleted: true, id: '3d_render_ai' } }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ success: true, data: { items: [] } }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    renderWithQuery(<AdminPage />);

    expect(await screen.findByText('Thiết kế Đồ họa 2D')).toBeInTheDocument();

    // Create new workload
    fireEvent.click(screen.getByRole('button', { name: /Thêm nhu cầu mới/i }));
    fireEvent.change(screen.getByLabelText(/Tên hiển thị/i), { target: { value: 'Stream & Quay dựng' } });
    fireEvent.change(screen.getByLabelText(/Mã định danh/i), { target: { value: 'stream_live' } });
    fireEvent.click(screen.getByRole('button', { name: /Tạo nhu cầu/i }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/catalog/workloads',
        expect.objectContaining({ method: 'POST' }),
      );
    });

    // Delete with confirmation
    fireEvent.click(screen.getByRole('button', { name: 'Xóa 3D Kiến trúc & AI Local' }));
    fireEvent.click(await screen.findByRole('button', { name: /Xác nhận xóa/i }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/catalog/workloads/3d_render_ai',
        expect.objectContaining({ method: 'DELETE' }),
      );
    });
  });

  it('CartCheckoutPage merges custom recipient name into note and displays real sepayBankInfo', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/api/cart')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              cartId: 'c1',
              items: [
                {
                  id: 'ci-1',
                  componentId: 'cpu-1',
                  quantity: 1,
                  bundleBuildId: null,
                  currentPriceVnd: 4_290_000,
                  lineTotalVnd: 4_290_000,
                  component: {
                    id: 'cpu-1',
                    name: 'Intel Core i5-13400F',
                    brand: 'Intel',
                    category: 'CPU',
                    imageUrl: '/assets/parts/cpu.svg',
                    stockQuantity: 10,
                  },
                },
              ],
              totalAmountVnd: 4_290_000,
            },
          }),
          { status: 200 },
        );
      }
      if (url.endsWith('/api/orders') && init?.method === 'POST') {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              id: 'ord-qr-1',
              orderCode: 'SPCBQR1234',
              shippingAddress: '268 Lý Thường Kiệt, Quận 10, TP.HCM',
              phone: '0909123456',
              paymentMethod: 'BANK_TRANSFER_SEPAY',
              paymentStatus: 'UNPAID',
              orderStatus: 'PENDING_CONFIRMATION',
              totalAmountVnd: 4_290_000,
              vietQrUrl: null,
              sepayBankInfo: {
                bankCode: 'Vietcombank',
                accountNumber: '0123456789',
                accountName: 'CONG TY SPC',
                configured: true,
              },
              createdAt: new Date().toISOString(),
              items: [],
            },
          }),
          { status: 201 },
        );
      }
      if (url.includes('/payment-status')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              id: 'ord-qr-1',
              orderCode: 'SPCBQR1234',
              paymentStatus: 'UNPAID',
            },
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ success: true, data: { items: [] } }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    renderWithQuery(<CartCheckoutPage />);

    const recipientInput = await screen.findByLabelText(/Họ tên người nhận/i);
    fireEvent.change(recipientInput, { target: { value: 'Trần Văn B' } });

    fireEvent.click(screen.getByRole('button', { name: /Tiếp tục thanh toán VietQR/i }));

    // Verify note merged recipientName cleanly without unknown field
    await waitFor(() => {
      const orderCall = fetchMock.mock.calls.find(
        ([u, init]) => String(u).endsWith('/api/orders') && init?.method === 'POST',
      );
      expect(orderCall).toBeTruthy();
      const body = JSON.parse(String(orderCall![1]!.body));
      expect(body.recipientName).toBeUndefined();
      expect(body.note).toContain('[Người nhận: Trần Văn B]');
    });

    // Real sepayBankInfo shown & Dev simulate button hidden when configured=true
    expect(await screen.findByText('0123456789')).toBeInTheDocument();
    expect(screen.getByText('CONG TY SPC')).toBeInTheDocument();
    expect(screen.queryByText(/Giả lập Dev/i)).not.toBeInTheDocument();

    // Manual poll button calls /payment-status
    fireEvent.click(screen.getByRole('button', { name: /Kiểm tra thanh toán ngay/i }));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/orders/ord-qr-1/payment-status',
        expect.anything(),
      );
    });
  });

  it('WorkbenchPage shows Amber "Khuyên cân nhắc" badge on H610M with i5-14600K, supports RAM qty stepper, and opens 3-button advisory dialog', async () => {
    const basePart = {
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
    };
    const cpu14600k: ComponentItem = {
      ...basePart,
      id: 'cpu-14600k',
      externalSku: 'CPU-INT-14600K',
      name: 'Intel Core i5-14600K',
      brand: 'Intel',
      category: 'CPU',
      slotGroup: 'CORE',
      priceVnd: 7_490_000,
      stockQuantity: 10,
      imageUrl: '/assets/parts/cpu.svg',
      colorTheme: 'BLACK',
      specVerified: true,
      specSource: 'SEED',
      socket: 'LGA1700',
      tdpWatts: 125,
      hasIntegratedGpu: true,
      benchmarkScore: 22400,
    };
    const mbH610: ComponentItem = {
      ...basePart,
      id: 'mb-h610',
      externalSku: 'MB-H610M',
      name: 'ASRock H610M-HVS/M.2 R2.0 (DDR4)',
      brand: 'ASRock',
      category: 'MAINBOARD',
      slotGroup: 'CORE',
      priceVnd: 1_850_000,
      stockQuantity: 10,
      imageUrl: '/assets/parts/mainboard.svg',
      colorTheme: 'BLACK',
      specVerified: true,
      specSource: 'SEED',
      socket: 'LGA1700',
      ramType: 'DDR4',
      ramSlots: 2,
      formFactor: 'mATX',
    };
    const mbB760: ComponentItem = {
      ...basePart,
      id: 'mb-b760',
      externalSku: 'MB-B760M',
      name: 'MSI MAG B760M MORTAR (DDR4)',
      brand: 'MSI',
      category: 'MAINBOARD',
      slotGroup: 'CORE',
      priceVnd: 3_690_000,
      stockQuantity: 10,
      imageUrl: '/assets/parts/mainboard.svg',
      colorTheme: 'BLACK',
      specVerified: true,
      specSource: 'SEED',
      socket: 'LGA1700',
      ramType: 'DDR4',
      ramSlots: 4,
      formFactor: 'mATX',
    };
    const ram1x8: ComponentItem = {
      ...basePart,
      id: 'ram-d4-8',
      externalSku: 'RAM-D4-8',
      name: 'Kingston 8GB (1x8GB) DDR4',
      brand: 'Kingston',
      category: 'RAM',
      slotGroup: 'CORE',
      priceVnd: 550_000,
      stockQuantity: 10,
      imageUrl: '/assets/parts/ram.svg',
      colorTheme: 'BLACK',
      specVerified: true,
      specSource: 'SEED',
      ramType: 'DDR4',
      ramSticks: 1,
      ramCapacityGb: 8,
    };

    const checkPayloads: Array<Record<string, unknown>> = [];
    const recommendCalls: Array<Record<string, unknown>> = [];

    useAppStore.getState().clearWorkbench();
    useAppStore.setState({
      workbenchSlots: {
        CPU: cpu14600k,
        MAINBOARD: mbH610,
        RAM: ram1x8,
      },
    });

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes('/api/catalog/workloads')) {
          return new Response(JSON.stringify({ success: true, data: { items: SAMPLE_WORKLOADS } }), {
            status: 200,
          });
        }
        if (url.includes('/api/catalog/components')) {
          return new Response(
            JSON.stringify({
              success: true,
              data: { items: [cpu14600k, mbH610, mbB760, ram1x8] },
            }),
            { status: 200 },
          );
        }
        if (url.includes('/api/compatibility/check')) {
          if (init?.body) checkPayloads.push(JSON.parse(String(init.body)));
          return new Response(
            JSON.stringify({
              success: true,
              data: {
                isCompatible: true,
                verificationStatus: 'PARTIAL',
                checkedRules: ['R1', 'R2'],
                issues: [],
                warnings: [],
                totalPriceVnd: 9_890_000,
                filledSlotsCount: 3,
                scores: null,
              },
            }),
            { status: 200 },
          );
        }
        if (url.includes('/api/recommendations/generate')) {
          if (init?.body) recommendCalls.push(JSON.parse(String(init.body)));
          return new Response(JSON.stringify({ success: true, data: { builds: [SAMPLE_BUILD] } }), {
            status: 200,
          });
        }
        return new Response(JSON.stringify({ success: true, data: {} }), { status: 200 });
      }),
    );

    renderWithQuery(<WorkbenchPage />);

    // 1. Switch left picker to MAINBOARD -> H610M shows Amber "Khuyên cân nhắc" even with "Chỉ món hợp" ON
    fireEvent.click(await screen.findByText(/^Mainboard$/i));
    expect(await screen.findByText('Khuyên cân nhắc')).toBeInTheDocument();
    expect(screen.getByText(/Main phổ thông kéo Intel Core i5-14600K/i)).toBeInTheDocument();

    // 2. Click RAM "+" stepper -> sends quantities: { RAM: 2, SSD: 1 } to /compatibility/check
    fireEvent.click(screen.getByLabelText('Tăng số lượng RAM'));
    await waitFor(() =>
      expect(
        checkPayloads.some((p) => {
          const q = p.quantities as { RAM?: number } | undefined;
          return q?.RAM === 2;
        }),
      ).toBe(true),
    );

    // 3. Click "Gợi ý tối ưu" -> 3-button Advisory Dialog opens for VRM warning -> unpins ONLY MAINBOARD
    fireEvent.click(screen.getByRole('button', { name: /Gợi ý tối ưu/i }));
    expect(await screen.findByText(/Lưu ý trước khi gợi ý tối ưu/i)).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole('button', { name: /Đổi riêng các món chưa hợp & giữ các món còn lại/i }),
    );

    await waitFor(() => expect(recommendCalls).toHaveLength(1));
    const pinned = recommendCalls[0]?.pinnedSlots as Record<string, string> | undefined;
    expect(pinned?.CPU).toBe('cpu-14600k');
    expect(pinned?.MAINBOARD).toBeUndefined();
  });

  it('ConfiguratorPage renders salesAdvisory 2-option card and surplusAdvice card, dispatching requirementOverride on click', async () => {
    const chatBodies: Array<Record<string, unknown>> = [];
    const prevBuild: BuildSnapshot = {
      ...SAMPLE_BUILD,
      id: 'b-m3-prev',
      totalPriceVnd: 22_000_000,
      pcTotalPriceVnd: 22_000_000,
      peripheralsTotalPriceVnd: 0,
    };

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes('/api/catalog/workloads')) {
          return new Response(JSON.stringify({ success: true, data: { items: SAMPLE_WORKLOADS } }), {
            status: 200,
          });
        }
        if (url.includes('/api/catalog/components')) {
          return new Response(JSON.stringify({ success: true, data: { items: [] } }), {
            status: 200,
          });
        }
        if (url.includes('/api/assistant/chat')) {
          const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
          chatBodies.push(body);
          const turn = chatBodies.length;
          return new Response(
            JSON.stringify({
              success: true,
              data: {
                conversationId: 'conv-adv-1',
                routeUsed: 'HYBRID_SOLVE',
                llmCallsCount: 0,
                stepsExecuted: 1,
                loopAborted: false,
                replyText: 'Đã kiểm tra linh kiện bạn nhắc.',
                proposals: [],
                warnings: [],
                build: turn === 1 ? prevBuild : SAMPLE_BUILD,
                salesAdvisory:
                  turn === 2
                    ? {
                        hasFindings: true,
                        source: 'FACT_RENDERER',
                        summaryText: 'Main H610M hơi yếu khi ghép i5-14600K.',
                        findings: [
                          {
                            componentId: 'mb-h610',
                            componentName: 'ASRock H610M',
                            category: 'MAINBOARD',
                            severity: 'WARN',
                            code: 'WARN_VRM_CPU_MISMATCH',
                            reason: 'Dễ nóng mạch VRM.',
                            recommendation: 'Nên lên B760M.',
                          },
                        ],
                        options: [
                          {
                            id: 'TECH_RECOMMENDED',
                            title: 'Áp dụng phương án kỹ thuật viên khuyên dùng',
                            subtitle: 'Tối ưu cân bằng trong 30 triệu.',
                            requirementOverride: { clearPinnedSlots: true, budgetVnd: 30_000_000 },
                          },
                          {
                            id: 'KEEP_MENTIONS',
                            title: 'Giữ 100% món bạn đã nhắc',
                            subtitle: 'Chấp nhận lưu ý VRM.',
                            requirementOverride: {
                              clearPinnedSlots: true,
                              pinnedSlots: { CPU: 'cpu-14600k', MAINBOARD: 'mb-h610' },
                              budgetVnd: 30_000_000,
                            },
                          },
                        ],
                      }
                    : null,
                surplusAdvice:
                  turn >= 2
                    ? {
                        surplusVnd: 12_000_000,
                        surplusRatioPct: 24,
                        message: 'Cấu hình đã đạt mức tối ưu — bạn tiết kiệm được 12 triệu.',
                        recommendedUpgrades: [
                          {
                            id: 'ADD_MONITOR',
                            label: 'Thêm màn hình 2K chuẩn màu',
                            estimatedDeltaVnd: 7_490_000,
                            action: { includePeripherals: ['MONITOR'] },
                          },
                        ],
                      }
                    : null,
              },
            }),
            { status: 200 },
          );
        }
        return new Response(JSON.stringify({ success: true, data: {} }), { status: 200 });
      }),
    );

    renderWithQuery(<ConfiguratorPage />);

    const input = await screen.findByLabelText(/Nhập yêu cầu tư vấn cấu hình/i);
    // Turn 1 populates initial build so Turn 2 creates a real "Bản tạm trước đó"
    fireEvent.change(input, { target: { value: 'Đồ họa 2D 25 triệu' } });
    fireEvent.click(screen.getByRole('button', { name: /Gửi yêu cầu/i }));
    await waitFor(() => expect(chatBodies).toHaveLength(1));

    // Turn 2 triggers salesAdvisory + surplusAdvice and moves Turn 1 into previousBuild
    fireEvent.change(input, { target: { value: 'i5-14600K với H610' } });
    fireEvent.click(screen.getByRole('button', { name: /Gửi yêu cầu/i }));

    expect(await screen.findByText('Góp ý từ kỹ thuật viên')).toBeInTheDocument();
    expect(screen.getAllByText(/Tiết kiệm được/i).length).toBeGreaterThanOrEqual(1);

    // Bug 3 regression: switching to "Bản tạm trước đó" must hide active build's advisory & surplus banners
    fireEvent.click(await screen.findByRole('button', { name: 'Bản tạm trước đó' }));
    await waitFor(() => {
      expect(screen.queryByText('Góp ý từ kỹ thuật viên')).not.toBeInTheDocument();
      expect(screen.queryByText(/Tiết kiệm được/i)).not.toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Cấu hình hiện tại' }));
    expect(await screen.findByText('Góp ý từ kỹ thuật viên')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Giữ 100% món bạn đã nhắc/i }));
    await waitFor(() => expect(chatBodies).toHaveLength(3));
    expect(chatBodies[2]?.requirementOverride).toMatchObject({
      clearPinnedSlots: true,
      pinnedSlots: { CPU: 'cpu-14600k', MAINBOARD: 'mb-h610' },
      budgetVnd: 30_000_000,
    });
  });

  it('ConfiguratorPage opens Compare Dialog between activeBuild and previousBuild and toggles diff filter', async () => {
    const prevBuild: BuildSnapshot = {
      ...SAMPLE_BUILD,
      id: 'b-cmp-prev',
      totalPriceVnd: 22_000_000,
      pcTotalPriceVnd: 22_000_000,
      peripheralsTotalPriceVnd: 0,
      scores: {
        ...SAMPLE_BUILD.scores,
        sBalance: 82,
        metrics: {
          fps1080p: 150,
          fps2k: 112,
          render4kScore: 68,
          estimatedWatts: 340,
          noiseDb: 40,
          bottleneckPct: 12,
          bottleneckSide: 'BALANCED',
        },
      },
      slots: [
        {
          category: 'CPU',
          tier: 'CORE',
          quantity: 1,
          componentId: 'cpu-12400f',
          name: 'Intel Core i5-12400F',
          brand: 'Intel',
          priceVnd: 2_990_000,
          imageUrl: '/assets/parts/cpu.svg',
          specSummary: 'LGA1700 · 65W',
        },
        {
          category: 'COOLER',
          tier: 'CORE',
          quantity: 1,
          componentId: 'clr-single',
          name: 'ID-COOLING SE-214-XT',
          brand: 'ID-COOLING',
          priceVnd: 450_000,
          imageUrl: '/assets/parts/cooler.svg',
          specSummary: 'Tháp đơn 150mm',
        },
      ],
    };

    const currBuild: BuildSnapshot = {
      ...prevBuild,
      id: 'b-cmp-curr',
      totalPriceVnd: 22_890_000,
      pcTotalPriceVnd: 22_500_000,
      peripheralsTotalPriceVnd: 390_000,
      scores: {
        ...prevBuild.scores,
        sBalance: 88,
        metrics: {
          fps1080p: 155,
          fps2k: 115,
          render4kScore: 70,
          estimatedWatts: 350,
          noiseDb: 38,
          bottleneckPct: 9,
          bottleneckSide: 'BALANCED',
        },
      },
      slots: [
        prevBuild.slots[0]!,
        {
          category: 'COOLER',
          tier: 'CORE',
          quantity: 1,
          componentId: 'clr-dual',
          name: 'Thermalright Peerless Assassin 120 SE',
          brand: 'Thermalright',
          priceVnd: 950_000,
          imageUrl: '/assets/parts/cooler.svg',
          specSummary: 'Tháp đôi 155mm',
        },
        {
          category: 'MOUSE',
          tier: 'PERIPHERAL',
          quantity: 1,
          componentId: 'mouse-g102',
          name: 'Logitech G102 Lightsync',
          brand: 'Logitech',
          priceVnd: 390_000,
          imageUrl: '/assets/parts/mouse.svg',
          specSummary: 'Có dây · 8000 DPI',
        },
      ],
    };

    let callIdx = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/api/catalog/workloads')) {
          return new Response(JSON.stringify({ success: true, data: { items: SAMPLE_WORKLOADS } }), {
            status: 200,
          });
        }
        if (url.includes('/api/catalog/components')) {
          return new Response(JSON.stringify({ success: true, data: { items: [] } }), {
            status: 200,
          });
        }
        if (url.includes('/api/assistant/chat')) {
          callIdx += 1;
          return new Response(
            JSON.stringify({
              success: true,
              data: {
                conversationId: 'conv-cmp-1',
                routeUsed: 'HYBRID_SOLVE',
                llmCallsCount: 0,
                stepsExecuted: 1,
                loopAborted: false,
                replyText: 'Đã cập nhật cấu hình.',
                proposals: [],
                warnings: [],
                build: callIdx === 1 ? prevBuild : currBuild,
              },
            }),
            { status: 200 },
          );
        }
        return new Response(JSON.stringify({ success: true, data: {} }), { status: 200 });
      }),
    );

    renderWithQuery(<ConfiguratorPage />);

    const input = await screen.findByLabelText(/Nhập yêu cầu tư vấn cấu hình/i);
    // Before 2 builds exist, "So sánh" button should not appear
    expect(screen.queryByRole('button', { name: 'So sánh' })).not.toBeInTheDocument();

    fireEvent.change(input, { target: { value: 'Gaming 2K 25 triệu' } });
    fireEvent.click(screen.getByRole('button', { name: /Gửi yêu cầu/i }));
    await waitFor(() => expect(callIdx).toBe(1));

    fireEvent.change(input, { target: { value: 'Nâng tản nhiệt và thêm chuột' } });
    fireEvent.click(screen.getByRole('button', { name: /Gửi yêu cầu/i }));
    await waitFor(() => expect(callIdx).toBe(2));

    // Open Compare Dialog
    const cmpBtn = await screen.findByRole('button', { name: 'So sánh' });
    fireEvent.click(cmpBtn);

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('So sánh cấu hình hiện tại và bản tạm trước đó')).toBeInTheDocument();
    // Default filter shows only changed items (COOLER changed, MOUSE added; CPU hidden)
    expect(within(dialog).getByText('Thermalright Peerless Assassin 120 SE')).toBeInTheDocument();
    expect(within(dialog).getByText('Logitech G102 Lightsync')).toBeInTheDocument();
    expect(within(dialog).getByText('Đổi')).toBeInTheDocument();
    expect(within(dialog).getByText('Mới')).toBeInTheDocument();
    expect(within(dialog).queryByText('Intel Core i5-12400F')).not.toBeInTheDocument();
    expect(within(dialog).getAllByText(/\+890\.000/).length).toBeGreaterThanOrEqual(1);

    // Toggle "Xem tất cả" -> CPU appears as "Giữ nguyên"
    fireEvent.click(within(dialog).getByRole('button', { name: /Xem tất cả \(3\)/i }));
    expect(within(dialog).getAllByText('Intel Core i5-12400F')).toHaveLength(2);
    expect(within(dialog).getByText('Giữ nguyên')).toBeInTheDocument();

    // Footer restore/keep buttons removed
    expect(within(dialog).queryByRole('button', { name: 'Khôi phục bản trước' })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Giữ cấu hình hiện tại' })).not.toBeInTheDocument();
  });

  it('HomePage renders 2-column showcase, 3 editorial pillars, and live storefront preview without hardcoded SKU counts', async () => {
    const previewParts: ComponentItem[] = [
      {
        id: 'cpu-preview-1',
        externalSku: 'CPU-AMD-7600',
        name: 'AMD Ryzen 5 7600',
        brand: 'AMD',
        category: 'CPU',
        slotGroup: 'CORE',
        priceVnd: 5_290_000,
        stockQuantity: 10,
        imageUrl: '/assets/parts/products/cpu-amd-7600.webp',
        colorTheme: 'BLACK',
        isActive: true,
        specVerified: true,
        specSource: 'AMD Spec',
        socket: 'AM5',
        tdpWatts: 65,
        ramType: null,
        ramCapacityGb: null,
        formFactor: null,
        psuWattage: null,
        psuEfficiency: null,
        gpuLengthMm: null,
        maxGpuLengthMm: null,
        vramGb: null,
        coolerType: null,
        coolerHeightMm: null,
        maxCoolerHeightMm: null,
        ssdCapacityGb: null,
        ssdInterface: null,
        isEstimated: false,
      },
      {
        id: 'mon-preview-1',
        externalSku: 'MON-DELL-U2724D',
        name: 'Dell UltraSharp U2724D 27" 2K',
        brand: 'Dell',
        category: 'MONITOR',
        slotGroup: 'PERIPHERAL',
        priceVnd: 7_490_000,
        stockQuantity: 6,
        imageUrl: '/assets/parts/products/mon-asus-pa278qv.webp',
        colorTheme: 'BLACK',
        isActive: true,
        specVerified: true,
        specSource: 'Dell Spec',
        socket: null,
        tdpWatts: null,
        ramType: null,
        ramCapacityGb: null,
        formFactor: null,
        psuWattage: null,
        psuEfficiency: null,
        gpuLengthMm: null,
        maxGpuLengthMm: null,
        vramGb: null,
        coolerType: null,
        coolerHeightMm: null,
        maxCoolerHeightMm: null,
        ssdCapacityGb: null,
        ssdInterface: null,
        isEstimated: false,
      },
    ];

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/api/catalog/workloads')) {
          return new Response(JSON.stringify({ success: true, data: { items: SAMPLE_WORKLOADS } }), {
            status: 200,
          });
        }
        if (url.includes('/api/catalog/components')) {
          return new Response(JSON.stringify({ success: true, data: { items: previewParts } }), {
            status: 200,
          });
        }
        return new Response(JSON.stringify({ success: true, data: {} }), { status: 200 });
      }),
    );

    renderWithQuery(<HomePage />);

    // 2-column Hero showcase image & interactive scenario switch
    expect(
      screen.getByAltText(/Không gian cấu hình máy tính SPC Hardware Studio/i),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Đồ họa & Dựng phim' }));
    expect(await screen.findByText('Cấu hình Đồ họa & Dựng phim 4K')).toBeInTheDocument();

    // 3 pillars & zero SKU count suffix on storefront labels
    expect(screen.getByText('03 · Gian hàng linh kiện')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Xem toàn bộ gian hàng/i })).toBeInTheDocument();
    expect(screen.queryByText(/225 linh kiện/i)).not.toBeInTheDocument();

    // Live storefront preview renders items & switches tier tabs
    expect(await screen.findByText('AMD Ryzen 5 7600')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Màn hình & Ngoại vi' }));
    expect(await screen.findByText('Dell UltraSharp U2724D 27" 2K')).toBeInTheDocument();
  });
});
