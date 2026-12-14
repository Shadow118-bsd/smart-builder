import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { App } from '../app/App';

describe('Frontend Storefront, Configurator, Workbench, Cart & Theme Compliance', () => {
  beforeEach(() => {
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
});
