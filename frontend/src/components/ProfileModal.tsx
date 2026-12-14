import { useEffect, useState } from 'react';
import { Check, KeyRound, Mail, MapPin, Phone, Shield, User } from 'lucide-react';
import { useAppStore } from '../stores/app-store';
import { UserAvatar } from './BrandMark';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

export function ProfileModal() {
  const { user, profileModalOpen, setProfileModalOpen, updateUserProfile, showToast } =
    useAppStore();

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [defaultAddress, setDefaultAddress] = useState('');
  const [showPasswordFields, setShowPasswordFields] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');

  useEffect(() => {
    if (user && profileModalOpen) {
      setFullName(user.fullName);
      setPhone(user.phone ?? '');
      setDefaultAddress(user.defaultAddress ?? '');
      setShowPasswordFields(false);
      setCurrentPassword('');
      setNewPassword('');
    }
  }, [user, profileModalOpen]);

  if (!user) return null;

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (fullName.trim().length < 2) {
      showToast('Họ tên cần tối thiểu 2 ký tự');
      return;
    }
    if (showPasswordFields && newPassword.trim().length > 0 && newPassword.trim().length < 8) {
      showToast('Mật khẩu mới cần tối thiểu 8 ký tự');
      return;
    }
    updateUserProfile({
      fullName: fullName.trim(),
      phone: phone.trim(),
      defaultAddress: defaultAddress.trim(),
    });
    setProfileModalOpen(false);
    showToast('Đã cập nhật thông tin tài khoản và đồng bộ với mục Thanh toán');
  }

  return (
    <Dialog open={profileModalOpen} onOpenChange={setProfileModalOpen}>
      <DialogContent className="border-border bg-card text-card-foreground sm:max-w-[520px]">
        <DialogHeader>
          <div className="flex items-center gap-3">
            <UserAvatar fullName={user.fullName} role={user.role} />
            <div>
              <DialogTitle className="text-base">Thông tin tài khoản</DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                Xem và cập nhật thông tin đã đăng ký — tự động điền sẵn khi đặt hàng.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <form onSubmit={handleSave} className="mt-2 flex flex-col gap-3.5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="field-label flex items-center gap-1.5" htmlFor="prof-fullname">
                <User size={12} aria-hidden="true" />
                <span>Họ và tên</span>
              </label>
              <Input
                id="prof-fullname"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
                className="bg-background"
              />
            </div>

            <div>
              <label className="field-label flex items-center gap-1.5" htmlFor="prof-role">
                <Shield size={12} aria-hidden="true" />
                <span>Vai trò tài khoản</span>
              </label>
              <Input
                id="prof-role"
                value={user.role === 'ADMIN' ? 'Quản trị viên (Admin)' : 'Khách hàng thành viên'}
                disabled
                className="bg-secondary text-muted-foreground"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="field-label flex items-center gap-1.5" htmlFor="prof-email">
                <Mail size={12} aria-hidden="true" />
                <span>Email đăng nhập</span>
              </label>
              <Input
                id="prof-email"
                value={user.email}
                disabled
                className="bg-secondary text-muted-foreground"
              />
            </div>

            <div>
              <label className="field-label flex items-center gap-1.5" htmlFor="prof-phone">
                <Phone size={12} aria-hidden="true" />
                <span>Số điện thoại nhận hàng</span>
              </label>
              <Input
                id="prof-phone"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="0909 123 456"
                className="bg-background"
              />
            </div>
          </div>

          <div>
            <label className="field-label flex items-center gap-1.5" htmlFor="prof-address">
              <MapPin size={12} aria-hidden="true" />
              <span>Địa chỉ giao hàng mặc định</span>
            </label>
            <Input
              id="prof-address"
              value={defaultAddress}
              onChange={(e) => setDefaultAddress(e.target.value)}
              placeholder="Số nhà, đường, phường/xã, quận/huyện, tỉnh/thành"
              className="bg-background"
            />
          </div>

          <div className="rounded-xl border border-border bg-secondary/50 p-3">
            <button
              type="button"
              onClick={() => setShowPasswordFields((v) => !v)}
              className="flex w-full items-center justify-between border-0 bg-transparent p-0 text-xs font-medium text-foreground"
            >
              <span className="inline-flex items-center gap-1.5">
                <KeyRound size={13} className="text-[var(--accent-text)]" aria-hidden="true" />
                <span>Đổi mật khẩu đăng nhập</span>
              </span>
              <span className="text-[11px] text-muted-foreground">
                {showPasswordFields ? 'Ẩn' : 'Mở rộng'}
              </span>
            </button>

            {showPasswordFields && (
              <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <Input
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Mật khẩu hiện tại"
                  className="bg-background"
                />
                <Input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Mật khẩu mới (≥ 8 ký tự)"
                  className="bg-background"
                />
              </div>
            )}
          </div>

          <DialogFooter className="mt-1 gap-2">
            <Button type="button" variant="outline" onClick={() => setProfileModalOpen(false)}>
              Đóng
            </Button>
            <Button type="submit">
              <Check size={14} aria-hidden="true" />
              <span>Lưu thay đổi</span>
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
