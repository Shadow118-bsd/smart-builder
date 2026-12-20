// Implements: FR-009
import { useEffect, useState } from 'react';
import { Check, KeyRound, Mail, MapPin, Phone, Shield, User } from 'lucide-react';
import { apiRequest, ApiClientError } from '../lib/api-client';
import { useAppStore, type AuthUser } from '../stores/app-store';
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
  const { user, token, profileModalOpen, setProfileModalOpen, setAuth, updateUserProfile, showToast } =
    useAppStore();

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [defaultAddress, setDefaultAddress] = useState('');
  const [showPasswordFields, setShowPasswordFields] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!user || !profileModalOpen) return;
    setFullName(user.fullName);
    setPhone(user.phone ?? '');
    setDefaultAddress(user.defaultAddress ?? '');
    setShowPasswordFields(false);
    setCurrentPassword('');
    setNewPassword('');
    setErrorMsg(null);

    let cancelled = false;
    apiRequest<{ user: AuthUser }>('/auth/me')
      .then((res) => {
        if (cancelled || !res?.user) return;
        setFullName(res.user.fullName);
        setPhone(res.user.phone ?? '');
        setDefaultAddress(res.user.defaultAddress ?? '');
        updateUserProfile({
          fullName: res.user.fullName,
          phone: res.user.phone ?? '',
          defaultAddress: res.user.defaultAddress ?? '',
        });
      })
      .catch(() => {
        // Keep cached client profile if offline
      });
    return () => {
      cancelled = true;
    };
  }, [user?.id, profileModalOpen]);

  if (!user) return null;

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    if (fullName.trim().length < 2) {
      setErrorMsg('Họ tên cần tối thiểu 2 ký tự');
      return;
    }
    const wantsPasswordChange = showPasswordFields && newPassword.trim().length > 0;
    if (wantsPasswordChange) {
      if (!currentPassword.trim()) {
        setErrorMsg('Vui lòng nhập mật khẩu hiện tại để đổi mật khẩu');
        return;
      }
      if (newPassword.trim().length < 8) {
        setErrorMsg('Mật khẩu mới cần tối thiểu 8 ký tự');
        return;
      }
    }

    setSaving(true);
    try {
      const payload: Record<string, string | null> = {
        fullName: fullName.trim(),
        phone: phone.trim() || null,
        defaultAddress: defaultAddress.trim() || null,
      };
      if (wantsPasswordChange) {
        payload.currentPassword = currentPassword;
        payload.newPassword = newPassword.trim();
      }

      const res = await apiRequest<{ user: AuthUser; accessToken?: string }>('/auth/me', {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });

      if (res.accessToken) {
        setAuth(res.accessToken, res.user);
      } else if (token) {
        setAuth(token, res.user);
      } else {
        updateUserProfile({
          fullName: res.user.fullName,
          phone: res.user.phone ?? '',
          defaultAddress: res.user.defaultAddress ?? '',
        });
      }

      setProfileModalOpen(false);
      showToast(
        wantsPasswordChange
          ? 'Đã cập nhật thông tin tài khoản và đổi mật khẩu thành công'
          : 'Đã cập nhật thông tin tài khoản và đồng bộ với mục Thanh toán',
      );
    } catch (err) {
      const message =
        err instanceof ApiClientError
          ? err.message
          : 'Không thể lưu thông tin tài khoản lúc này, vui lòng thử lại';
      setErrorMsg(message);
    } finally {
      setSaving(false);
    }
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

          {errorMsg && (
            <div
              role="alert"
              className="rounded-lg bg-[var(--err-soft)] px-3 py-2 text-xs text-[var(--err)]"
            >
              {errorMsg}
            </div>
          )}

          <DialogFooter className="mt-1 gap-2">
            <Button type="button" variant="outline" onClick={() => setProfileModalOpen(false)}>
              Đóng
            </Button>
            <Button type="submit" disabled={saving}>
              <Check size={14} aria-hidden="true" />
              <span>{saving ? 'Đang lưu...' : 'Lưu thay đổi'}</span>
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
