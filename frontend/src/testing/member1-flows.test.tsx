// Implements: TC-003, TC-004, TC-005 (Member 1 Frontend UI Integration Tests)
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ProfileModal } from '../components/ProfileModal';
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
      if (url.endsWith('/api/orders/ord-adm-1')) {
        return new Response(JSON.stringify({ success: true, data: mockOrder }), { status: 200 });
      }
      if (url.includes('/api/orders')) {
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

    const trackingInput = await screen.findByLabelText('Mã vận đơn');
    fireEvent.change(trackingInput, { target: { value: 'GHTK778899' } });
    fireEvent.click(screen.getByRole('button', { name: /Bàn giao vận chuyển/i }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/admin/orders/ord-adm-1/status',
        expect.objectContaining({
          method: 'PATCH',
          body: expect.stringContaining('"trackingCode":"GHTK778899"'),
        }),
      );
    });
  });
});
