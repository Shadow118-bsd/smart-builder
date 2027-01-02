// Implements: FR-009
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, KeyRound, Mail, MapPin, Phone, Plus, Shield, Star, Trash2, User } from 'lucide-react';
import { apiRequest, ApiClientError } from '../lib/api-client';
import type { UserAddressItem } from '../lib/types';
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
  const queryClient = useQueryClient();
  const { user, token, profileModalOpen, setProfileModalOpen, setAuth, updateUserProfile, showToast } =
    useAppStore();

  const [tab, setTab] = useState<'profile' | 'addresses'>('profile');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [defaultAddress, setDefaultAddress] = useState('');
  const [showPasswordFields, setShowPasswordFields] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Address Book form state
  const [addrLabel, setAddrLabel] = useState('Nhà riêng');
  const [addrRecipient, setAddrRecipient] = useState('');
  const [addrPhone, setAddrPhone] = useState('');
  const [addrLine, setAddrLine] = useState('');
  const [addrDefault, setAddrDefault] = useState(false);
  const [deleteAddrTarget, setDeleteAddrTarget] = useState<UserAddressItem | null>(null);

  useEffect(() => {
    if (!user || !profileModalOpen) return;
    setTab('profile');
    setFullName(user.fullName);
    setPhone(user.phone ?? '');
    setDefaultAddress(user.defaultAddress ?? '');
    setAddrRecipient(user.fullName);
    setAddrPhone(user.phone ?? '');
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

  const addressesQuery = useQuery({
    queryKey: ['user-addresses', user?.id],
    queryFn: ({ signal }) => apiRequest<{ items: UserAddressItem[] }>('/auth/addresses', { signal }),
    enabled: Boolean(user && profileModalOpen),
  });

  const createAddressMutation = useMutation({
    mutationFn: () =>
      apiRequest<UserAddressItem>('/auth/addresses', {
        method: 'POST',
        body: JSON.stringify({
          label: addrLabel.trim() || 'Nhà riêng',
          recipientName: addrRecipient.trim(),
          phone: addrPhone.trim(),
          address: addrLine.trim(),
          isDefault: addrDefault,
        }),
      }),
    onSuccess: (created) => {
      void queryClient.invalidateQueries({ queryKey: ['user-addresses'] });
      setAddrLine('');
      setAddrDefault(false);
      if (created.isDefault) {
        updateUserProfile({ defaultAddress: created.address, phone: created.phone });
      }
      showToast('Đã thêm địa chỉ giao hàng mới');
    },
    onError: (err) =>
      showToast(err instanceof ApiClientError ? err.message : 'Không thể thêm địa chỉ giao hàng'),
  });

  const setDefaultAddressMutation = useMutation({
    mutationFn: (addr: UserAddressItem) =>
      apiRequest<UserAddressItem>(`/auth/addresses/${addr.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isDefault: true }),
      }),
    onSuccess: (updated) => {
      void queryClient.invalidateQueries({ queryKey: ['user-addresses'] });
      updateUserProfile({ defaultAddress: updated.address, phone: updated.phone });
      showToast(`Đã đặt "${updated.label}" làm địa chỉ giao hàng mặc định`);
    },
    onError: (err) =>
      showToast(err instanceof ApiClientError ? err.message : 'Không thể cập nhật địa chỉ mặc định'),
  });

  const deleteAddressMutation = useMutation({
    mutationFn: (id: string) => apiRequest(`/auth/addresses/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['user-addresses'] });
      setDeleteAddrTarget(null);
      showToast('Đã xóa địa chỉ khỏi sổ địa chỉ');
    },
    onError: (err) =>
      showToast(err instanceof ApiClientError ? err.message : 'Không thể xóa địa chỉ'),
  });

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

  const addresses = addressesQuery.data?.items ?? [];

  return (
    <>
      <Dialog open={profileModalOpen} onOpenChange={setProfileModalOpen}>
        <DialogContent className="max-h-[88vh] overflow-y-auto border-border bg-card text-card-foreground sm:max-w-[560px]">
          <DialogHeader>
            <div className="flex items-center gap-3">
              <UserAvatar fullName={user.fullName} role={user.role} />
              <div>
                <DialogTitle className="text-base">Thông tin tài khoản &amp; Sổ địa chỉ</DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground">
                  Cập nhật hồ sơ, đổi mật khẩu và quản lý nhiều địa chỉ nhận hàng.
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <div
            role="tablist"
            className="mt-1 grid grid-cols-2 gap-1 rounded-full bg-secondary p-1 text-[12px]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'profile'}
              onClick={() => setTab('profile')}
              className={`h-8 rounded-full border-0 font-medium transition-colors ${
                tab === 'profile'
                  ? 'bg-background text-foreground shadow-[var(--shadow-sm)]'
                  : 'bg-transparent text-muted-foreground hover:text-foreground'
              }`}
            >
              Hồ sơ &amp; Mật khẩu
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'addresses'}
              onClick={() => setTab('addresses')}
              className={`h-8 rounded-full border-0 font-medium transition-colors ${
                tab === 'addresses'
                  ? 'bg-background text-foreground shadow-[var(--shadow-sm)]'
                  : 'bg-transparent text-muted-foreground hover:text-foreground'
              }`}
            >
              Sổ địa chỉ ({addresses.length})
            </button>
          </div>

          {tab === 'profile' ? (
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

              <DialogFooter className="mt-2 gap-2">
                <Button
                  type="button"
                  variant="outline"
                  className="rounded-full"
                  onClick={() => setProfileModalOpen(false)}
                >
                  Đóng
                </Button>
                <Button type="submit" disabled={saving} className="rounded-full">
                  <Check size={14} aria-hidden="true" />
                  <span>{saving ? 'Đang lưu...' : 'Lưu thay đổi'}</span>
                </Button>
              </DialogFooter>
            </form>
          ) : (
            <div className="mt-2 flex flex-col gap-4">
              {addresses.length === 0 ? (
                <div className="rounded-xl border border-border bg-secondary/40 p-4 text-center text-[12.5px] text-muted-foreground">
                  Chưa có địa chỉ nào được lưu. Thêm địa chỉ bên dưới để chọn nhanh khi đặt hàng.
                </div>
              ) : (
                <div className="divide-y divide-border/70 border-y border-border/70">
                  {addresses.map((addr) => (
                    <div key={addr.id} className="flex items-start justify-between gap-3 py-3 text-[12.5px]">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-foreground">{addr.label}</span>
                          {addr.isDefault && (
                            <span className="rounded-full bg-[var(--ok-soft)] px-2 py-0.5 text-[10.5px] font-semibold text-[var(--ok)]">
                              Mặc định
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 text-[var(--fg-2)]">
                          {addr.recipientName} · <span className="mono">{addr.phone}</span>
                        </div>
                        <div className="text-muted-foreground">{addr.address}</div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {!addr.isDefault && (
                          <button
                            type="button"
                            onClick={() => setDefaultAddressMutation.mutate(addr)}
                            className="inline-flex h-7 items-center gap-1 rounded-full border border-input bg-transparent px-2.5 text-[11px] font-medium text-foreground hover:bg-secondary"
                          >
                            <Star size={11} />
                            <span>Đặt mặc định</span>
                          </button>
                        )}
                        <button
                          type="button"
                          aria-label={`Xóa địa chỉ ${addr.label}`}
                          onClick={() => setDeleteAddrTarget(addr)}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-transparent bg-transparent text-muted-foreground hover:bg-[var(--err-soft)] hover:text-[var(--err)]"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  createAddressMutation.mutate();
                }}
                className="space-y-2.5 rounded-xl bg-secondary/50 p-3.5 text-[12.5px]"
              >
                <div className="font-semibold text-foreground">Thêm địa chỉ giao hàng mới</div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <Input
                    value={addrLabel}
                    onChange={(e) => setAddrLabel(e.target.value)}
                    placeholder="Nhãn (Nhà riêng / Công ty)"
                    aria-label="Nhãn địa chỉ"
                    className="h-8 bg-background text-[12.5px]"
                  />
                  <Input
                    value={addrRecipient}
                    onChange={(e) => setAddrRecipient(e.target.value)}
                    placeholder="Người nhận"
                    aria-label="Tên người nhận địa chỉ"
                    required
                    className="h-8 bg-background text-[12.5px]"
                  />
                  <Input
                    value={addrPhone}
                    onChange={(e) => setAddrPhone(e.target.value)}
                    placeholder="Số điện thoại"
                    aria-label="Số điện thoại địa chỉ"
                    required
                    className="h-8 bg-background text-[12.5px]"
                  />
                </div>
                <Input
                  value={addrLine}
                  onChange={(e) => setAddrLine(e.target.value)}
                  placeholder="Số nhà, tên đường, phường/xã, quận/huyện, tỉnh/thành"
                  aria-label="Địa chỉ chi tiết"
                  required
                  className="h-8 bg-background text-[12.5px]"
                />
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <label className="inline-flex cursor-pointer items-center gap-2 text-[12px] text-[var(--fg-2)]">
                    <input
                      type="checkbox"
                      checked={addrDefault}
                      onChange={(e) => setAddrDefault(e.target.checked)}
                      className="h-4 w-4 rounded accent-primary"
                    />
                    <span>Đặt làm địa chỉ mặc định</span>
                  </label>
                  <Button
                    type="submit"
                    size="sm"
                    disabled={createAddressMutation.isPending}
                    className="h-8 rounded-full text-[12px]"
                  >
                    <Plus size={13} />
                    <span>{createAddressMutation.isPending ? 'Đang lưu...' : 'Thêm địa chỉ'}</span>
                  </Button>
                </div>
              </form>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(deleteAddrTarget)} onOpenChange={(o) => !o && setDeleteAddrTarget(null)}>
        <DialogContent
          role="alertdialog"
          className="border-border bg-card text-card-foreground sm:max-w-[400px]"
        >
          <DialogHeader>
            <DialogTitle>Xóa địa chỉ giao hàng?</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Địa chỉ "{deleteAddrTarget?.label}" ({deleteAddrTarget?.address}) sẽ bị gỡ khỏi sổ địa chỉ của bạn.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="mt-2 gap-2">
            <Button type="button" variant="outline" onClick={() => setDeleteAddrTarget(null)}>
              Quay lại
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => deleteAddrTarget && deleteAddressMutation.mutate(deleteAddrTarget.id)}
            >
              Xác nhận xóa
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
