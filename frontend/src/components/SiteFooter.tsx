import { Clock, Mail, MapPin, Phone } from 'lucide-react';
import { useAppStore } from '../stores/app-store';
import type { PolicyTopic } from './PolicyDialog';

interface SiteFooterProps {
  onOpenPolicy: (topic: PolicyTopic) => void;
}

export function SiteFooter({ onOpenPolicy }: SiteFooterProps) {
  const { setActivePage, setCartTab } = useAppStore();

  return (
    <footer className="print-hide mt-14 border-t border-border bg-background text-[12.5px] text-muted-foreground">
      <div className="mx-auto grid max-w-[1440px] grid-cols-1 gap-8 px-6 py-10 md:grid-cols-2 lg:grid-cols-4 lg:px-10">
        {/* Column 1: Brand */}
        <div className="space-y-2.5">
          <div className="text-[16px] font-bold tracking-[-0.03em] text-foreground">SPC.</div>
          <p className="m-0 leading-relaxed text-muted-foreground">
            SPC Hardware Studio — Hệ thống tư vấn cấu hình, kiểm tra tương thích phần cứng và phân phối linh kiện PC chính hãng.
          </p>
          <div className="text-[11.5px] text-muted-foreground">
            Linh kiện chính hãng 100% · Bảo hành điện tử theo seri
          </div>
        </div>

        {/* Column 2: Quick Navigation */}
        <div>
          <div className="mb-3 text-[12px] font-semibold uppercase tracking-[0.08em] text-foreground">
            Mua sắm &amp; Công cụ
          </div>
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            <li>
              <button
                type="button"
                onClick={() => setActivePage('storefront')}
                className="border-0 bg-transparent p-0 text-left text-muted-foreground transition-colors hover:text-foreground"
              >
                Gian hàng linh kiện 3 tầng
              </button>
            </li>
            <li>
              <button
                type="button"
                onClick={() => setActivePage('configurator')}
                className="border-0 bg-transparent p-0 text-left text-muted-foreground transition-colors hover:text-foreground"
              >
                Tư vấn cấu hình theo nhu cầu
              </button>
            </li>
            <li>
              <button
                type="button"
                onClick={() => setActivePage('workbench')}
                className="border-0 bg-transparent p-0 text-left text-muted-foreground transition-colors hover:text-foreground"
              >
                Bàn tự lắp PC thủ công
              </button>
            </li>
            <li>
              <button
                type="button"
                onClick={() => {
                  setCartTab('orders');
                  setActivePage('cart');
                }}
                className="border-0 bg-transparent p-0 text-left text-muted-foreground transition-colors hover:text-foreground"
              >
                Tra cứu đơn hàng &amp; Bảo hành
              </button>
            </li>
          </ul>
        </div>

        {/* Column 3: Policies & Compliance */}
        <div>
          <div className="mb-3 text-[12px] font-semibold uppercase tracking-[0.08em] text-foreground">
            Chính sách &amp; Quy định
          </div>
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {(
              [
                ['warranty', 'Chính sách bảo hành chính hãng'],
                ['returns', 'Chính sách đổi trả & hoàn tiền VietQR'],
                ['shipping', 'Chính sách vận chuyển, lắp ráp & kiểm hàng'],
                ['privacy', 'Điều khoản sử dụng & bảo vệ dữ liệu'],
              ] as Array<[PolicyTopic, string]>
            ).map(([topic, label]) => (
              <li key={topic}>
                <button
                  type="button"
                  onClick={() => onOpenPolicy(topic)}
                  className="border-0 bg-transparent p-0 text-left text-muted-foreground transition-colors hover:text-foreground"
                >
                  {label}
                </button>
              </li>
            ))}
          </ul>
        </div>

        {/* Column 4: Store Contact */}
        <div>
          <div className="mb-3 text-[12px] font-semibold uppercase tracking-[0.08em] text-foreground">
            Hỗ trợ khách hàng
          </div>
          <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
            <li className="flex items-start gap-2">
              <MapPin size={14} className="mt-0.5 shrink-0 text-foreground" aria-hidden="true" />
              <span>Showroom mẫu: 268 Lý Thường Kiệt, Quận 10, TP.HCM</span>
            </li>
            <li className="flex items-center gap-2">
              <Phone size={14} className="shrink-0 text-foreground" aria-hidden="true" />
              <span className="mono">1900 0000 (CSKH &amp; Kỹ thuật)</span>
            </li>
            <li className="flex items-center gap-2">
              <Mail size={14} className="shrink-0 text-foreground" aria-hidden="true" />
              <span>support@smartpc.example</span>
            </li>
            <li className="flex items-center gap-2">
              <Clock size={14} className="shrink-0 text-foreground" aria-hidden="true" />
              <span>08:30 – 21:00 (Thứ 2 – Chủ nhật)</span>
            </li>
          </ul>
        </div>
      </div>

      <div className="border-t border-border/70">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 px-6 py-4 text-[11.5px] lg:px-10">
          <span>© {new Date().getFullYear()} SPC Hardware Studio. Bảo lưu mọi quyền.</span>
          <span>Thanh toán hỗ trợ: VietQR (SePay) · Thanh toán khi nhận hàng (COD)</span>
        </div>
      </div>
    </footer>
  );
}
