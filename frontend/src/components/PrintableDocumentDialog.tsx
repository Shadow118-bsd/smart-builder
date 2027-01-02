import { Printer } from 'lucide-react';
import { CATEGORY_SHORT, formatVnd, friendlyOrderStatus, friendlyPaymentStatus } from '../lib/format';
import type { ComponentCategory, OrderView } from '../lib/types';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

export interface PrintableQuotePayload {
  kind: 'quote';
  title: string;
  subtitle?: string;
  createdAt?: string;
  rows: Array<{
    category?: ComponentCategory | string;
    name: string;
    quantity: number;
    unitPriceVnd: number;
  }>;
  totalVnd: number;
}

export interface PrintableInvoicePayload {
  kind: 'invoice';
  order: OrderView;
}

export type PrintableDocumentPayload = PrintableQuotePayload | PrintableInvoicePayload;

interface PrintableDocumentDialogProps {
  document: PrintableDocumentPayload | null;
  onClose: () => void;
}

export function PrintableDocumentDialog({ document: doc, onClose }: PrintableDocumentDialogProps) {
  function handlePrint() {
    if (typeof window !== 'undefined' && typeof window.print === 'function') {
      window.print();
    }
  }

  return (
    <Dialog open={Boolean(doc)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto border-border bg-card text-card-foreground sm:max-w-[720px]">
        {doc && (
          <>
            <DialogHeader className="print-hide text-left">
              <DialogTitle>
                {doc.kind === 'quote' ? 'Xem trước Phiếu Báo Giá PC' : `Hóa đơn / Phiếu đặt hàng ${doc.order.orderCode}`}
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                Bấm In / Lưu PDF để xuất bản in sạch trên nền trắng.
              </DialogDescription>
            </DialogHeader>

            {/* Clean Printable Sheet */}
            <div
              id="spc-printable-sheet"
              className="spc-printable-sheet rounded-xl border border-border bg-white p-6 text-[#111111]"
            >
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#e6e6e2] pb-4">
                <div>
                  <div className="text-[18px] font-bold tracking-[-0.03em]">SPC. HARDWARE STUDIO</div>
                  <div className="mt-0.5 text-[11.5px] text-[#52525b]">
                    268 Lý Thường Kiệt, Quận 10, TP.HCM · support@smartpc.example
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[14px] font-bold uppercase tracking-[0.06em]">
                    {doc.kind === 'quote' ? 'PHIẾU BÁO GIÁ CẤU HÌNH' : 'HÓA ĐƠN ĐẶT HÀNG'}
                  </div>
                  <div className="mono mt-0.5 text-[11.5px] text-[#52525b]">
                    {doc.kind === 'quote'
                      ? `Ngày lập: ${new Date(doc.createdAt ?? Date.now()).toLocaleDateString('vi-VN')}`
                      : `Mã đơn: ${doc.order.orderCode} · ${new Date(doc.order.createdAt).toLocaleString('vi-VN')}`}
                  </div>
                </div>
              </div>

              {doc.kind === 'quote' ? (
                <div className="mt-4">
                  <div className="text-[13.5px] font-semibold">{doc.title}</div>
                  {doc.subtitle && <div className="mt-0.5 text-[12px] text-[#52525b]">{doc.subtitle}</div>}
                </div>
              ) : (
                <div className="mt-4 grid grid-cols-1 gap-3 rounded-lg bg-[#f6f6f4] p-3.5 text-[12px] sm:grid-cols-2">
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#52525b]">
                      Thông tin giao hàng
                    </div>
                    <div className="mt-1 font-medium">SĐT: {doc.order.phone}</div>
                    <div className="text-[#3a3a3c]">{doc.order.shippingAddress}</div>
                    {doc.order.note && <div className="mt-0.5 text-[#52525b]">Ghi chú: {doc.order.note}</div>}
                  </div>
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#52525b]">
                      Trạng thái &amp; Thanh toán
                    </div>
                    <div className="mt-1 font-medium">
                      Đơn hàng: {friendlyOrderStatus(doc.order.orderStatus).label}
                    </div>
                    <div className="text-[#3a3a3c]">
                      Thanh toán: {friendlyPaymentStatus(doc.order.paymentStatus, doc.order.paymentMethod).label}
                    </div>
                    {doc.order.trackingCode && (
                      <div className="mono mt-0.5 text-[#3a3a3c]">
                        Vận đơn: {doc.order.carrier ?? ''} {doc.order.trackingCode}
                      </div>
                    )}
                  </div>
                </div>
              )}

              <table className="mt-4 w-full border-collapse text-[12px]">
                <thead>
                  <tr className="border-b border-[#d4d4d0] text-left text-[11px] uppercase tracking-[0.04em] text-[#52525b]">
                    <th className="py-2 pr-2">#</th>
                    <th className="py-2 pr-2">Hạng mục</th>
                    <th className="py-2 pr-2">Tên sản phẩm / Linh kiện</th>
                    <th className="py-2 px-2 text-center">SL</th>
                    <th className="py-2 pl-2 text-right">Đơn giá</th>
                    <th className="py-2 pl-2 text-right">Thành tiền</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#efefec]">
                  {doc.kind === 'quote'
                    ? doc.rows.map((r, idx) => (
                        <tr key={`${r.name}-${idx}`}>
                          <td className="mono py-2 pr-2 text-[#52525b]">{idx + 1}</td>
                          <td className="py-2 pr-2 font-medium text-[#3a3a3c]">
                            {r.category && r.category in CATEGORY_SHORT
                              ? CATEGORY_SHORT[r.category as ComponentCategory]
                              : (r.category ?? 'Linh kiện')}
                          </td>
                          <td className="py-2 pr-2 font-medium">{r.name}</td>
                          <td className="mono py-2 px-2 text-center">{r.quantity}</td>
                          <td className="mono py-2 pl-2 text-right">{formatVnd(r.unitPriceVnd)}</td>
                          <td className="mono py-2 pl-2 text-right font-semibold">
                            {formatVnd(r.unitPriceVnd * r.quantity)}
                          </td>
                        </tr>
                      ))
                    : doc.order.items.map((item, idx) => (
                        <tr key={item.id}>
                          <td className="mono py-2 pr-2 text-[#52525b]">{idx + 1}</td>
                          <td className="py-2 pr-2 font-medium text-[#3a3a3c]">
                            {item.categorySnapshot in CATEGORY_SHORT
                              ? CATEGORY_SHORT[item.categorySnapshot as ComponentCategory]
                              : item.categorySnapshot}
                          </td>
                          <td className="py-2 pr-2 font-medium">{item.componentNameSnapshot}</td>
                          <td className="mono py-2 px-2 text-center">{item.quantity}</td>
                          <td className="mono py-2 pl-2 text-right">{formatVnd(item.unitPriceVnd)}</td>
                          <td className="mono py-2 pl-2 text-right font-semibold">
                            {formatVnd(item.unitPriceVnd * item.quantity)}
                          </td>
                        </tr>
                      ))}
                </tbody>
              </table>

              <div className="mt-4 ml-auto max-w-xs space-y-1.5 border-t border-[#d4d4d0] pt-3 text-[12.5px]">
                {doc.kind === 'invoice' && (
                  <>
                    <div className="flex justify-between text-[#52525b]">
                      <span>Tạm tính</span>
                      <span className="mono">
                        {formatVnd(
                          doc.order.subtotalVnd ??
                            doc.order.items.reduce((s, i) => s + i.unitPriceVnd * i.quantity, 0),
                        )}
                      </span>
                    </div>
                    {(doc.order.discountVnd ?? 0) > 0 && (
                      <div className="flex justify-between text-[#15803d]">
                        <span>Giảm giá {doc.order.voucherCode ? `(${doc.order.voucherCode})` : ''}</span>
                        <span className="mono">-{formatVnd(doc.order.discountVnd ?? 0)}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-[#52525b]">
                      <span>Phí vận chuyển</span>
                      <span className="mono">
                        {(doc.order.shippingFeeVnd ?? 0) > 0
                          ? formatVnd(doc.order.shippingFeeVnd ?? 0)
                          : 'Miễn phí'}
                      </span>
                    </div>
                  </>
                )}
                <div className="flex justify-between border-t border-[#e6e6e2] pt-2 text-[14.5px] font-bold">
                  <span>{doc.kind === 'quote' ? 'Tổng dự toán' : 'Tổng thanh toán'}</span>
                  <span className="mono">
                    {formatVnd(doc.kind === 'quote' ? doc.totalVnd : doc.order.totalAmountVnd)}
                  </span>
                </div>
              </div>

              <div className="mt-5 border-t border-[#efefec] pt-3 text-[11px] text-[#52525b]">
                {doc.kind === 'quote'
                  ? 'Lưu ý: Báo giá mang tính tham khảo theo tồn kho tại thời điểm xuất phiếu. Miễn phí công lắp ráp và kiểm tra tương thích.'
                  : 'Cảm ơn quý khách đã mua sắm tại SPC Hardware Studio. Vui lòng giữ mã đơn để tra cứu bảo hành điện tử.'}
              </div>
            </div>

            <DialogFooter className="print-hide mt-2 gap-2">
              <Button type="button" variant="outline" className="rounded-full" onClick={onClose}>
                Đóng
              </Button>
              <Button type="button" className="rounded-full" onClick={handlePrint}>
                <Printer size={14} />
                <span>In / Lưu PDF</span>
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
