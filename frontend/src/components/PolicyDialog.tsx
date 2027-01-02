import { FileCheck2, ShieldCheck, Truck, Undo2 } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';

export type PolicyTopic = 'warranty' | 'returns' | 'shipping' | 'privacy';

interface PolicySection {
  title: string;
  subtitle: string;
  icon: typeof ShieldCheck;
  items: Array<{ heading: string; body: string }>;
}

const POLICIES: Record<PolicyTopic, PolicySection> = {
  warranty: {
    title: 'Chính sách Bảo hành Linh kiện & PC lắp ráp',
    subtitle: 'Áp dụng cho toàn bộ sản phẩm chính hãng phân phối tại SPC Hardware Studio',
    icon: ShieldCheck,
    items: [
      {
        heading: '1. Thời hạn bảo hành theo nhà sản xuất',
        body: 'CPU, Mainboard, GPU, RAM, SSD, Nguồn PSU chính hãng bảo hành tiêu chuẩn 36 tháng (riêng một số dòng RAM/PSU cao cấp từ 60–120 tháng theo tem seri nhà phân phối). Vỏ máy và phụ kiện bảo hành 12–24 tháng.',
      },
      {
        heading: '2. Bảo hành 1 đổi 1 trong 30 ngày đầu',
        body: 'Mọi lỗi phần cứng từ nhà sản xuất phát sinh trong 30 ngày kể từ ngày nhận hàng (trạng thái Đã giao) được hỗ trợ đổi mới linh kiện tương đương hoặc hoàn tiền 100% nếu hết hàng.',
      },
      {
        heading: '3. Tiếp nhận bảo hành trực tuyến',
        body: 'Khách hàng có thể gửi yêu cầu bảo hành trực tiếp ngay trong mục "Đơn hàng của tôi" với các đơn đã nhận hàng. Kỹ thuật viên phản hồi trong vòng 24 giờ làm việc.',
      },
    ],
  },
  returns: {
    title: 'Chính sách Đổi trả & Hoàn tiền',
    subtitle: 'Minh bạch quy trình hủy đơn, hoàn tiền chuyển khoản VietQR và đổi trả sau giao',
    icon: Undo2,
    items: [
      {
        heading: '1. Hủy đơn trước khi bàn giao vận chuyển',
        body: 'Bạn có thể chủ động hủy đơn ở các giai đoạn Chờ xác nhận, Đã xác nhận hoặc Đang lắp ráp. Tồn kho và mã giảm giá (nếu có) sẽ được hoàn lại tự động.',
      },
      {
        heading: '2. Hoàn tiền cho đơn VietQR đã thanh toán',
        body: 'Khi đơn hàng đã thanh toán chuyển khoản bị hủy, hệ thống tự động chuyển sang trạng thái Chờ hoàn tiền. Bộ phận kế toán sẽ hoàn đủ 100% số tiền về tài khoản chuyển khoản gốc trong 1–3 ngày làm việc và cập nhật mã giao dịch hoàn tiền ngay trên lịch sử đơn hàng.',
      },
      {
        heading: '3. Đổi trả sau khi nhận hàng (7 ngày)',
        body: 'Sản phẩm còn nguyên hộp, phụ kiện và chưa có dấu hiệu tác động vật lý được hỗ trợ đổi sản phẩm khác hoặc trả hàng trong 7 ngày kể từ ngày giao thành công qua tính năng Yêu cầu đổi trả trên trang Đơn hàng.',
      },
    ],
  },
  shipping: {
    title: 'Chính sách Vận chuyển, Lắp ráp & Kiểm hàng',
    subtitle: 'Quy trình lắp ráp, test ổn định nhiệt độ và giao hàng toàn quốc',
    icon: Truck,
    items: [
      {
        heading: '1. Phí vận chuyển & Lắp ráp miễn phí',
        body: 'Miễn phí 100% công lắp ráp, đi dây gọn gàng và kiểm tra tương thích/nhiệt độ cho mọi bộ PC. Miễn phí giao hàng cho đơn từ 5.000.000 ₫ trở lên hoặc giao tại nội thành TP.HCM & Hà Nội; đơn linh kiện lẻ dưới 5.000.000 ₫ ngoại tỉnh áp dụng phí tiêu chuẩn 35.000 ₫.',
      },
      {
        heading: '2. Thời gian giao hàng dự kiến',
        body: 'Linh kiện lẻ giao trong 1–2 ngày (nội thành) hoặc 2–4 ngày (toàn quốc). Bộ PC lắp ráp hoàn chỉnh cần thêm 4–8 giờ test ổn định trước khi bàn giao cho đơn vị vận chuyển (GHN, GHTK, Viettel Post, J&T).',
      },
      {
        heading: '3. Đồng kiểm trước khi thanh toán COD',
        body: 'Với đơn thanh toán khi nhận hàng (COD), khách hàng được quyền mở niêm phong kiểm tra đúng chủng loại linh kiện, ngoại quan không móp méo trước khi thanh toán cho nhân viên giao nhận.',
      },
    ],
  },
  privacy: {
    title: 'Điều khoản Sử dụng & Bảo vệ Dữ liệu Cá nhân',
    subtitle: 'Cam kết minh bạch giá bán, quyền lợi người mua và bảo mật thông tin tài khoản',
    icon: FileCheck2,
    items: [
      {
        heading: '1. Thu thập & phạm vi sử dụng dữ liệu',
        body: 'SPC Hardware Studio chỉ thu thập thông tin cần thiết (họ tên, email, số điện thoại, địa chỉ giao hàng) để xử lý đơn hàng, giao vận, bảo hành và gửi thông báo tiến độ đơn.',
      },
      {
        heading: '2. Bảo mật thông tin thanh toán & mật khẩu',
        body: 'Mật khẩu người dùng được băm an toàn một chiều; mọi giao dịch chuyển khoản VietQR được xác nhận trực tiếp từ thông báo ngân hàng qua SePay mà không lưu thông tin thẻ hay mật khẩu ngân hàng của khách hàng.',
      },
      {
        heading: '3. Điều khoản đặt hàng & giữ chỗ VietQR',
        body: 'Khi tạo đơn VietQR, linh kiện trong kho được giữ chỗ độc quyền trong 10 phút. Quá thời hạn trên mà chưa ghi nhận giao dịch, hệ thống tự động hủy đơn để hoàn trả tồn kho cho khách hàng khác.',
      },
    ],
  },
};

interface PolicyDialogProps {
  topic: PolicyTopic | null;
  onClose: () => void;
  onSwitchTopic?: (topic: PolicyTopic) => void;
}

export function PolicyDialog({ topic, onClose, onSwitchTopic }: PolicyDialogProps) {
  const current = topic ? POLICIES[topic] : null;
  const Icon = current?.icon ?? ShieldCheck;

  return (
    <Dialog open={Boolean(topic)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[88vh] overflow-y-auto border-border bg-card text-card-foreground sm:max-w-[640px]">
        {current && (
          <>
            <DialogHeader className="text-left">
              <div className="mb-2 flex flex-wrap gap-1.5">
                {(
                  [
                    ['warranty', 'Bảo hành'],
                    ['returns', 'Đổi trả & Hoàn tiền'],
                    ['shipping', 'Vận chuyển'],
                    ['privacy', 'Điều khoản & Bảo mật'],
                  ] as Array<[PolicyTopic, string]>
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onSwitchTopic?.(id)}
                    className={`h-7 rounded-full px-3 text-[11.5px] font-medium transition-colors ${
                      topic === id
                        ? 'border-0 bg-primary text-primary-foreground'
                        : 'border border-border bg-transparent text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <DialogTitle className="flex items-center gap-2 text-[18px] font-semibold">
                <Icon size={18} className="shrink-0 text-foreground" aria-hidden="true" />
                <span>{current.title}</span>
              </DialogTitle>
              <DialogDescription className="text-[12.5px] text-muted-foreground">
                {current.subtitle}
              </DialogDescription>
            </DialogHeader>

            <div className="mt-2 divide-y divide-border/70 border-y border-border/70">
              {current.items.map((section) => (
                <div key={section.heading} className="py-3.5">
                  <div className="text-[13px] font-semibold text-foreground">{section.heading}</div>
                  <p className="mt-1 mb-0 text-[12.5px] leading-relaxed text-[var(--fg-2)]">
                    {section.body}
                  </p>
                </div>
              ))}
            </div>

            <div className="mt-3 flex items-center justify-between text-[12px] text-muted-foreground">
              <span>Hỗ trợ trực tiếp: support@smartpc.example · 08:30 – 21:00 hằng ngày</span>
              <Button type="button" size="sm" variant="outline" className="rounded-full" onClick={onClose}>
                Đóng
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
