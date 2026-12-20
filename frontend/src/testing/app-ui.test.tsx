import { describe, expect, it, vi, beforeEach } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, fireEvent, within } from '@testing-library/react';
import { App } from '../app/App';
import { StorefrontPage } from '../features/storefront/StorefrontPage';
import { useAppStore } from '../stores/app-store';

describe('Frontend Storefront, Configurator, Workbench, Cart & Theme Compliance', () => {
  beforeEach(() => {
    useAppStore.setState({ activePage: 'home', user: null, token: null, authModalOpen: false });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/api/upgrades/search')) {
          return new Response(JSON.stringify({ success: true, data: {
            status: 'incomplete', baselineScore: null, plans: [], limited: false,
            reasons: ['Chưa chọn bộ nguồn đang dùng.'],
          } }));
        }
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

  it('clears companion consent when locked and discards the saved draft on logout', async () => {
    useAppStore.setState({ activePage: 'upgrade', user: {
      id: 'owner', email: 'owner@example.test', fullName: 'Owner', role: 'USER',
    } });
    const previous = fetch;
    vi.stubGlobal('fetch', vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      if (!String(url).includes('/builds/saved')) return previous(url, init);
      return new Response(JSON.stringify({ success: true, data: { items: [
        { id: 'draft', customName: 'Test PC', build: { slots: [
          { category: 'PSU', componentId: 'power', name: 'Test PSU' },
          { category: 'MAINBOARD', componentId: 'board', name: 'Test board' },
        ] } },
      ] } }));
    }));
    render(<App />);
    await screen.findByText('Test PC');
    fireEvent.change(screen.getByLabelText('Nạp cấu hình đã lưu'), { target: { value: 'draft' } });
    for (const name of ['bộ nguồn', 'bo mạch chủ']) {
      const allow = screen.getByLabelText('Cho phép thay kèm ' + name);
      const lock = screen.getByLabelText('Bắt buộc giữ ' + name);
      fireEvent.click(allow);
      expect(allow).toBeChecked();
      fireEvent.click(lock);
      expect(allow).toBeDisabled();
      expect(allow).not.toBeChecked();
      fireEvent.click(lock);
      expect(allow).not.toBeChecked();
    }
    act(() => useAppStore.getState().logout());
    await screen.findByText('Đăng nhập để nạp cấu hình đã lưu');
    expect(screen.getByLabelText('Bộ nguồn')).toHaveValue('');
    expect(screen.queryByText('Test board')).not.toBeInTheDocument();
  });

  it('finds a known component by name and resets consent after a motherboard change', async () => {
    useAppStore.setState({ activePage: 'upgrade' });
    render(<App />);
    await screen.findByRole('option', { name: 'Intel Core i5-12400F' });
    fireEvent.change(screen.getByLabelText('Tìm linh kiện theo tên'), { target: { value: '12400f' } });
    fireEvent.click(screen.getByRole('button', { name: 'Intel Core i5-12400F' }));
    expect(screen.getByLabelText('Bộ xử lý')).toHaveValue('cpu-1');
    expect(screen.getByLabelText(/Thêm SSD cùng mã/)).toBeDisabled();
    fireEvent.click(screen.getByLabelText('Máy dùng đồ họa tích hợp'));
    fireEvent.click(screen.getByLabelText(/Lắp card rời/));
    expect(screen.getByLabelText(/Lắp card rời/)).toBeChecked();
    fireEvent.change(screen.getByLabelText('Bo mạch chủ'), { target: { value: '' } });
    expect(screen.getByLabelText(/Lắp card rời/)).not.toBeChecked();
  });

  it('opens PC upgrade, reports an incomplete machine, and clears the previous result after edits', async () => {
    render(<App />);
    const nav = screen.getByRole('navigation', { name: 'Điều hướng cửa hàng' });
    fireEvent.click(within(nav).getByText('Nâng cấp PC'));
    await screen.findByRole('option', { name: 'Intel Core i5-12400F' });
    fireEvent.change(screen.getByLabelText('Bộ xử lý'), { target: { value: 'cpu-1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Tìm phương án nâng cấp' }));
    expect(await screen.findByText('Chưa đủ dữ liệu kiểm tra')).toBeInTheDocument();
    expect(screen.getByText('So sánh trước và sau')).toHaveFocus();
    expect(screen.getByText('Chưa chọn bộ nguồn đang dùng.')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Ngân sách (đồng)'), { target: { value: '6000000' } });
    expect(screen.queryByText('Chưa đủ dữ liệu kiểm tra')).not.toBeInTheDocument();
  });

  it('renders Editorial Home first, switches to 3-tier Storefront, and opens centered product detail dialog', async () => {
    render(<App />);
    expect(screen.getByText(/Nói nhu cầu\./i)).toBeInTheDocument();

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
    expect(await screen.findByText(/Bàn Tự lắp PC Thủ công/i)).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Lõi PC/i })).toBeInTheDocument();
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
    const themeBtn = screen.getByRole('button', { name: /Chuyển sang giao diện/i });
    fireEvent.click(themeBtn);
    expect(document.documentElement.classList.contains('light')).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: /Chuyển sang giao diện tối/i }));
    expect(document.documentElement.classList.contains('dark')).toBe(true);

    fireEvent.click(within(screen.getByRole('banner')).getByRole('button', { name: 'Tài khoản' }));
    fireEvent.click(await screen.findByRole('button', { name: /Đăng nhập \/ Đăng ký/i }));
    expect(await screen.findByText(/Dùng thử nhanh/i)).toBeInTheDocument();

    fireEvent.click(screen.getByText('Khách hàng mẫu'));
    const emailInput = screen.getByLabelText('Email') as HTMLInputElement;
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
});
