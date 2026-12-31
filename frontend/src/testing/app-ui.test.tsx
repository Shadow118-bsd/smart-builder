import { describe, expect, it, vi, beforeEach } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { App } from '../app/App';
import { StorefrontPage } from '../features/storefront/StorefrontPage';
import { WorkbenchPage } from '../features/workbench/WorkbenchPage';
import { ProductThumb, STUDIO_PART_IMAGES } from '../components/ProductThumb';
import { useAppStore } from '../stores/app-store';

describe('Frontend Storefront, Configurator, Workbench, Cart & Theme Compliance', () => {
  beforeEach(() => {
    useAppStore.setState({
      activePage: 'home',
      user: null,
      token: null,
      authModalOpen: false,
      workbenchSlots: {},
      workbenchUseIgpu: false,
      workbenchAddons: [],
      workbenchPeripherals: [],
      workbenchActiveTier: 'CORE',
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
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
                    bundleBuildId: 'bnd-1',
                    currentPriceVnd: 2990000,
                    lineTotalVnd: 2990000,
                    component: {
                      id: 'cpu-1',
                      name: 'Intel Core i5-12400F',
                      brand: 'Intel',
                      category: 'CPU',
                      imageUrl: '/assets/parts/cpu.svg',
                      stockQuantity: 15,
                    },
                  },
                ],
                totalAmountVnd: 2990000,
              },
            }),
            { status: 200 },
          );
        }
        if (url.includes('/api/catalog/components')) {
          return new Response(
            JSON.stringify({
              success: true,
              data: {
                total: 1,
                items: [
                  {
                    id: 'cpu-1',
                    externalSku: 'CPU-INT-12400F',
                    name: 'Intel Core i5-12400F',
                    brand: 'Intel',
                    category: 'CPU',
                    priceVnd: 2990000,
                    stockQuantity: 15,
                    imageUrl: '/assets/parts/cpu.svg',
                    colorTheme: 'BLACK',
                    specVerified: true,
                    specSource: 'Intel ARK',
                    socket: 'LGA1700',
                    tdpWatts: 65,
                    ramType: null,
                    ramCapacityGb: null,
                    formFactor: null,
                    psuWattage: null,
                    gpuLengthMm: null,
                    vramGb: null,
                    coolerHeightMm: null,
                    ssdCapacityGb: null,
                    isEstimated: false,
                  },
                ],
              },
            }),
            { status: 200 },
          );
        }
        return new Response(JSON.stringify({ success: true, data: { items: [] } }), { status: 200 });
      }),
    );
  });

  it('renders Editorial Home first, switches to 3-tier Storefront, and opens centered product detail dialog', async () => {
    render(<App />);
    expect(screen.getByText(/Nói nhu cầu của bạn\./i)).toBeInTheDocument();

    const nav = screen.getByRole('navigation', { name: 'Điều hướng cửa hàng' });
    fireEvent.click(within(nav).getByText('Gian hàng'));

    const partHeading = await screen.findByText('Intel Core i5-12400F');
    expect(partHeading).toBeInTheDocument();
    const img = screen.getByAltText('Intel Core i5-12400F') as HTMLImageElement;
    expect(img.getAttribute('src')).toBe('/assets/parts/cpu.svg');

    // Ensure no internal backend enums or rule jargon leak onto customer UI
    const text = document.body.textContent ?? '';
    expect(text).not.toMatch(
      /\b(VERIFIED|PARTIAL|BUDGET_EXCEEDED|NO_CATALOG_SOLUTION|confirmationToken|HTTP 500|R1–R7|R1–R10|Grill-Me)\b/,
    );

    // Clicking product opens centered detail dialog with Specs above Packaging & explicit Add to Cart
    fireEvent.click(partHeading);
    expect(await screen.findByText('Thông số kỹ thuật chi tiết')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Thêm vào giỏ hàng/i })).toBeInTheDocument();
  });

  it('switches across Configurator (38/62), Workbench (35/65 3-tab, no docked AI), Saved and Cart cleanly', async () => {
    render(<App />);
    const nav = screen.getByRole('navigation', { name: 'Điều hướng cửa hàng' });

    fireEvent.click(within(nav).getByText('Tư vấn cấu hình'));
    expect(await screen.findByText(/Tìm cấu hình tối ưu ngay/i)).toBeInTheDocument();
    expect(screen.getByLabelText('Trợ lý AI cấu hình')).toBeInTheDocument();

    fireEvent.click(within(nav).getByText('Tự lắp thủ công'));
    expect(await screen.findByRole('tab', { name: /Lõi PC/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Mở rộng/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Ngoại vi/i })).toBeInTheDocument();
    expect(screen.getByText('Lưu cấu hình')).toBeInTheDocument();
    expect(screen.queryByLabelText('Trợ lý AI cấu hình')).not.toBeInTheDocument();

    fireEvent.click(within(nav).getByText('Đã lưu'));
    expect(await screen.findByText(/Đăng nhập để xem cấu hình đã lưu/i)).toBeInTheDocument();

    fireEvent.click(within(screen.getByRole('banner')).getByRole('button', { name: /Giỏ hàng/i }));
    expect(await screen.findByText(/Bộ PC đồng bộ/i)).toBeInTheDocument();
  });

  it('toggles Light Mode and Dark Mode cleanly and opens AuthModal from compact User dropdown', async () => {
    render(<App />);
    const themeBtn = screen.getByRole('button', { name: /Chuyển sang giao diện tối/i });
    fireEvent.click(themeBtn);
    expect(document.documentElement.classList.contains('dark')).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: /Chuyển sang giao diện sáng/i }));
    expect(document.documentElement.classList.contains('light')).toBe(true);

    fireEvent.click(within(screen.getByRole('banner')).getByRole('button', { name: 'Tài khoản' }));
    fireEvent.click(await screen.findByRole('button', { name: /Đăng nhập \/ Đăng ký/i }));
    expect(await screen.findByText(/Không gian cấu hình riêng\./i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Ghi nhớ đăng nhập/i)).toBeInTheDocument();

    const emailInput = screen.getByLabelText('Email') as HTMLInputElement;
    fireEvent.change(emailInput, { target: { value: 'user@smartpc.example' } });
    expect(emailInput.value).toBe('user@smartpc.example');

    fireEvent.click(screen.getByRole('tab', { name: 'Đăng ký' }));
    expect(screen.getByLabelText('Xác nhận mật khẩu')).toBeInTheDocument();
  });

  it('displays Case maxGpuLengthMm on Storefront and Tier 3 Monitor specs in detail dialog cleanly', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/api/catalog/components')) {
          return new Response(
            JSON.stringify({
              success: true,
              data: {
                total: 2,
                items: [
                  {
                    id: 'case-1',
                    externalSku: 'CASE-DC-CH370',
                    name: 'DeepCool CH370 Mesh mATX',
                    brand: 'DeepCool',
                    category: 'CASE',
                    slotGroup: 'CORE',
                    priceVnd: 1390000,
                    stockQuantity: 10,
                    imageUrl: '/assets/parts/case.svg',
                    colorTheme: 'BLACK',
                    isActive: true,
                    specVerified: true,
                    specSource: 'DeepCool Spec',
                    socket: null,
                    tdpWatts: null,
                    ramType: null,
                    ramCapacityGb: null,
                    formFactor: null,
                    psuWattage: null,
                    gpuLengthMm: null,
                    maxGpuLengthMm: 320,
                    vramGb: null,
                    coolerHeightMm: null,
                    ssdCapacityGb: null,
                    driveBays35: 2,
                    maxFans120mm: 6,
                    isEstimated: false,
                  },
                  {
                    id: 'mon-1',
                    externalSku: 'MON-ASUS-27QHD-180',
                    name: 'ASUS TUF VG27AQ3A 27" 2K Fast IPS 180Hz',
                    brand: 'ASUS',
                    category: 'MONITOR',
                    slotGroup: 'PERIPHERAL',
                    priceVnd: 5690000,
                    stockQuantity: 9,
                    imageUrl: '/assets/parts/case.svg',
                    colorTheme: 'BLACK',
                    isActive: true,
                    specVerified: true,
                    specSource: 'ASUS Spec',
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
                    screenSizeInch: 27,
                    resolution: '2K',
                    refreshRateHz: 180,
                    panelType: 'IPS',
                    srgbCoverage: 99,
                    isEstimated: false,
                  },
                ],
              },
            }),
            { status: 200 },
          );
        }
        return new Response(JSON.stringify({ success: true, data: { items: [] } }), { status: 200 });
      }),
    );

    const freshClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    render(
      <QueryClientProvider client={freshClient}>
        <StorefrontPage />
      </QueryClientProvider>,
    );

    expect(await screen.findByText('Card ≤ 320mm')).toBeInTheDocument();
    const monHeading = await screen.findByText('ASUS TUF VG27AQ3A 27" 2K Fast IPS 180Hz');
    fireEvent.click(monHeading);
    expect(await screen.findByText('27 inch')).toBeInTheDocument();
    expect(screen.getByText('180Hz')).toBeInTheDocument();
    expect(screen.getByText('99%')).toBeInTheDocument();
  });

  it('supports Admin Inventory soft-delete AlertDialog and JSON/CSV batch import response toast', async () => {
    let deleteCalled = false;
    useAppStore.setState({
      activePage: 'admin',
      adminSection: 'inventory',
      user: {
        id: 'admin-1',
        email: 'admin@smartpc.example',
        fullName: 'Admin',
        role: 'ADMIN',
      },
      token: 'fake-token',
    });

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? 'GET';
        if (url.includes('/api/catalog/import') && method === 'POST') {
          return new Response(
            JSON.stringify({
              success: true,
              data: { sourceName: 'Admin CSV', totalProcessed: 3, created: 2, updated: 1 },
            }),
            { status: 200 },
          );
        }
        if (url.includes('/api/catalog/components/hdd-1') && method === 'DELETE') {
          deleteCalled = true;
          return new Response(
            JSON.stringify({ success: true, data: { id: 'hdd-1', isActive: false } }),
            { status: 200 },
          );
        }
        if (url.includes('/api/catalog/components')) {
          return new Response(
            JSON.stringify({
              success: true,
              data: {
                total: 1,
                items: [
                  {
                    id: 'hdd-1',
                    externalSku: 'HDD-WD-BLUE-2TB',
                    name: 'WD Blue 2TB 3.5"',
                    brand: 'Western Digital',
                    category: 'HDD',
                    slotGroup: 'EXPANSION',
                    priceVnd: 1590000,
                    stockQuantity: 15,
                    imageUrl: '/assets/parts/ssd.svg',
                    colorTheme: 'BLACK',
                    isActive: true,
                    specVerified: true,
                    specSource: 'WD Spec',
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
                    hddCapacityGb: 2000,
                    isEstimated: false,
                  },
                ],
              },
            }),
            { status: 200 },
          );
        }
        return new Response(JSON.stringify({ success: true, data: { items: [] } }), { status: 200 });
      }),
    );

    render(<App />);
    expect(await screen.findByText('WD Blue 2TB 3.5"')).toBeInTheDocument();

    // Open Soft-Delete AlertDialog and confirm
    fireEvent.click(screen.getByRole('button', { name: 'Ẩn linh kiện WD Blue 2TB 3.5"' }));
    const alertDialog = await screen.findByRole('alertdialog');
    expect(within(alertDialog).getByText('Xác nhận ẩn linh kiện')).toBeInTheDocument();
    fireEvent.click(within(alertDialog).getByRole('button', { name: 'Xác nhận ẩn' }));
    await screen.findByText('Đã ẩn linh kiện khỏi gian hàng');
    expect(deleteCalled).toBe(true);

    // Open Batch Import Dialog, switch to CSV, submit & verify created/updated toast
    fireEvent.click(screen.getByRole('button', { name: 'Nhập hàng loạt (JSON / CSV)' }));
    fireEvent.click(await screen.findByRole('button', { name: 'CSV' }));
    const csvBox = await screen.findByLabelText(/Dữ liệu CSV/i);
    fireEvent.change(csvBox, {
      target: {
        value:
          'externalSku,name,brand,category,priceVnd,stockQuantity,imageUrl\nHDD-1,WD 1TB,WD,HDD,1000000,5,/assets/parts/ssd.svg',
      },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Nhập vào kho' }));
    expect(await screen.findByText('Đã nhập 2 mới, cập nhật 1 linh kiện')).toBeInTheDocument();
  });

  it.each([1, 2])('opens all details from the Workbench banner with %i conflicts', async (conflictCount) => {
    const cpuNoIgpu = {
      id: 'cpu-12400f',
      externalSku: 'CPU-INT-12400F',
      name: 'Intel Core i5-12400F',
      brand: 'Intel',
      category: 'CPU' as const,
      slotGroup: 'CORE' as const,
      priceVnd: 2990000,
      stockQuantity: 10,
      imageUrl: '/assets/parts/cpu.svg',
      colorTheme: 'BLACK',
      specVerified: true,
      specSource: 'Intel',
      socket: 'LGA1700',
      tdpWatts: 65,
      ramType: null,
      ramCapacityGb: null,
      formFactor: null,
      psuWattage: null,
      gpuLengthMm: null,
      vramGb: null,
      coolerHeightMm: null,
      ssdCapacityGb: null,
      hasIntegratedGpu: false,
      isEstimated: false,
    };
    const makeCore = (id: string, category: string, name: string) => ({
      ...cpuNoIgpu,
      id,
      externalSku: id,
      name,
      category: category as typeof cpuNoIgpu.category,
      socket: category === 'MAINBOARD' ? 'LGA1700' : null,
    });
    const hdd = {
      ...cpuNoIgpu,
      id: 'hdd',
      name: 'Ổ cứng HDD',
      category: 'HDD' as const,
      slotGroup: 'EXPANSION' as const,
    };

    useAppStore.setState({
      workbenchSlots: {
        CPU: cpuNoIgpu,
        MAINBOARD: makeCore('mb-1', 'MAINBOARD', 'MSI B760M'),
        RAM: makeCore('ram-1', 'RAM', 'Kingston 16GB'),
        PSU: makeCore('psu-1', 'PSU', 'CM 650W'),
        CASE: makeCore('case-1', 'CASE', 'Montech Air 100'),
        COOLER: makeCore('clr-1', 'COOLER', 'PA120 SE'),
        SSD: makeCore('ssd-1', 'SSD', 'WD SN770 1TB'),
      },
      workbenchUseIgpu: true,
      workbenchAddons: conflictCount > 1 ? [{ part: hdd, quantity: 3 }] : [],
      workbenchPeripherals: [],
      workbenchActiveTier: 'CORE',
    });

    const igpuIssue = 'CPU "Intel Core i5-12400F" không tích hợp đồ họa (iGPU), cần lắp card đồ họa rời hoặc đổi CPU có iGPU.';
    const expansionIssue = 'Vỏ máy không đủ khay để lắp số ổ cứng đã chọn.';
    const softWarning = 'Điểm hiệu năng đang dùng dữ liệu ước lượng.';
    let issues = [
      { ruleId: 'R7', message: igpuIssue },
      { ruleId: 'R8', message: expansionIssue },
    ].slice(0, conflictCount);

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/api/compatibility/check')) {
          return new Response(
            JSON.stringify({
              success: true,
              data: {
                isCompatible: issues.length === 0,
                verificationStatus: 'VERIFIED',
                checkedRules: ['R1', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7'],
                issues,
                warnings: [{ code: 'WARN_ESTIMATED_BENCHMARK', message: softWarning }],
                totalPriceVnd: 12000000,
                pcTotalPriceVnd: 12000000,
                peripheralsTotalPriceVnd: 0,
                filledSlotsCount: 8,
                scores: null,
              },
            }),
            { status: 200 },
          );
        }
        if (url.includes('/api/catalog/components')) {
          return new Response(JSON.stringify({ success: true, data: { items: [cpuNoIgpu] } }), {
            status: 200,
          });
        }
        return new Response(JSON.stringify({ success: true, data: { items: [] } }), { status: 200 });
      }),
    );

    const freshClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={freshClient}>
        <WorkbenchPage />
      </QueryClientProvider>,
    );

    const banner = await screen.findByRole('button', {
      name: new RegExp(`^${conflictCount} xung đột.*không tích hợp đồ họa`, 'i'),
    });
    expect(banner).toHaveAttribute('aria-haspopup', 'dialog');
    expect(within(banner).queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByText(/Xem chi tiết \(\d+\)/i)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Lưu cấu hình' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Thêm vào giỏ' })).toBeDisabled();
    expect(screen.getByText(softWarning)).toBeInTheDocument();

    // No internal enum / rule jargon leaked on buyer UI
    const uiText = document.body.textContent ?? '';
    expect(uiText).not.toMatch(/\b(VERIFIED|PARTIAL|WARN_[A-Z_]+|R[1-9]|R10)\b/);

    fireEvent.click(within(banner).getByText(igpuIssue));
    const dialog = await screen.findByRole('dialog', { name: 'Chi tiết cảnh báo tương thích' });
    expect(within(dialog).getAllByRole('listitem')).toHaveLength(conflictCount);
    expect(within(dialog).queryByText(softWarning)).not.toBeInTheDocument();
    for (const issue of issues) {
      expect(within(dialog).getByText(issue.message)).toBeInTheDocument();
    }
    fireEvent.click(within(dialog).getByRole('button', { name: 'Đã hiểu' }));
    expect(dialog).not.toBeInTheDocument();

    issues = [];
    act(() => {
      const { workbenchSlots } = useAppStore.getState();
      useAppStore.setState({
        workbenchSlots: {
          ...workbenchSlots,
          CPU: { ...cpuNoIgpu, id: 'cpu-12400', hasIntegratedGpu: true },
        },
        workbenchAddons: [],
      });
    });
    expect(await screen.findByText('Tương thích 100%')).toBeInTheDocument();
    expect(banner).not.toBeInTheDocument();
  });

  it.each([
    { verificationStatus: 'VERIFIED', useIgpu: false, label: 'Tương thích 100%' },
    { verificationStatus: 'PARTIAL', useIgpu: false, label: 'Chưa đủ thông số xác minh' },
    { verificationStatus: 'PARTIAL', useIgpu: true, label: 'Chưa đủ thông số xác minh' },
  ] as const)('shows $label with iGPU=$useIgpu and keeps Save/Cart enabled', async ({ verificationStatus, useIgpu, label }) => {
    const cpuIgpu = {
      id: 'cpu-12400',
      externalSku: 'CPU-INT-12400',
      name: 'Intel Core i5-12400',
      brand: 'Intel',
      category: 'CPU' as const,
      slotGroup: 'CORE' as const,
      priceVnd: 3490000,
      stockQuantity: 10,
      imageUrl: '/assets/parts/cpu.svg',
      colorTheme: 'BLACK',
      specVerified: true,
      specSource: 'Intel',
      socket: 'LGA1700',
      tdpWatts: 65,
      ramType: null,
      ramCapacityGb: null,
      formFactor: null,
      psuWattage: null,
      gpuLengthMm: null,
      vramGb: null,
      coolerHeightMm: null,
      ssdCapacityGb: null,
      hasIntegratedGpu: true,
      isEstimated: false,
    };
    const makeCore = (id: string, category: string, name: string) => ({
      ...cpuIgpu,
      id,
      externalSku: id,
      name,
      category: category as typeof cpuIgpu.category,
    });

    const gpuEstimated = {
      ...cpuIgpu,
      id: 'gpu-4060ti',
      externalSku: 'GPU-NV-4060TI-16G',
      name: 'Gigabyte GeForce RTX 4060 Ti AERO OC 16GB (Trắng)',
      category: 'GPU' as const,
      isEstimated: true,
    };

    useAppStore.setState({
      workbenchSlots: {
        CPU: cpuIgpu,
        MAINBOARD: makeCore('mb-1', 'MAINBOARD', 'MSI B760M WIFI'),
        RAM: makeCore('ram-1', 'RAM', 'Kingston 16GB'),
        ...(useIgpu ? {} : { GPU: gpuEstimated }),
        PSU: makeCore('psu-1', 'PSU', 'CM 650W'),
        CASE: makeCore('case-1', 'CASE', 'Montech Air 100'),
        COOLER: makeCore('clr-1', 'COOLER', 'PA120 SE'),
        SSD: makeCore('ssd-1', 'SSD', 'WD SN770 1TB'),
      },
      workbenchUseIgpu: useIgpu,
      workbenchAddons: [],
      workbenchPeripherals: [],
      workbenchActiveTier: 'CORE',
    });

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/api/compatibility/check')) {
          return new Response(
            JSON.stringify({
              success: true,
              data: {
                isCompatible: true,
                verificationStatus,
                checkedRules: ['R1', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7', 'R10'],
                issues: [],
                warnings: [
                  {
                    code: 'WARN_ESTIMATED_BENCHMARK',
                    message: 'GPU đang dùng điểm hiệu năng ước lượng.',
                  },
                  {
                    code: 'WARN_REDUNDANT_WIFI',
                    message: 'MAINBOARD đã tích hợp sẵn Wi-Fi, không cần thêm Card mở rộng Wi-Fi.',
                  },
                ],
                totalPriceVnd: 13000000,
                pcTotalPriceVnd: 13000000,
                peripheralsTotalPriceVnd: 0,
                filledSlotsCount: 8,
                scores: null,
              },
            }),
            { status: 200 },
          );
        }
        return new Response(JSON.stringify({ success: true, data: { items: [cpuIgpu] } }), {
          status: 200,
        });
      }),
    );

    const freshClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={freshClient}>
        <WorkbenchPage />
      </QueryClientProvider>,
    );

    expect(await screen.findByText(label)).toBeInTheDocument();
    if (verificationStatus === 'PARTIAL') {
      expect(screen.queryByText('Tương thích 100%')).not.toBeInTheDocument();
    }
    if (!useIgpu) expect(screen.getByText('Ước lượng')).toBeInTheDocument();
    expect(
      screen.getByText('GPU đang dùng điểm hiệu năng ước lượng.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Lưu cấu hình' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Thêm vào giỏ' })).toBeEnabled();

    fireEvent.click(screen.getByRole('button', { name: /Xem lưu ý \(2\)/i }));
    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByText('GPU đang dùng điểm hiệu năng ước lượng.'),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText(
        'MAINBOARD đã tích hợp sẵn Wi-Fi, không cần thêm Card mở rộng Wi-Fi.',
      ),
    ).toBeInTheDocument();
    expect(document.body.textContent ?? '').not.toMatch(
      /WARN_ESTIMATED_BENCHMARK|WARN_REDUNDANT_WIFI|VERIFIED/,
    );
  });

  it('locks Save/Cart and displays retry banner when /api/compatibility/check fails', async () => {
    const cpuIgpu = {
      id: 'cpu-12400',
      externalSku: 'CPU-INT-12400',
      name: 'Intel Core i5-12400',
      brand: 'Intel',
      category: 'CPU' as const,
      slotGroup: 'CORE' as const,
      priceVnd: 3490000,
      stockQuantity: 10,
      imageUrl: '/assets/parts/cpu.svg',
      colorTheme: 'BLACK',
      specVerified: true,
      specSource: 'Intel',
      socket: 'LGA1700',
      tdpWatts: 65,
      ramType: null,
      ramCapacityGb: null,
      formFactor: null,
      psuWattage: null,
      gpuLengthMm: null,
      vramGb: null,
      coolerHeightMm: null,
      ssdCapacityGb: null,
      hasIntegratedGpu: true,
      isEstimated: false,
    };
    const makeCore = (id: string, category: string, name: string) => ({
      ...cpuIgpu,
      id,
      externalSku: id,
      name,
      category: category as typeof cpuIgpu.category,
    });

    useAppStore.setState({
      workbenchSlots: {
        CPU: cpuIgpu,
        MAINBOARD: makeCore('mb-1', 'MAINBOARD', 'MSI B760M'),
        RAM: makeCore('ram-1', 'RAM', 'Kingston 16GB'),
        PSU: makeCore('psu-1', 'PSU', 'CM 650W'),
        CASE: makeCore('case-1', 'CASE', 'Montech Air 100'),
        COOLER: makeCore('clr-1', 'COOLER', 'PA120 SE'),
        SSD: makeCore('ssd-1', 'SSD', 'WD SN770 1TB'),
      },
      workbenchUseIgpu: true,
      workbenchAddons: [],
      workbenchPeripherals: [],
      workbenchActiveTier: 'CORE',
    });

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/api/compatibility/check')) {
          return new Response(
            JSON.stringify({
              success: false,
              error: { code: 'INTERNAL_ERROR', message: 'Server error' },
            }),
            { status: 500 },
          );
        }
        return new Response(JSON.stringify({ success: true, data: { items: [cpuIgpu] } }), {
          status: 200,
        });
      }),
    );

    const freshClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={freshClient}>
        <WorkbenchPage />
      </QueryClientProvider>,
    );

    expect(
      await screen.findByText(/Không thể kiểm tra tương thích lúc này/i),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Thử lại' })).toBeInTheDocument();
    expect(screen.queryByText('Tương thích 100%')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Lưu cấu hình' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Thêm vào giỏ' })).toBeDisabled();
  });

  it('caps Expansion quantity at Case/Mainboard limit and displays a gentle inline note', async () => {
    const basePart = {
      id: 'case-1',
      externalSku: 'CASE-MNT-AIR100',
      name: 'Montech Air 100 Lite mATX',
      brand: 'Montech',
      category: 'CASE' as const,
      slotGroup: 'CORE' as const,
      priceVnd: 1190000,
      stockQuantity: 10,
      imageUrl: '/assets/parts/case.svg',
      colorTheme: 'BLACK',
      specVerified: true,
      specSource: 'Montech',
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
      driveBays35: 2,
      maxFans120mm: 6,
      isEstimated: false,
    };
    const hddPart = {
      ...basePart,
      id: 'hdd-1',
      externalSku: 'HDD-WD-BLUE-2TB',
      name: 'WD Blue 2TB 3.5"',
      brand: 'WD',
      category: 'HDD' as const,
      slotGroup: 'EXPANSION' as const,
      priceVnd: 1590000,
      driveBays35: null,
      maxFans120mm: null,
    };

    useAppStore.setState({
      workbenchSlots: { CASE: basePart },
      workbenchAddons: [{ part: hddPart, quantity: 2 }],
      workbenchPeripherals: [],
      workbenchActiveTier: 'EXPANSION',
    });

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/api/compatibility/check')) {
          return new Response(
            JSON.stringify({
              success: true,
              data: {
                isCompatible: true,
                verificationStatus: 'PARTIAL',
                checkedRules: ['R8'],
                issues: [],
                warnings: [],
                totalPriceVnd: 4370000,
                pcTotalPriceVnd: 4370000,
                peripheralsTotalPriceVnd: 0,
                filledSlotsCount: 1,
                scores: null,
              },
            }),
            { status: 200 },
          );
        }
        return new Response(JSON.stringify({ success: true, data: { items: [basePart, hddPart] } }), {
          status: 200,
        });
      }),
    );

    const freshClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={freshClient}>
        <WorkbenchPage />
      </QueryClientProvider>,
    );

    expect(
      await screen.findByText('VỎ MÁY chỉ lắp tối đa 2 ổ cứng HDD.'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Tăng số lượng WD Blue 2TB 3.5"' }),
    ).toBeDisabled();
  });

  it('renders custom .webp product photo in ProductThumb and falls back to studio image on error', () => {
    const customUrl = '/assets/parts/products/cpu-int-12400f.webp';
    const { container } = render(
      <ProductThumb category="CPU" imageUrl={customUrl} alt="Intel Core i5-12400F" />,
    );

    const img = screen.getByRole('img', { name: 'Intel Core i5-12400F' });
    expect(img).toHaveAttribute('src', customUrl);

    fireEvent.error(img);

    const fallbackImg = container.querySelector(`img[src="${STUDIO_PART_IMAGES.CPU}"]`);
    expect(fallbackImg).not.toBeNull();
  });

  it('shows RAM speed/CL/ECC fields only when editing RAM in AdminPage and submits them in PATCH', async () => {
    if (typeof globalThis.ResizeObserver === 'undefined') {
      globalThis.ResizeObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
      } as unknown as typeof ResizeObserver;
    }
    let patchedBody: Record<string, unknown> | null = null;
    useAppStore.setState({
      activePage: 'admin',
      adminSection: 'inventory',
      user: {
        id: 'admin-1',
        email: 'admin@smartpc.example',
        fullName: 'Admin',
        role: 'ADMIN',
      },
      token: 'fake-token',
    });

    const ramItem = {
      id: 'ram-1',
      externalSku: 'RAM-GSK-32G-D5',
      name: 'G.Skill Trident Z5 32GB DDR5',
      brand: 'G.Skill',
      category: 'RAM' as const,
      slotGroup: 'CORE' as const,
      priceVnd: 3290000,
      stockQuantity: 12,
      imageUrl: '/assets/parts/ram.svg',
      colorTheme: 'BLACK',
      isActive: true,
      specVerified: true,
      specSource: 'G.Skill',
      socket: null,
      tdpWatts: null,
      ramType: 'DDR5',
      ramCapacityGb: 32,
      ramSpeedMhz: 6000,
      casLatency: 30,
      isEcc: false,
      formFactor: null,
      psuWattage: null,
      gpuLengthMm: null,
      vramGb: null,
      coolerHeightMm: null,
      ssdCapacityGb: null,
      isEstimated: false,
    };
    const ssdItem = {
      ...ramItem,
      id: 'ssd-1',
      externalSku: 'SSD-WD-1T',
      name: 'WD Black SN770 1TB',
      brand: 'WD',
      category: 'SSD' as const,
      ramType: null,
      ramCapacityGb: null,
      ramSpeedMhz: null,
      casLatency: null,
      isEcc: null,
      ssdCapacityGb: 1000,
      imageUrl: '/assets/parts/ssd.svg',
    };

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? 'GET';
        if (url.includes('/api/catalog/components/ram-1') && method === 'PATCH') {
          patchedBody = JSON.parse(String(init?.body ?? '{}'));
          return new Response(
            JSON.stringify({ success: true, data: { ...ramItem, ...patchedBody } }),
            { status: 200 },
          );
        }
        if (url.includes('/api/catalog/components')) {
          return new Response(
            JSON.stringify({ success: true, data: { total: 2, items: [ramItem, ssdItem] } }),
            { status: 200 },
          );
        }
        return new Response(JSON.stringify({ success: true, data: { items: [] } }), { status: 200 });
      }),
    );

    render(<App />);
    expect(await screen.findByText('G.Skill Trident Z5 32GB DDR5')).toBeInTheDocument();

    // Non-RAM item does not show RAM fields
    const editButtons = screen.getAllByRole('button', { name: 'Sửa' });
    fireEvent.click(editButtons[1]!);
    expect(await screen.findByText('Cập nhật thông tin linh kiện')).toBeInTheDocument();
    expect(screen.queryByLabelText('Bus RAM (MHz)')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Hủy' }));

    // RAM item shows fields and submits updated values
    fireEvent.click(screen.getAllByRole('button', { name: 'Sửa' })[0]!);
    const speedInput = await screen.findByLabelText('Bus RAM (MHz)');
    const clInput = screen.getByLabelText('Độ trễ (CL)');
    const eccSwitch = screen.getByRole('switch', { name: /Hỗ trợ ECC/i });

    expect(speedInput).toHaveValue(6000);
    expect(clInput).toHaveValue(30);

    fireEvent.change(speedInput, { target: { value: '6400' } });
    fireEvent.change(clInput, { target: { value: '32' } });
    fireEvent.click(eccSwitch);
    fireEvent.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));

    await waitFor(() => {
      expect(patchedBody).toMatchObject({
        ramSpeedMhz: 6400,
        casLatency: 32,
        isEcc: true,
      });
    });
  });
});
