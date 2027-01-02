// Implements: TC-003, TC-004, TC-005 (Member 1 Frontend UI Integration Tests)
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ProfileModal } from '../components/ProfileModal';
import { App } from '../app/App';
import { CartCheckoutPage } from '../features/commerce/CartCheckoutPage';
import { ConfiguratorPage } from '../features/configurator/ConfiguratorPage';
import { AdminPage } from '../features/admin/AdminPage';
import { useAppStore } from '../stores/app-store';

function renderWithQuery(ui: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

describe('Member 1 Frontend Flows (Profile API, Hybrid AI Chat & 6-Status Order Tracking)', () => {
  beforeEach(() => {
    useAppStore.setState({
      token: 'demo-jwt',
      user: {
        id: 'user-1',
        email: 'member1@smartpc.example',
        fullName: 'Nguyễn Bùi',
        role: 'USER',
        phone: '0909000111',
        defaultAddress: 'Quận 1, TP.HCM',
      },
      profileModalOpen: false,
      cartTab: 'orders',
      recentBuilds: [],
      activeBuildId: null,
      configuratorPreset: null,
      toastMessage: null,
    });
  });

  it('ProfileModal syncs with GET /api/auth/me and persists changes via PATCH /api/auth/me', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/api/auth/me') && (!init?.method || init.method === 'GET')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              user: {
                id: 'user-1',
                email: 'member1@smartpc.example',
                fullName: 'Nguyễn Bùi',
                role: 'USER',
                phone: '0909000111',
                defaultAddress: 'Quận 1, TP.HCM',
              },
            },
          }),
          { status: 200 },
        );
      }
      if (url.endsWith('/api/auth/me') && init?.method === 'PATCH') {
        const body = JSON.parse(String(init.body));
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              accessToken: 'refreshed-jwt',
              user: {
                id: 'user-1',
                email: 'member1@smartpc.example',
                fullName: body.fullName,
                role: 'USER',
                phone: body.phone,
                defaultAddress: body.defaultAddress,
              },
            },
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ success: true, data: {} }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);
    useAppStore.setState({ profileModalOpen: true });

    renderWithQuery(<ProfileModal />);

    const phoneInput = await screen.findByLabelText(/Số điện thoại nhận hàng/i);
    fireEvent.change(phoneInput, { target: { value: '0988777666' } });
    fireEvent.click(screen.getByRole('button', { name: /Lưu thay đổi/i }));

    await waitFor(() => {
      expect(useAppStore.getState().user?.phone).toBe('0988777666');
    });
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/auth/me',
      expect.objectContaining({ method: 'PATCH' }),
    );
  });

  it('CartCheckoutPage renders 6-status tracking, shipping info, confirm-delivery & cancel before SHIPPING', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/api/cart')) {
        return new Response(
          JSON.stringify({ success: true, data: { cartId: 'c1', items: [], totalAmountVnd: 0 } }),
          { status: 200 },
        );
      }
      if (url.includes('/confirm-delivery') && init?.method === 'POST') {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              id: 'ord-ship',
              orderCode: 'SPCBSHIP01',
              shippingAddress: 'Q10, TP.HCM',
              phone: '0909123456',
              carrier: 'GHTK',
              trackingCode: 'GHTK999',
              eta: '2026-12-22',
              paymentMethod: 'COD',
              paymentStatus: 'UNPAID',
              orderStatus: 'DELIVERED',
              totalAmountVnd: 20_000_000,
              vietQrUrl: null,
              createdAt: new Date().toISOString(),
              items: [],
              statusHistories: [
                {
                  id: 'h1',
                  orderId: 'ord-ship',
                  fromStatus: 'SHIPPING',
                  toStatus: 'DELIVERED',
                  note: 'Khách hàng xác nhận đã nhận đủ hàng',
                  createdAt: new Date().toISOString(),
                },
              ],
            },
          }),
          { status: 200 },
        );
      }
      if (url.includes('/api/orders')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              items: [
                {
                  id: 'ord-ship',
                  orderCode: 'SPCBSHIP01',
                  shippingAddress: 'Q10, TP.HCM',
                  phone: '0909123456',
                  carrier: 'GHTK',
                  trackingCode: 'GHTK999',
                  eta: '2026-12-22',
                  paymentMethod: 'COD',
                  paymentStatus: 'UNPAID',
                  orderStatus: 'SHIPPING',
                  totalAmountVnd: 20_000_000,
                  vietQrUrl: null,
                  createdAt: new Date().toISOString(),
                  items: [],
                  statusHistories: [
                    {
                      id: 'h0',
                      orderId: 'ord-ship',
                      fromStatus: 'ASSEMBLING',
                      toStatus: 'SHIPPING',
                      note: 'Đã bàn giao GHTK',
                      createdAt: new Date().toISOString(),
                    },
                  ],
                },
                {
                  id: 'ord-asm',
                  orderCode: 'SPCBASM002',
                  shippingAddress: 'Q1, TP.HCM',
                  phone: '0909123456',
                  paymentMethod: 'COD',
                  paymentStatus: 'UNPAID',
                  orderStatus: 'ASSEMBLING',
                  totalAmountVnd: 15_000_000,
                  vietQrUrl: null,
                  createdAt: new Date().toISOString(),
                  items: [],
                  statusHistories: [],
                },
              ],
            },
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ success: true, data: {} }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    renderWithQuery(<CartCheckoutPage />);

    // Shipping order shows tracking code & Confirm Delivery button, NOT Cancel button
    expect(await screen.findByText('GHTK999')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Đã nhận được hàng/i })).toBeInTheDocument();
    // Assembling order still allows Cancel before SHIPPING
    expect(screen.getByRole('button', { name: /^Hủy đơn$/i })).toBeInTheDocument();

    // Open confirm-delivery AlertDialog & confirm
    fireEvent.click(screen.getByRole('button', { name: /Đã nhận được hàng/i }));
    const confirmButtons = await screen.findAllByRole('button', { name: /Đã nhận được hàng/i });
    fireEvent.click(confirmButtons[confirmButtons.length - 1]!);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/orders/ord-ship/confirm-delivery',
        expect.objectContaining({ method: 'POST' }),
      );
    });
  });

  it('ConfiguratorPage sends natural language chat to /api/assistant/chat and renders server interview response', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/api/assistant/chat') && init?.method === 'POST') {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              conversationId: '11111111-1111-4111-8111-111111111111',
              routeUsed: 'HYBRID_INTERVIEW',
              llmCallsCount: 0,
              stepsExecuted: 1,
              loopAborted: false,
              replyText: 'Mình đã ghi nhận nhu cầu lập trình. Ngân sách dự kiến của bạn là bao nhiêu?',
              proposals: [],
              warnings: [],
              requirementState: {
                workloadId: 'web_dev_docker',
                objectivePolicy: 'BEST_BALANCED',
                includePeripherals: [],
                askedQuestions: ['workload'],
                interviewSkipped: false,
                interviewCompleted: false,
              },
              interviewQuestion: {
                id: 'budget',
                stepNumber: 2,
                maxSteps: 3,
                prompt: 'Mức ngân sách dự kiến của bạn là bao nhiêu?',
                options: [],
              },
            },
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ success: true, data: { items: [] } }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    renderWithQuery(<ConfiguratorPage />);

    const input = screen.getByLabelText('Nhập yêu cầu tư vấn cấu hình');
    fireEvent.change(input, { target: { value: 'Mình cần máy học lập trình Docker' } });
    fireEvent.click(screen.getByRole('button', { name: 'Gửi yêu cầu' }));

    expect(
      await screen.findByText(/Mình đã ghi nhận nhu cầu lập trình/i),
    ).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/assistant/chat',
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('AdminPage Orders tab displays real tracking info and transitions ASSEMBLING -> SHIPPING via PATCH /api/admin/orders/:id/status', async () => {
    useAppStore.setState({
      token: 'admin-jwt',
      user: {
        id: 'admin-1',
        email: 'admin@smartpc.example',
        fullName: 'Quản trị viên',
        role: 'ADMIN',
      },
      adminSection: 'orders',
    });

    const mockOrder = {
      id: 'ord-adm-1',
      orderCode: 'SPCBADM01',
      shippingAddress: '268 Lý Thường Kiệt, Q10',
      phone: '0909123456',
      carrier: null,
      trackingCode: null,
      eta: null,
      paymentMethod: 'COD',
      paymentStatus: 'UNPAID',
      orderStatus: 'ASSEMBLING',
      totalAmountVnd: 24_500_000,
      vietQrUrl: null,
      createdAt: new Date().toISOString(),
      items: [
        {
          id: 'oi-1',
          componentId: 'cpu-1',
          componentNameSnapshot: 'Ryzen 5 7500F',
          categorySnapshot: 'CPU',
          quantity: 1,
          unitPriceVnd: 24_500_000,
        },
      ],
      statusHistories: [
        {
          id: 'h-1',
          orderId: 'ord-adm-1',
          fromStatus: 'CONFIRMED',
          toStatus: 'ASSEMBLING',
          note: 'Bắt đầu lắp ráp',
          createdAt: new Date().toISOString(),
        },
      ],
    };

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/api/admin/orders/ord-adm-1/status') && init?.method === 'PATCH') {
        const body = JSON.parse(String(init.body)) as {
          status: string;
          carrier?: string;
          trackingCode?: string;
          eta?: string;
        };
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              ...mockOrder,
              orderStatus: body.status,
              carrier: body.carrier ?? null,
              trackingCode: body.trackingCode ?? null,
              eta: body.eta ?? null,
            },
          }),
          { status: 200 },
        );
      }
      if (url.endsWith('/api/admin/orders/ord-adm-1')) {
        return new Response(JSON.stringify({ success: true, data: mockOrder }), { status: 200 });
      }
      if (url.endsWith('/api/admin/orders')) {
        return new Response(JSON.stringify({ success: true, data: { items: [mockOrder] } }), {
          status: 200,
        });
      }
      return new Response(JSON.stringify({ success: true, data: { items: [] } }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    renderWithQuery(<AdminPage />);

    expect(await screen.findByText('SPCBADM01')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Giao hàng/i }));

    // Carrier is a combobox with 4 carriers and detail dialog has NO cancel reason input
    const carrierSelect = (await screen.findByLabelText('Đơn vị vận chuyển')) as HTMLSelectElement;
    expect(carrierSelect.tagName).toBe('SELECT');
    expect(carrierSelect.options.length).toBe(4);
    fireEvent.change(carrierSelect, { target: { value: 'Viettel Post' } });

    const submitShipBtn = screen.getByRole('button', { name: /Bàn giao vận chuyển/i });
    expect(submitShipBtn).toBeDisabled();

    const trackingInput = screen.getByLabelText('Mã vận đơn');
    fireEvent.change(trackingInput, { target: { value: 'GHTK778899' } });
    expect(submitShipBtn).not.toBeDisabled();
    fireEvent.click(submitShipBtn);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/admin/orders/ord-adm-1/status',
        expect.objectContaining({
          method: 'PATCH',
          body: expect.stringContaining('"carrier":"Viettel Post"'),
        }),
      );
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/admin/orders/ord-adm-1/status',
        expect.objectContaining({
          method: 'PATCH',
          body: expect.stringContaining('"trackingCode":"GHTK778899"'),
        }),
      );
    });
  });

  it('AdminPage shows external "Hủy & Hoàn kho" left of "Chi tiết" only for pre-shipping orders, requires reason, hides it on DELIVERED, and handles backend error', async () => {
    useAppStore.setState({
      token: 'admin-jwt',
      user: {
        id: 'admin-1',
        email: 'admin@smartpc.example',
        fullName: 'Quản trị viên',
        role: 'ADMIN',
      },
      adminSection: 'orders',
    });

    const pendingOrder = {
      id: 'ord-pend-1',
      orderCode: 'SPCBPEND01',
      shippingAddress: 'Q1, TP.HCM',
      phone: '0909000111',
      carrier: null,
      trackingCode: null,
      eta: null,
      paymentMethod: 'COD',
      paymentStatus: 'UNPAID',
      orderStatus: 'PENDING_CONFIRMATION',
      totalAmountVnd: 15_000_000,
      vietQrUrl: null,
      createdAt: new Date().toISOString(),
      items: [],
      statusHistories: [],
    };
    const deliveredOrder = {
      ...pendingOrder,
      id: 'ord-deliv-1',
      orderCode: 'SPCBDELIV1',
      orderStatus: 'DELIVERED',
      carrier: 'Viettel Post',
      trackingCode: 'VTP001',
    };

    let patchAttempt = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/api/admin/orders/ord-pend-1/status') && init?.method === 'PATCH') {
        patchAttempt++;
        if (patchAttempt === 1) {
          return new Response(
            JSON.stringify({
              success: false,
              error: { code: 'CONFLICT', message: 'Lỗi tạm thời khi hoàn kho' },
            }),
            { status: 500 },
          );
        }
        return new Response(
          JSON.stringify({
            success: true,
            data: { ...pendingOrder, orderStatus: 'CANCELLED' },
          }),
          { status: 200 },
        );
      }
      if (url.endsWith('/api/admin/orders')) {
        return new Response(
          JSON.stringify({ success: true, data: { items: [pendingOrder, deliveredOrder] } }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ success: true, data: { items: [] } }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    renderWithQuery(<AdminPage />);

    expect(await screen.findByText('SPCBPEND01')).toBeInTheDocument();
    expect(screen.getByText('SPCBDELIV1')).toBeInTheDocument();

    // Only 1 "Hủy & Hoàn kho" button exists (for PENDING_CONFIRMATION, NOT for DELIVERED)
    const cancelBtns = screen.getAllByRole('button', { name: /Hủy & Hoàn kho/i });
    expect(cancelBtns).toHaveLength(1);

    // Positioned to the LEFT of "Chi tiết" in the same row
    const pendingRow = screen.getByText('SPCBPEND01').closest('tr')!;
    const rowButtons = Array.from(pendingRow.querySelectorAll('button')).map((b) =>
      b.textContent?.trim(),
    );
    expect(rowButtons.indexOf('Hủy & Hoàn kho')).toBeLessThan(rowButtons.indexOf('Chi tiết'));

    // Open cancel modal
    fireEvent.click(cancelBtns[0]!);
    const reasonInput = await screen.findByLabelText(/Lý do hủy đơn/i);
    const dialogSubmitBtn = screen
      .getAllByRole('button', { name: /Hủy & Hoàn kho/i })
      .find((b) => b.getAttribute('type') === 'submit')!;

    // Whitespace-only keeps submit disabled
    fireEvent.change(reasonInput, { target: { value: '   ' } });
    expect(dialogSubmitBtn).toBeDisabled();

    // Too short (< 3 chars) shows inline validation error & 0 PATCH calls
    fireEvent.change(reasonInput, { target: { value: 'ab' } });
    fireEvent.click(dialogSubmitBtn);
    expect(await screen.findByText(/tối thiểu 3 ký tự/i)).toBeInTheDocument();
    expect(patchAttempt).toBe(0);

    // Valid reason -> 1st attempt fails 500 -> keeps dialog open & preserves typed reason
    fireEvent.change(reasonInput, { target: { value: 'Khách yêu cầu đổi cấu hình' } });
    fireEvent.click(dialogSubmitBtn);
    await waitFor(() => expect(patchAttempt).toBe(1));
    expect((reasonInput as HTMLInputElement).value).toBe('Khách yêu cầu đổi cấu hình');

    // 2nd attempt succeeds -> sends note & closes dialog
    fireEvent.click(dialogSubmitBtn);
    await waitFor(() => expect(patchAttempt).toBe(2));
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/admin/orders/ord-pend-1/status',
      expect.objectContaining({
        method: 'PATCH',
        body: JSON.stringify({
          status: 'CANCELLED',
          note: 'Khách yêu cầu đổi cấu hình',
        }),
      }),
    );
  });

  it('AdminPage Overview: "Xem chi tiết →" jumps to Inventory with low-stock filter ON, and Revenue chart validates date ranges & renders real order totals', async () => {
    useAppStore.setState({
      token: 'admin-jwt',
      user: {
        id: 'admin-1',
        email: 'admin@smartpc.example',
        fullName: 'Quản trị viên',
        role: 'ADMIN',
      },
      adminSection: 'overview',
    });

    const todayIso = new Date().toISOString();
    const parts = [
      {
        id: 'p-low',
        externalSku: 'GPU-LOW-01',
        name: 'RTX 4070 Sắp Hết',
        brand: 'ASUS',
        category: 'GPU',
        slotGroup: 'CORE',
        priceVnd: 16_000_000,
        stockQuantity: 2,
        imageUrl: '/assets/parts/gpu.svg',
        colorTheme: 'BLACK',
        specVerified: true,
        isEstimated: false,
      },
      {
        id: 'p-ok',
        externalSku: 'CPU-OK-01',
        name: 'Intel i5 Còn Nhiều',
        brand: 'Intel',
        category: 'CPU',
        slotGroup: 'CORE',
        priceVnd: 3_000_000,
        stockQuantity: 20,
        imageUrl: '/assets/parts/cpu.svg',
        colorTheme: 'BLACK',
        specVerified: true,
        isEstimated: false,
      },
    ];
    const orders = [
      {
        id: 'ord-rev-1',
        orderCode: 'SPCBREV001',
        shippingAddress: 'Q1',
        phone: '0909111222',
        paymentMethod: 'COD',
        paymentStatus: 'UNPAID',
        orderStatus: 'CONFIRMED',
        totalAmountVnd: 20_000_000,
        vietQrUrl: null,
        createdAt: todayIso,
        items: [{ id: 'i1', componentId: 'p-low', componentNameSnapshot: 'RTX 4070', categorySnapshot: 'GPU', quantity: 1, unitPriceVnd: 20_000_000 }],
        statusHistories: [],
      },
      {
        id: 'ord-rev-cancel',
        orderCode: 'SPCBCANC99',
        shippingAddress: 'Q1',
        phone: '0909111222',
        paymentMethod: 'COD',
        paymentStatus: 'UNPAID',
        orderStatus: 'CANCELLED',
        totalAmountVnd: 50_000_000,
        vietQrUrl: null,
        createdAt: todayIso,
        items: [],
        statusHistories: [],
      },
    ];

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/catalog/components')) {
        return new Response(JSON.stringify({ success: true, data: { items: parts } }), { status: 200 });
      }
      if (url.endsWith('/api/admin/orders')) {
        return new Response(JSON.stringify({ success: true, data: { items: orders } }), { status: 200 });
      }
      return new Response(JSON.stringify({ success: true, data: { items: [] } }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    renderWithQuery(<AdminPage />);

    // Wait for real revenue summary (excludes CANCELLED 50M, shows 20.000.000 ₫ & 1 đơn hiệu lực)
    expect(await screen.findByText(/20\.000\.000 ₫ · 1 đơn hiệu lực/i)).toBeInTheDocument();

    const fromInput = screen.getByLabelText('Từ ngày') as HTMLInputElement;
    const toInput = screen.getByLabelText('Đến ngày') as HTMLInputElement;

    // Edge case 1: from > to -> warning alert shown
    fireEvent.change(fromInput, { target: { value: '2026-12-25' } });
    fireEvent.change(toInput, { target: { value: '2026-12-20' } });
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /Ngày bắt đầu không được lớn hơn ngày kết thúc/i,
    );

    // Edge case 2: range > 90 days -> warning alert shown
    fireEvent.change(fromInput, { target: { value: '2026-01-01' } });
    fireEvent.change(toInput, { target: { value: '2026-12-20' } });
    expect(await screen.findByRole('alert')).toHaveTextContent(/tối đa là 90 ngày/i);

    // Edge case 3: empty date -> warning alert shown
    fireEvent.change(fromInput, { target: { value: '' } });
    expect(await screen.findByRole('alert')).toHaveTextContent(/đầy đủ Từ ngày và Đến ngày/i);

    // Edge case 4: single-day range (from === to) -> renders chart cleanly without NaN
    fireEvent.change(fromInput, { target: { value: '2026-12-20' } });
    fireEvent.change(toInput, { target: { value: '2026-12-20' } });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    const chartSvg = screen.getByRole('img', { name: 'Biểu đồ dòng doanh thu' });
    expect(chartSvg.innerHTML).not.toContain('NaN');

    // Preset "30 ngày" restores valid 30-day range
    fireEvent.click(screen.getByRole('button', { name: '30 ngày' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    // Clicking "Xem chi tiết →" on Sắp/hết hàng card navigates to inventory with onlyLowStock=true
    fireEvent.click(screen.getByRole('button', { name: /Xem chi tiết/i }));
    expect(useAppStore.getState().adminSection).toBe('inventory');
    expect(await screen.findByText('RTX 4070 Sắp Hết')).toBeInTheDocument();
    expect(screen.queryByText('Intel i5 Còn Nhiều')).not.toBeInTheDocument();
  });

  it('blocks non-admin access to admin page and exits admin view on logout or USER login', () => {
    // 1) Normal USER cannot navigate to admin
    useAppStore.setState({
      activePage: 'home',
      token: 'user-jwt',
      user: {
        id: 'user-1',
        email: 'user@smartpc.example',
        fullName: 'User',
        role: 'USER',
      },
    });
    useAppStore.getState().setActivePage('admin');
    expect(useAppStore.getState().activePage).toBe('home');
    expect(useAppStore.getState().toastMessage).toMatch(/Chỉ Quản trị viên/i);

    // 2) ADMIN enters admin, then logs out -> redirected to home
    useAppStore.setState({
      activePage: 'admin',
      token: 'admin-jwt',
      user: {
        id: 'admin-1',
        email: 'admin@smartpc.example',
        fullName: 'Admin',
        role: 'ADMIN',
      },
    });
    useAppStore.getState().logout();
    expect(useAppStore.getState().activePage).toBe('home');

    // 3) If somehow on admin and a USER logs in via setAuth -> redirected to home
    useAppStore.setState({ activePage: 'admin' });
    useAppStore.getState().setAuth('user-jwt', {
      id: 'user-2',
      email: 'user2@smartpc.example',
      fullName: 'User 2',
      role: 'USER',
    });
    expect(useAppStore.getState().activePage).toBe('home');
  });

  it('redirects direct /admin URL to / for guest, USER, forged localStorage ADMIN, and expired JWT; allows verified ADMIN', async () => {
    // 1) Guest types /admin directly -> URL rewritten to / and stays on home
    window.history.replaceState(null, '', '/admin');
    useAppStore.setState({ activePage: 'home', token: null, user: null, toastMessage: null });

    const guestFetch = vi.fn(async () =>
      new Response(JSON.stringify({ success: true, data: { items: [] } }), { status: 200 }),
    );
    vi.stubGlobal('fetch', guestFetch);

    const { unmount: unmountGuest } = render(<App />);
    await waitFor(() => {
      expect(window.location.pathname).toBe('/');
      expect(useAppStore.getState().activePage).toBe('home');
      expect(useAppStore.getState().toastMessage).toMatch(/Chỉ Quản trị viên/i);
    });
    unmountGuest();

    // 2) Logged-in USER types /admin/orders directly -> URL rewritten to / and stays on home
    window.history.replaceState(null, '', '/admin/orders');
    useAppStore.setState({
      activePage: 'home',
      token: 'jwt-normal-user',
      user: { id: 'u-normal', email: 'u@smartpc.example', fullName: 'Normal', role: 'USER' },
      toastMessage: null,
    });
    const userFetch = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).includes('/api/auth/me')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: { user: { id: 'u-normal', email: 'u@smartpc.example', fullName: 'Normal', role: 'USER' } },
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ success: true, data: { items: [] } }), { status: 200 });
    });
    vi.stubGlobal('fetch', userFetch);

    const { unmount: unmountUser } = render(<App />);
    await waitFor(() => {
      expect(window.location.pathname).toBe('/');
      expect(useAppStore.getState().activePage).toBe('home');
    });
    unmountUser();

    // 3) USER tampers localStorage role='ADMIN' and visits /admin -> /api/auth/me returns role='USER' -> demoted & kicked to /
    window.history.replaceState(null, '', '/admin');
    const forgedUser = { id: 'u-forged', email: 'forged@smartpc.example', fullName: 'Forged', role: 'ADMIN' as const };
    window.localStorage.setItem('spcb_auth', JSON.stringify({ token: 'jwt-forged-role', user: forgedUser }));
    useAppStore.setState({
      activePage: 'admin',
      token: 'jwt-forged-role',
      user: forgedUser,
      toastMessage: null,
    });
    const forgedFetch = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).includes('/api/auth/me')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              user: { id: 'u-forged', email: 'forged@smartpc.example', fullName: 'Forged', role: 'USER' },
            },
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ success: true, data: { items: [] } }), { status: 200 });
    });
    vi.stubGlobal('fetch', forgedFetch);

    const { unmount: unmountForged } = render(<App />);
    await waitFor(() => {
      expect(useAppStore.getState().user?.role).toBe('USER');
      expect(useAppStore.getState().activePage).toBe('home');
      expect(window.location.pathname).toBe('/');
    });
    expect(JSON.parse(window.localStorage.getItem('spcb_auth') ?? '{}').user?.role).toBe('USER');
    unmountForged();

    // 4) Expired/invalid token on /admin -> /api/auth/me returns 401 -> auto logout & kicked to /
    window.history.replaceState(null, '', '/admin');
    useAppStore.setState({
      activePage: 'admin',
      token: 'jwt-expired-admin',
      user: { id: 'a-exp', email: 'a@smartpc.example', fullName: 'Exp Admin', role: 'ADMIN' },
      toastMessage: null,
    });
    const expiredFetch = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).includes('/api/auth/me')) {
        return new Response(
          JSON.stringify({ success: false, error: { code: 'UNAUTHORIZED', message: 'Token hết hạn' } }),
          { status: 401 },
        );
      }
      return new Response(JSON.stringify({ success: true, data: { items: [] } }), { status: 200 });
    });
    vi.stubGlobal('fetch', expiredFetch);

    const { unmount: unmountExpired } = render(<App />);
    await waitFor(() => {
      expect(useAppStore.getState().token).toBeNull();
      expect(useAppStore.getState().activePage).toBe('home');
      expect(window.location.pathname).toBe('/');
    });
    unmountExpired();

    // 5) Genuine verified ADMIN visiting /admin -> stays on admin and renders AdminPage
    window.history.replaceState(null, '', '/admin');
    useAppStore.setState({
      activePage: 'home',
      token: 'jwt-real-admin',
      user: { id: 'a-real', email: 'admin@smartpc.example', fullName: 'Real Admin', role: 'ADMIN' },
      adminSection: 'overview',
      toastMessage: null,
    });
    const adminFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/auth/me')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              user: { id: 'a-real', email: 'admin@smartpc.example', fullName: 'Real Admin', role: 'ADMIN' },
            },
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ success: true, data: { items: [] } }), { status: 200 });
    });
    vi.stubGlobal('fetch', adminFetch);

    const { unmount: unmountAdmin } = render(<App />);
    await waitFor(() => {
      expect(useAppStore.getState().activePage).toBe('admin');
      expect(screen.getByText(/Doanh thu hiệu lực/i)).toBeInTheDocument();
    });
    unmountAdmin();
    window.history.replaceState(null, '', '/');
  });
});
