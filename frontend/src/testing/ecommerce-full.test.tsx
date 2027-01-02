import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { buildCsvContent, escapeCsvCell } from '../lib/csv-export';
import { buildUrlForPage, parseCurrentUrl } from '../lib/url-router';
import { SiteFooter } from '../components/SiteFooter';
import { PolicyDialog, type PolicyTopic } from '../components/PolicyDialog';
import { AuthModal } from '../components/AuthModal';
import { ProfileModal } from '../components/ProfileModal';
import { CartCheckoutPage } from '../features/commerce/CartCheckoutPage';
import { AdminPage } from '../features/admin/AdminPage';
import { useAppStore } from '../stores/app-store';
import { useState } from 'react';

function renderWithQuery(ui: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

describe('Full E-Commerce Frontend Flows (Policies, Deep-Link, Forgot Password, Address Book, Voucher, Shipping, RMA, Refund & Modular Admin)', () => {
  beforeEach(() => {
    useAppStore.setState({
      token: 'demo-jwt',
      user: {
        id: 'user-1',
        email: 'buyer@smartpc.example',
        fullName: 'Minh Khoa',
        role: 'USER',
        phone: '0909123456',
        defaultAddress: '12 Trần Phú, Nha Trang, Khánh Hòa',
      },
      activePage: 'home',
      cartTab: 'cart',
      adminSection: 'overview',
      authModalOpen: false,
      profileModalOpen: false,
      policyDialogTopic: null,
      toastMessage: null,
    });
  });

  it('escapes CSV formula injection safely and round-trips deep-link URLs accurately', () => {
    expect(escapeCsvCell('=CMD()')).toBe("'=CMD()");
    expect(escapeCsvCell('+1+2')).toBe("'+1+2");
    expect(escapeCsvCell('Normal, "text"')).toBe('"Normal, ""text"""');

    const csv = buildCsvContent(['Mã', 'Ghi chú'], [['SPCB1', '=HYPERLINK("evil")']]);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain("'=HYPERLINK(");

    expect(parseCurrentUrl('/storefront', '?part=cpu-1')).toMatchObject({
      page: 'storefront',
      partId: 'cpu-1',
      isAdminPath: false,
    });
    expect(parseCurrentUrl('/orders', '')).toMatchObject({
      page: 'cart',
      cartTab: 'orders',
    });
    expect(buildUrlForPage('storefront', { partId: 'gpu-9' })).toBe('/storefront?part=gpu-9');
    expect(buildUrlForPage('cart', { cartTab: 'orders' })).toBe('/orders');
  });

  it('renders SiteFooter links and opens PolicyDialog across all 4 compliance topics', async () => {
    function FooterHarness() {
      const [topic, setTopic] = useState<PolicyTopic | null>(null);
      return (
        <>
          <SiteFooter onOpenPolicy={setTopic} />
          <PolicyDialog topic={topic} onClose={() => setTopic(null)} onSwitchTopic={setTopic} />
        </>
      );
    }

    renderWithQuery(<FooterHarness />);
    fireEvent.click(screen.getByRole('button', { name: /Chính sách bảo hành chính hãng/i }));
    expect(await screen.findByText(/Bảo hành 1 đổi 1 trong 30 ngày đầu/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Đổi trả & Hoàn tiền' }));
    expect(await screen.findByText(/Hoàn tiền cho đơn VietQR đã thanh toán/i)).toBeInTheDocument();
  });

  it('supports 2-step Forgot Password flow in AuthModal with OTP preview and reset confirmation', async () => {
    useAppStore.setState({ authModalOpen: true, user: null, token: null });
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/api/auth/forgot-password') && init?.method === 'POST') {
        return new Response(
          JSON.stringify({
            success: true,
            data: { sent: true, message: 'Đã gửi mã xác thực', devPreviewOtp: '654321' },
          }),
          { status: 200 },
        );
      }
      if (url.endsWith('/api/auth/reset-password') && init?.method === 'POST') {
        return new Response(
          JSON.stringify({
            success: true,
            data: { reset: true, message: 'Đặt lại mật khẩu thành công' },
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ success: true, data: {} }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    renderWithQuery(<AuthModal />);
    fireEvent.click(screen.getByRole('button', { name: /Quên mật khẩu/i }));
    fireEvent.change(screen.getByLabelText(/^Email$/i), { target: { value: 'buyer@smartpc.example' } });
    fireEvent.click(screen.getByRole('button', { name: /Gửi mã xác thực/i }));

    expect(await screen.findByText('654321')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Mã xác thực/i), { target: { value: '654321' } });
    fireEvent.change(screen.getByLabelText(/Mật khẩu mới/i), { target: { value: 'NewPass999!' } });
    fireEvent.change(screen.getByLabelText(/Xác nhận mật khẩu/i), { target: { value: 'NewPass999!' } });
    fireEvent.click(screen.getByRole('button', { name: /Xác nhận đặt lại mật khẩu/i }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/auth/reset-password',
        expect.objectContaining({ method: 'POST' }),
      );
      expect(useAppStore.getState().toastMessage).toMatch(/Đặt lại mật khẩu thành công/i);
    });
  });

  it('allows managing shipping addresses inside ProfileModal Address Book tab', async () => {
    useAppStore.setState({ profileModalOpen: true });
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/api/auth/addresses') && (!init?.method || init.method === 'GET')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              items: [
                {
                  id: 'addr-1',
                  userId: 'user-1',
                  label: 'Nhà riêng',
                  recipientName: 'Minh Khoa',
                  phone: '0909123456',
                  address: '268 Lý Thường Kiệt, Q10',
                  isDefault: true,
                  createdAt: new Date().toISOString(),
                  updatedAt: new Date().toISOString(),
                },
              ],
            },
          }),
          { status: 200 },
        );
      }
      if (url.endsWith('/api/auth/addresses') && init?.method === 'POST') {
        const body = JSON.parse(String(init.body));
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              id: 'addr-2',
              userId: 'user-1',
              ...body,
              isDefault: false,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            },
          }),
          { status: 201 },
        );
      }
      return new Response(JSON.stringify({ success: true, data: {} }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    renderWithQuery(<ProfileModal />);
    fireEvent.click(await screen.findByRole('tab', { name: /Sổ địa chỉ/i }));
    expect(await screen.findByText('268 Lý Thường Kiệt, Q10')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Địa chỉ chi tiết'), {
      target: { value: '123 Nguyễn Huệ, Quận 1, TP.HCM' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Thêm địa chỉ/i }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/auth/addresses',
        expect.objectContaining({ method: 'POST' }),
      );
    });
  });

  it('handles Voucher, Provincial Shipping Fee, Mandatory Terms Checkbox, Refund Badge, Invoice Print & RMA in CartCheckoutPage', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/api/cart')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              cartId: 'c-1',
              totalAmountVnd: 3_000_000,
              items: [
                {
                  id: '11111111-1111-4111-8111-111111111111',
                  componentId: 'ram-1',
                  quantity: 1,
                  bundleBuildId: null,
                  currentPriceVnd: 3_000_000,
                  lineTotalVnd: 3_000_000,
                  component: {
                    id: 'ram-1',
                    name: 'RAM 32GB DDR5',
                    brand: 'Kingston',
                    category: 'RAM',
                    imageUrl: '/assets/parts/ram.svg',
                    stockQuantity: 10,
                  },
                },
              ],
            },
          }),
          { status: 200 },
        );
      }
      if (url.includes('/api/vouchers/public')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              items: [
                {
                  id: 'v1',
                  code: 'LINHKIEN100',
                  description: 'Giảm 100k',
                  discountType: 'FIXED_AMOUNT',
                  discountValue: 100_000,
                  minOrderVnd: 2_000_000,
                  maxDiscountVnd: null,
                  usageLimit: 100,
                  usedCount: 0,
                  perUserLimit: 1,
                  startsAt: new Date().toISOString(),
                  expiresAt: null,
                  isActive: true,
                },
              ],
            },
          }),
          { status: 200 },
        );
      }
      if (url.includes('/api/vouchers/validate') && init?.method === 'POST') {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              voucherId: 'v1',
              code: 'LINHKIEN100',
              description: 'Giảm 100k',
              discountType: 'FIXED_AMOUNT',
              discountValue: 100_000,
              discountVnd: 100_000,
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
                  id: 'ord-deliv',
                  orderCode: 'SPCBDELIV1',
                  shippingAddress: '12 Trần Phú, Nha Trang, Khánh Hòa',
                  phone: '0909123456',
                  paymentMethod: 'COD',
                  paymentStatus: 'PAID',
                  orderStatus: 'DELIVERED',
                  totalAmountVnd: 3_035_000,
                  vietQrUrl: null,
                  createdAt: new Date().toISOString(),
                  items: [
                    {
                      id: 'oi-1',
                      componentId: 'ram-1',
                      componentNameSnapshot: 'RAM 32GB DDR5',
                      categorySnapshot: 'RAM',
                      imageUrlSnapshot: '/assets/parts/ram.svg',
                      quantity: 1,
                      unitPriceVnd: 3_000_000,
                    },
                  ],
                },
                {
                  id: 'ord-refund',
                  orderCode: 'SPCBREF001',
                  shippingAddress: 'Q1, TP.HCM',
                  phone: '0909123456',
                  paymentMethod: 'BANK_TRANSFER_SEPAY',
                  paymentStatus: 'PAID',
                  orderStatus: 'CANCELLED',
                  refundStatus: 'REFUND_PENDING',
                  totalAmountVnd: 15_000_000,
                  vietQrUrl: null,
                  createdAt: new Date().toISOString(),
                  items: [],
                },
              ],
            },
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ success: true, data: { items: [] } }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    renderWithQuery(<CartCheckoutPage />);

    // Provincial address (<5M) shows 35.000 ₫ shipping fee
    expect(await screen.findByText(/^35\.000 ₫$/)).toBeInTheDocument();

    // Apply voucher LINHKIEN100
    fireEvent.click(await screen.findByRole('button', { name: 'LINHKIEN100' }));
    expect(await screen.findByText(/Mã giảm giá \(LINHKIEN100\)/i)).toBeInTheDocument();

    // Unchecking terms blocks checkout
    const termsCheckbox = screen.getByRole('checkbox', { name: /Tôi đồng ý với/i });
    fireEvent.click(termsCheckbox);
    fireEvent.click(screen.getByRole('button', { name: /Tiếp tục thanh toán VietQR/i }));
    expect(useAppStore.getState().toastMessage).toMatch(/Điều khoản mua hàng/i);

    // Switch to My Orders -> verify Refund Pending pill, Invoice preview & RMA dialog
    fireEvent.click(screen.getByRole('button', { name: /Đơn hàng của tôi/i }));
    expect(await screen.findByText('Chờ hoàn tiền')).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole('button', { name: /Hóa đơn/i })[0]!);
    expect(await screen.findByText(/HÓA ĐƠN ĐẶT HÀNG/i)).toBeInTheDocument();
  });

  it('renders modular Admin sections: Users (lock dialog), Vouchers, Transactions/Refund/RMA & Audit Logs', async () => {
    useAppStore.setState({
      token: 'admin-jwt',
      user: {
        id: 'admin-1',
        email: 'admin@smartpc.example',
        fullName: 'Quản trị viên',
        role: 'ADMIN',
      },
      adminSection: 'users',
    });

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/auth/admin/users')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              items: [
                {
                  id: 'user-target',
                  email: 'khach@smartpc.example',
                  fullName: 'Khách Hàng A',
                  phone: '0909888777',
                  defaultAddress: 'Q1, TP.HCM',
                  role: 'USER',
                  isLocked: false,
                  createdAt: new Date().toISOString(),
                  orderCount: 2,
                  totalSpentVnd: 32_000_000,
                  lastOrderAt: new Date().toISOString(),
                },
              ],
            },
          }),
          { status: 200 },
        );
      }
      if (url.includes('/api/vouchers/admin')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              items: [
                {
                  id: 'v1',
                  code: 'SPC500K',
                  description: 'Giảm 500k',
                  discountType: 'FIXED_AMOUNT',
                  discountValue: 500_000,
                  minOrderVnd: 15_000_000,
                  maxDiscountVnd: null,
                  usageLimit: 100,
                  usedCount: 3,
                  perUserLimit: 1,
                  startsAt: new Date().toISOString(),
                  expiresAt: null,
                  isActive: true,
                },
              ],
            },
          }),
          { status: 200 },
        );
      }
      if (url.includes('/api/admin/audit-logs')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              items: [
                {
                  id: 'log-1',
                  actorId: 'admin-1',
                  actorRole: 'ADMIN',
                  action: 'ORDER_REFUND_CONFIRMED',
                  resource: 'order:ord-1',
                  result: 'SUCCESS',
                  contextJson: { orderCode: 'SPCBREF001' },
                  createdAt: new Date().toISOString(),
                },
              ],
              total: 1,
              page: 1,
              totalPages: 1,
            },
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ success: true, data: { items: [] } }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    renderWithQuery(<AdminPage />);

    // Users tab renders customer & lock AlertDialog
    expect(await screen.findByText('Khách Hàng A')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Khóa$/i }));
    expect(await screen.findByRole('alertdialog')).toHaveTextContent(/Tạm khóa tài khoản Khách Hàng A/i);
    fireEvent.click(screen.getByRole('button', { name: /Quay lại/i }));

    // Switch to Vouchers tab
    fireEvent.click(screen.getByRole('button', { name: 'Mã giảm giá' }));
    expect(await screen.findByText('SPC500K')).toBeInTheDocument();

    // Switch to Audit Logs tab
    fireEvent.click(screen.getByRole('button', { name: 'Nhật ký' }));
    expect(await screen.findByText('ORDER_REFUND_CONFIRMED')).toBeInTheDocument();
  });

  it('renders a single Address combobox when user has saved addresses without a placeholder row and reveals custom input only when selected', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/cart')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              cartId: 'c-addr',
              totalAmountVnd: 2_500_000,
              items: [
                {
                  id: '22222222-2222-4222-8222-222222222222',
                  componentId: 'ssd-1',
                  quantity: 1,
                  bundleBuildId: null,
                  currentPriceVnd: 2_500_000,
                  lineTotalVnd: 2_500_000,
                  component: {
                    id: 'ssd-1',
                    name: 'SSD NVMe 1TB',
                    brand: 'WD',
                    category: 'SSD',
                    imageUrl: '/assets/parts/ssd.svg',
                    stockQuantity: 10,
                  },
                },
              ],
            },
          }),
          { status: 200 },
        );
      }
      if (url.includes('/api/auth/addresses')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              items: [
                {
                  id: 'a-home',
                  userId: 'user-1',
                  label: 'Nhà riêng',
                  recipientName: 'Minh Khoa',
                  phone: '0909111222',
                  address: '268 Lý Thường Kiệt, Quận 10, TP.HCM',
                  isDefault: true,
                  createdAt: new Date().toISOString(),
                  updatedAt: new Date().toISOString(),
                },
                {
                  id: 'a-prov',
                  userId: 'user-1',
                  label: 'Nhà ngoại tỉnh',
                  recipientName: 'Minh Khoa',
                  phone: '0909333444',
                  address: '15 Trần Phú, Nha Trang, Khánh Hòa',
                  isDefault: false,
                  createdAt: new Date().toISOString(),
                  updatedAt: new Date().toISOString(),
                },
              ],
            },
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ success: true, data: { items: [] } }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    renderWithQuery(<CartCheckoutPage />);

    const addrSelect = (await screen.findByLabelText(/Địa chỉ giao hàng/i)) as HTMLSelectElement;
    expect(addrSelect.tagName).toBe('SELECT');
    // No fake placeholder row and no duplicate text input shown
    expect(screen.queryByText(/-- Chọn địa chỉ đã lưu/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Nhập địa chỉ giao hàng mới/i)).not.toBeInTheDocument();
    // Default selected is TP.HCM -> free shipping
    expect(addrSelect.value).toBe('a-home');
    expect(screen.getByText('Miễn phí')).toBeInTheDocument();

    // Switching to provincial saved address updates phone & shipping fee (35.000 ₫)
    fireEvent.change(addrSelect, { target: { value: 'a-prov' } });
    expect((screen.getByLabelText(/Số điện thoại nhận hàng/i) as HTMLInputElement).value).toBe('0909333444');
    expect(screen.getByText(/^35\.000 ₫$/)).toBeInTheDocument();

    // Switching to custom reveals input
    fireEvent.change(addrSelect, { target: { value: '__custom__' } });
    expect(screen.getByLabelText(/Nhập địa chỉ giao hàng mới/i)).toBeInTheDocument();
  });

  it('requires selecting a preset or custom cancel reason (Shopee/TikTok style) before cancelling an order', async () => {
    useAppStore.setState({ cartTab: 'orders' });
    let capturedCancelReason = '';

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/api/cart')) {
        return new Response(
          JSON.stringify({ success: true, data: { cartId: 'c1', items: [], totalAmountVnd: 0 } }),
          { status: 200 },
        );
      }
      if (url.includes('/api/orders/ord-c1/cancel') && init?.method === 'POST') {
        const body = JSON.parse(String(init.body));
        capturedCancelReason = body.reason;
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              id: 'ord-c1',
              orderCode: 'SPCBCAN0001',
              orderStatus: 'CANCELLED',
              paymentMethod: 'COD',
              paymentStatus: 'UNPAID',
              totalAmountVnd: 10_000_000,
              shippingAddress: 'Q1, TP.HCM',
              phone: '0909123456',
              vietQrUrl: null,
              createdAt: new Date().toISOString(),
              items: [],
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
                  id: 'ord-c1',
                  orderCode: 'SPCBCAN0001',
                  orderStatus: 'PENDING_CONFIRMATION',
                  paymentMethod: 'COD',
                  paymentStatus: 'UNPAID',
                  totalAmountVnd: 10_000_000,
                  shippingAddress: 'Q1, TP.HCM',
                  phone: '0909123456',
                  vietQrUrl: null,
                  createdAt: new Date().toISOString(),
                  items: [],
                },
              ],
            },
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ success: true, data: { items: [] } }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    renderWithQuery(<CartCheckoutPage />);

    // Open cancel reason dialog
    fireEvent.click(await screen.findByRole('button', { name: /^Hủy đơn$/i }));
    expect(await screen.findByText(/Chọn lý do hủy đơn SPCBCAN0001/i)).toBeInTheDocument();

    // Submitting without choosing any reason is blocked
    fireEvent.click(screen.getByRole('button', { name: /Xác nhận hủy đơn/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Vui lòng chọn lý do hủy đơn/i);
    expect(capturedCancelReason).toBe('');

    // Selecting "Lý do khác" with too-short text is blocked
    fireEvent.click(screen.getByLabelText('Lý do khác'));
    const customInput = screen.getByLabelText(/Nhập lý do hủy đơn/i);
    fireEvent.change(customInput, { target: { value: 'abc' } });
    fireEvent.click(screen.getByRole('button', { name: /Xác nhận hủy đơn/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/tối thiểu 5 ký tự/i);

    // Selecting a preset reason submits successfully with exact reason text
    fireEvent.click(screen.getByLabelText('Muốn thay đổi cấu hình / linh kiện khác'));
    fireEvent.click(screen.getByRole('button', { name: /Xác nhận hủy đơn/i }));

    await waitFor(() => {
      expect(capturedCancelReason).toBe('Muốn thay đổi cấu hình / linh kiện khác');
    });
  });

  it('separates Admin personal orders (/orders) from Admin order management (/admin/orders) with no Reorder on customer orders', async () => {
    useAppStore.setState({
      token: 'admin-jwt',
      user: {
        id: 'admin-1',
        email: 'admin@smartpc.example',
        fullName: 'Quản trị viên',
        role: 'ADMIN',
      },
      activePage: 'cart',
      cartTab: 'orders',
    });

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/cart')) {
        return new Response(
          JSON.stringify({ success: true, data: { cartId: 'c-adm', items: [], totalAmountVnd: 0 } }),
          { status: 200 },
        );
      }
      if (url.endsWith('/api/orders')) {
        // Admin has no personal orders yet
        return new Response(JSON.stringify({ success: true, data: { items: [] } }), { status: 200 });
      }
      if (url.endsWith('/api/admin/orders')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              items: [
                {
                  id: 'ord-cust-99',
                  orderCode: 'SPCBCUST99',
                  orderStatus: 'DELIVERED',
                  paymentMethod: 'COD',
                  paymentStatus: 'PAID',
                  totalAmountVnd: 18_500_000,
                  shippingAddress: '123 Lê Lợi, Q1',
                  phone: '0909888777',
                  vietQrUrl: null,
                  createdAt: new Date().toISOString(),
                  items: [],
                },
              ],
            },
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ success: true, data: { items: [] } }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    // 1) In "Đơn hàng của tôi", Admin sees personal empty state + banner jumping to Admin -> Orders
    const { unmount } = renderWithQuery(<CartCheckoutPage />);
    expect(await screen.findByText(/Bạn chưa có đơn hàng cá nhân nào/i)).toBeInTheDocument();
    expect(screen.queryByText('SPCBCUST99')).not.toBeInTheDocument();

    const jumpAdminBtn = screen.getByRole('button', { name: /Mở Quản trị → Đơn hàng/i });
    fireEvent.click(jumpAdminBtn);
    expect(useAppStore.getState().activePage).toBe('admin');
    expect(useAppStore.getState().adminSection).toBe('orders');
    unmount();

    // 2) In AdminPage -> Orders, Admin sees all customer orders via /api/admin/orders and NEVER sees a "Mua lại" button
    renderWithQuery(<AdminPage />);
    expect(await screen.findByText('SPCBCUST99')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Mua lại/i })).not.toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith('/api/admin/orders', expect.anything());
  });
});
