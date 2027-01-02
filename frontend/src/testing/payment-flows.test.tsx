import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { CartCheckoutPage } from '../features/commerce/CartCheckoutPage';
import { useAppStore } from '../stores/app-store';

function renderWithQuery(ui: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

const SAMPLE_CART = {
  cartId: 'cart-pay-1',
  totalAmountVnd: 18_500_000,
  items: [
    {
      id: '11111111-1111-4111-8111-111111111111',
      componentId: 'cpu-1',
      quantity: 1,
      bundleBuildId: null,
      unitPriceSnapshotVnd: 18_500_000,
      currentPriceVnd: 18_500_000,
      lineTotalVnd: 18_500_000,
      component: {
        id: 'cpu-1',
        name: 'Intel Core i5-14600K',
        brand: 'Intel',
        category: 'CPU',
        slotGroup: 'CORE',
        imageUrl: '/assets/parts/cpu.svg',
        stockQuantity: 5,
      },
    },
  ],
};

describe('Payment Flows (VietQR Checkout, Reopen QR, Auto-Expiry, Polling, COD & Refund Notice)', () => {
  beforeEach(() => {
    useAppStore.setState({
      token: 'demo-jwt',
      user: {
        id: 'user-pay-1',
        email: 'buyer@smartpc.example',
        fullName: 'Trần Văn Mua',
        role: 'USER',
        phone: '0909123456',
        defaultAddress: '123 Nguyễn Huệ, Quận 1, TP.HCM',
      },
      cartTab: 'cart',
      toastMessage: null,
    });
  });

  it('validates phone & address client-side and opens VietQR payment screen with remaining countdown & manual check -> PAID', async () => {
    const createdAt = new Date(Date.now() - 4 * 60_000).toISOString(); // 4 mins ago -> ~06:00 left
    const qrOrder = {
      id: 'ord-qr-1',
      orderCode: 'SPCBQR00001',
      shippingAddress: '123 Nguyễn Huệ, Quận 1, TP.HCM',
      phone: '0909123456',
      paymentMethod: 'BANK_TRANSFER_SEPAY',
      paymentStatus: 'UNPAID',
      orderStatus: 'PENDING_CONFIRMATION',
      totalAmountVnd: 18_500_000,
      vietQrUrl: 'https://qr.sepay.vn/img?acc=0123456789&bank=MBBank&amount=18500000&des=SPCBQR00001',
      sepayBankInfo: {
        bankCode: 'MBBank',
        accountNumber: '0123456789',
        accountName: 'SPC HARDWARE STUDIO',
        configured: true,
      },
      createdAt,
      items: [],
      statusHistories: [],
    };

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/api/cart')) {
        return new Response(JSON.stringify({ success: true, data: SAMPLE_CART }), { status: 200 });
      }
      if (url.endsWith('/api/orders') && init?.method === 'POST') {
        return new Response(JSON.stringify({ success: true, data: qrOrder }), { status: 201 });
      }
      if (url.includes('/api/orders/ord-qr-1/payment-status')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: { ...qrOrder, paymentStatus: 'PAID', orderStatus: 'CONFIRMED' },
          }),
          { status: 200 },
        );
      }
      if (url.includes('/api/orders')) {
        return new Response(JSON.stringify({ success: true, data: { items: [qrOrder] } }), { status: 200 });
      }
      return new Response(JSON.stringify({ success: true, data: {} }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    renderWithQuery(<CartCheckoutPage />);

    // Invalid phone blocked before hitting POST /api/orders
    const phoneInput = await screen.findByLabelText(/Số điện thoại nhận hàng/i);
    fireEvent.change(phoneInput, { target: { value: 'abc-invalid' } });
    fireEvent.click(screen.getByRole('button', { name: /Tiếp tục thanh toán VietQR/i }));

    expect(useAppStore.getState().toastMessage).toMatch(/Số điện thoại nhận hàng chưa hợp lệ/i);
    expect(fetchMock).not.toHaveBeenCalledWith(
      '/api/orders',
      expect.objectContaining({ method: 'POST' }),
    );

    // Fix phone & submit -> opens VietQR payment screen with ~05:59 / 06:00 countdown (not reset to 10:00)
    fireEvent.change(phoneInput, { target: { value: '0909123456' } });
    fireEvent.click(screen.getByRole('button', { name: /Tiếp tục thanh toán VietQR/i }));

    expect(await screen.findByText(/Thanh toán chuyển khoản VietQR/i)).toBeInTheDocument();
    expect(screen.getByText('0123456789')).toBeInTheDocument();
    expect(screen.getByText('SPC HARDWARE STUDIO')).toBeInTheDocument();
    // Configured SePay hides Dev Simulate button
    expect(screen.queryByRole('button', { name: /Giả lập Dev/i })).not.toBeInTheDocument();
    expect(screen.getByText(/Giữ chỗ 0[56]:\d\d/)).toBeInTheDocument();

    // Click manual check -> PAID closes QR screen & switches to Orders tab
    fireEvent.click(screen.getByRole('button', { name: /Kiểm tra thanh toán ngay/i }));

    await waitFor(() => {
      expect(useAppStore.getState().cartTab).toBe('orders');
      expect(useAppStore.getState().toastMessage).toMatch(/Đã nhận thanh toán VietQR/i);
    });
  });

  it('reopens VietQR from My Orders for unpaid pending VietQR order and closes cleanly if auto-cancelled by expiry worker', async () => {
    useAppStore.setState({ cartTab: 'orders' });

    const unpaidQrOrder = {
      id: 'ord-resume-1',
      orderCode: 'SPCBRESUME1',
      shippingAddress: '123 Nguyễn Huệ, Quận 1, TP.HCM',
      phone: '0909123456',
      paymentMethod: 'BANK_TRANSFER_SEPAY',
      paymentStatus: 'UNPAID',
      orderStatus: 'PENDING_CONFIRMATION',
      totalAmountVnd: 15_000_000,
      vietQrUrl: null,
      sepayBankInfo: {
        bankCode: 'MBBank',
        accountNumber: null,
        accountName: null,
        configured: false,
      },
      createdAt: new Date(Date.now() - 2 * 60_000).toISOString(),
      items: [],
      statusHistories: [],
    };

    const paidConfirmedOrder = {
      id: 'ord-paid-1',
      orderCode: 'SPCBPAID002',
      shippingAddress: '123 Nguyễn Huệ, Quận 1, TP.HCM',
      phone: '0909123456',
      paymentMethod: 'BANK_TRANSFER_SEPAY',
      paymentStatus: 'PAID',
      orderStatus: 'CONFIRMED',
      totalAmountVnd: 20_000_000,
      vietQrUrl: null,
      createdAt: new Date().toISOString(),
      items: [],
      statusHistories: [],
    };

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/cart')) {
        return new Response(JSON.stringify({ success: true, data: { cartId: 'c1', items: [], totalAmountVnd: 0 } }), {
          status: 200,
        });
      }
      if (url.includes('/api/orders/ord-resume-1/payment-status')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: { ...unpaidQrOrder, orderStatus: 'CANCELLED' },
          }),
          { status: 200 },
        );
      }
      if (url.includes('/api/orders')) {
        return new Response(
          JSON.stringify({ success: true, data: { items: [unpaidQrOrder, paidConfirmedOrder] } }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ success: true, data: {} }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    renderWithQuery(<CartCheckoutPage />);

    // Only the UNPAID PENDING_CONFIRMATION VietQR order shows "Thanh toán VietQR" button
    const resumeButtons = await screen.findAllByRole('button', { name: /Thanh toán VietQR/i });
    expect(resumeButtons).toHaveLength(1);

    // Clicking cancel on the PAID order shows refund guidance in AlertDialog
    const cancelButtons = screen.getAllByRole('button', { name: /^Hủy đơn$/i });
    fireEvent.click(cancelButtons[1]!);
    expect(await screen.findByText(/bộ phận CSKH sẽ liên hệ hoàn tiền/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Quay lại/i }));

    // Reopen VietQR screen for unpaid order
    fireEvent.click(resumeButtons[0]!);
    expect(await screen.findByText(/Thanh toán chuyển khoản VietQR/i)).toBeInTheDocument();
    // Unconfigured SePay shows Dev Simulate button
    expect(screen.getByRole('button', { name: /Giả lập Dev/i })).toBeInTheDocument();

    // Check payment status returns CANCELLED (expired) -> closes QR screen & shows expiry toast
    fireEvent.click(screen.getByRole('button', { name: /Kiểm tra thanh toán ngay/i }));

    await waitFor(() => {
      expect(screen.queryByText(/Thanh toán chuyển khoản VietQR/i)).not.toBeInTheDocument();
      expect(useAppStore.getState().toastMessage).toMatch(/hết thời gian giữ chỗ/i);
    });
  });

  it('places COD order directly and navigates to My Orders without opening VietQR screen', async () => {
    const codOrder = {
      id: 'ord-cod-ui',
      orderCode: 'SPCBCODUI01',
      shippingAddress: '123 Nguyễn Huệ, Quận 1, TP.HCM',
      phone: '0909123456',
      paymentMethod: 'COD',
      paymentStatus: 'UNPAID',
      orderStatus: 'PENDING_CONFIRMATION',
      totalAmountVnd: 18_500_000,
      vietQrUrl: null,
      createdAt: new Date().toISOString(),
      items: [],
      statusHistories: [],
    };

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/api/cart')) {
        return new Response(JSON.stringify({ success: true, data: SAMPLE_CART }), { status: 200 });
      }
      if (url.endsWith('/api/orders') && init?.method === 'POST') {
        const body = JSON.parse(String(init.body));
        expect(body.paymentMethod).toBe('COD');
        return new Response(JSON.stringify({ success: true, data: codOrder }), { status: 201 });
      }
      if (url.includes('/api/orders')) {
        return new Response(JSON.stringify({ success: true, data: { items: [codOrder] } }), { status: 200 });
      }
      return new Response(JSON.stringify({ success: true, data: {} }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    renderWithQuery(<CartCheckoutPage />);

    const codBtn = await screen.findByRole('button', { name: /COD · Nhận hàng/i });
    fireEvent.click(codBtn);
    fireEvent.click(screen.getByRole('button', { name: /Xác nhận đặt đơn COD/i }));

    await waitFor(() => {
      expect(useAppStore.getState().cartTab).toBe('orders');
      expect(useAppStore.getState().toastMessage).toMatch(/SPCBCODUI01/);
    });
    expect(screen.queryByText(/Thanh toán chuyển khoản VietQR/i)).not.toBeInTheDocument();
  });
});
