import { useState, type FormEvent } from 'react';
import { ArrowLeft, Eye, EyeOff, KeyRound, Lock, Mail, ShieldCheck, Sparkles, Truck, User, X } from 'lucide-react';
import { apiRequest, ApiClientError } from '../lib/api-client';
import { useAppStore, type AuthUser } from '../stores/app-store';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog';

export function AuthModal() {
  const { authModalOpen, setAuthModalOpen, setAuth, showToast } = useAppStore();
  const [mode, setMode] = useState<'login' | 'register' | 'forgot'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [resetStep, setResetStep] = useState<'request' | 'confirm'>('request');
  const [resetOtp, setResetOtp] = useState('');
  const [devPreviewOtp, setDevPreviewOtp] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  function switchMode(next: 'login' | 'register' | 'forgot') {
    setMode(next);
    setError(null);
    setPassword('');
    setConfirmPassword('');
    setResetStep('request');
    setResetOtp('');
    setDevPreviewOtp(null);
    setShowPassword(false);
  }

  function handleOpenChange(open: boolean) {
    setAuthModalOpen(open);
    if (!open) {
      setMode('login');
      setError(null);
      setPassword('');
      setConfirmPassword('');
      setResetStep('request');
      setResetOtp('');
      setDevPreviewOtp(null);
      setShowPassword(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (mode === 'forgot') {
      if (resetStep === 'request') {
        setLoading(true);
        try {
          const res = await apiRequest<{
            sent: boolean;
            message: string;
            devPreviewOtp?: string;
          }>('/auth/forgot-password', {
            method: 'POST',
            body: JSON.stringify({ email: email.trim() }),
          });
          setResetStep('confirm');
          setDevPreviewOtp(res.devPreviewOtp ?? null);
          showToast(res.message);
        } catch (err) {
          setError(
            err instanceof ApiClientError
              ? err.message
              : 'Không thể gửi yêu cầu đặt lại mật khẩu lúc này',
          );
        } finally {
          setLoading(false);
        }
        return;
      }

      if (!/^\d{6}$/.test(resetOtp.trim())) {
        setError('Vui lòng nhập đủ mã xác thực 6 chữ số');
        return;
      }
      if (password.length < 6) {
        setError('Mật khẩu mới cần tối thiểu 6 ký tự');
        return;
      }
      if (password !== confirmPassword) {
        setError('Mật khẩu xác nhận chưa trùng khớp');
        return;
      }

      setLoading(true);
      try {
        const res = await apiRequest<{ reset: boolean; message: string }>('/auth/reset-password', {
          method: 'POST',
          body: JSON.stringify({
            email: email.trim(),
            otp: resetOtp.trim(),
            newPassword: password,
          }),
        });
        showToast(res.message);
        switchMode('login');
      } catch (err) {
        setError(
          err instanceof ApiClientError
            ? err.message
            : 'Không thể đặt lại mật khẩu lúc này',
        );
      } finally {
        setLoading(false);
      }
      return;
    }

    if (mode === 'register') {
      if (fullName.trim().length < 2) {
        setError('Họ và tên cần ít nhất 2 ký tự');
        return;
      }
      if (password.length < 6) {
        setError('Mật khẩu cần tối thiểu 6 ký tự');
        return;
      }
      if (password !== confirmPassword) {
        setError('Mật khẩu xác nhận chưa trùng khớp');
        return;
      }
    }

    setLoading(true);
    try {
      const path = mode === 'login' ? '/auth/login' : '/auth/register';
      const body =
        mode === 'login'
          ? { email: email.trim(), password }
          : { email: email.trim(), password, fullName: fullName.trim() };
      const res = await apiRequest<{ accessToken: string; user: AuthUser }>(path, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      setAuth(res.accessToken, res.user, rememberMe);
      setEmail('');
      setPassword('');
      setConfirmPassword('');
      setFullName('');
      showToast(`Xin chào ${res.user.fullName}`);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Không thể kết nối máy chủ xác thực, vui lòng thử lại',
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <Dialog open={authModalOpen} onOpenChange={handleOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="overflow-hidden border-border bg-card p-0 text-card-foreground sm:max-w-[820px]"
      >
        <div className="grid grid-cols-1 md:h-[540px] md:grid-cols-[1.05fr_0.95fr]">
          {/* LEFT COLUMN: Direction A Minimalist Form (Fixed Height Across Login/Register/Forgot) */}
          <div className="flex h-full flex-col justify-center px-8 py-6">
            <div className="w-full">
              <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                SPC Hardware Studio
              </div>
              <DialogTitle className="mt-1 text-[22px] font-semibold tracking-[-0.02em] text-foreground">
                {mode === 'login'
                  ? 'Đăng nhập tài khoản'
                  : mode === 'register'
                    ? 'Tạo tài khoản mới'
                    : 'Đặt lại mật khẩu'}
              </DialogTitle>
              <DialogDescription className="sr-only">
                {mode === 'login'
                  ? 'Đăng nhập vào tài khoản SPC Hardware Studio'
                  : mode === 'register'
                    ? 'Tạo tài khoản thành viên SPC Hardware Studio'
                    : 'Khôi phục mật khẩu tài khoản bằng mã xác thực'}
              </DialogDescription>

              {mode === 'forgot' ? (
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="mt-3 inline-flex items-center gap-1.5 border-0 bg-transparent p-0 text-[12px] font-medium text-muted-foreground hover:text-foreground"
                >
                  <ArrowLeft size={13} />
                  <span>Quay lại đăng nhập</span>
                </button>
              ) : (
                <div
                  role="tablist"
                  aria-label="Chế độ tài khoản"
                  className="mt-3.5 grid grid-cols-2 gap-1 rounded-full bg-secondary p-1 text-[12.5px]"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mode === 'login'}
                    onClick={() => switchMode('login')}
                    className={`h-8 rounded-full border-0 font-medium transition-colors ${
                      mode === 'login'
                        ? 'bg-background text-foreground shadow-[var(--shadow-sm)]'
                        : 'bg-transparent text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    Đăng nhập
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mode === 'register'}
                    onClick={() => switchMode('register')}
                    className={`h-8 rounded-full border-0 font-medium transition-colors ${
                      mode === 'register'
                        ? 'bg-background text-foreground shadow-[var(--shadow-sm)]'
                        : 'bg-transparent text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    Đăng ký
                  </button>
                </div>
              )}

              <form onSubmit={handleSubmit} className="mt-4 space-y-3 text-[13px]">
                {mode === 'register' && (
                  <div>
                    <label className="mb-1 block text-[12px] font-medium text-muted-foreground" htmlFor="auth-name">
                      Họ và tên
                    </label>
                    <div className="relative">
                      <User
                        size={14}
                        aria-hidden="true"
                        className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground"
                      />
                      <Input
                        id="auth-name"
                        name="fullName"
                        autoComplete="name"
                        placeholder="Nguyễn Văn An"
                        className="h-9 rounded-lg border-border bg-secondary pl-9 text-[13px]"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        required
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label className="mb-1 block text-[12px] font-medium text-muted-foreground" htmlFor="auth-email">
                    Email
                  </label>
                  <div className="relative">
                    <Mail
                      size={14}
                      aria-hidden="true"
                      className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground"
                    />
                    <Input
                      id="auth-email"
                      name="email"
                      type="email"
                      autoComplete="email"
                      placeholder="m@example.com"
                      className="h-9 rounded-lg border-border bg-secondary pl-9 text-[13px]"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                    />
                  </div>
                </div>

                {mode === 'forgot' && resetStep === 'confirm' && (
                  <>
                    {devPreviewOtp && (
                      <div className="rounded-lg border border-border bg-secondary px-3 py-2 text-[12px] text-foreground">
                        Mã xác thực dùng thử (hiệu lực 15 phút):{' '}
                        <strong className="code-mono text-[13px]">{devPreviewOtp}</strong>
                      </div>
                    )}
                    <div>
                      <label className="mb-1 block text-[12px] font-medium text-muted-foreground" htmlFor="auth-otp">
                        Mã xác thực (6 chữ số)
                      </label>
                      <div className="relative">
                        <KeyRound
                          size={14}
                          aria-hidden="true"
                          className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground"
                        />
                        <Input
                          id="auth-otp"
                          name="otp"
                          inputMode="numeric"
                          maxLength={6}
                          placeholder="Nhập mã 6 số"
                          className="code-mono h-9 rounded-lg border-border bg-secondary pl-9 text-[13px]"
                          value={resetOtp}
                          onChange={(e) => setResetOtp(e.target.value)}
                          required
                        />
                      </div>
                    </div>
                  </>
                )}

                {(mode !== 'forgot' || resetStep === 'confirm') && (
                  <div>
                    <label className="mb-1 block text-[12px] font-medium text-muted-foreground" htmlFor="auth-pw">
                      {mode === 'forgot' ? 'Mật khẩu mới' : 'Mật khẩu'}
                    </label>
                    <div className="relative">
                      <Lock
                        size={14}
                        aria-hidden="true"
                        className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground"
                      />
                      <Input
                        id="auth-pw"
                        name="password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                        placeholder={mode === 'login' ? 'Nhập mật khẩu' : 'Tối thiểu 6 ký tự'}
                        className="h-9 rounded-lg border-border bg-secondary pr-9 pl-9 text-[13px]"
                        minLength={mode === 'login' ? 1 : 6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        required
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                        className="absolute top-1/2 right-2.5 -translate-y-1/2 border-0 bg-transparent p-1 text-muted-foreground hover:text-foreground"
                      >
                        {showPassword ? <EyeOff size={14} aria-hidden="true" /> : <Eye size={14} aria-hidden="true" />}
                      </button>
                    </div>
                  </div>
                )}

                {mode === 'login' && (
                  <div className="flex items-center justify-between pt-0.5 text-[12px]">
                    <label className="inline-flex cursor-pointer items-center gap-2 text-[var(--fg-2)]">
                      <input
                        type="checkbox"
                        checked={rememberMe}
                        onChange={(e) => setRememberMe(e.target.checked)}
                        className="h-4 w-4 rounded border border-input bg-background accent-primary"
                      />
                      <span>Ghi nhớ đăng nhập</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => switchMode('forgot')}
                      className="border-0 bg-transparent p-0 font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                    >
                      Quên mật khẩu?
                    </button>
                  </div>
                )}

                {(mode === 'register' || (mode === 'forgot' && resetStep === 'confirm')) && (
                  <div>
                    <label
                      className="mb-1 block text-[12px] font-medium text-muted-foreground"
                      htmlFor="auth-pw-confirm"
                    >
                      Xác nhận mật khẩu
                    </label>
                    <div className="relative">
                      <Lock
                        size={14}
                        aria-hidden="true"
                        className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground"
                      />
                      <Input
                        id="auth-pw-confirm"
                        name="confirmPassword"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        placeholder="Nhập lại mật khẩu"
                        className="h-9 rounded-lg border-border bg-secondary pl-9 text-[13px]"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        required
                      />
                    </div>
                  </div>
                )}

                {error && (
                  <div
                    role="alert"
                    className="rounded-lg bg-[var(--err-soft)] px-3 py-2 text-[12.5px] text-[var(--err)]"
                  >
                    {error}
                  </div>
                )}

                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={loading}
                    className="h-10 w-full rounded-full border-0 bg-primary text-[13px] font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
                  >
                    {loading
                      ? 'Đang xử lý...'
                      : mode === 'login'
                        ? 'Đăng nhập ngay'
                        : mode === 'register'
                          ? 'Hoàn tất đăng ký'
                          : resetStep === 'request'
                            ? 'Gửi mã xác thực'
                            : 'Xác nhận đặt lại mật khẩu'}
                  </button>
                </div>
              </form>
            </div>
          </div>

          {/* RIGHT COLUMN: High-Contrast Editorial Hardware Studio Showcase */}
          <div className="relative hidden h-full flex-col justify-between overflow-hidden bg-[#0A0A0C] p-6 text-white md:flex">
            <img
              src="/assets/hero-pc.jpg"
              alt="SPC Hardware Studio PC"
              className="pointer-events-none absolute inset-0 h-full w-full scale-[1.04] object-cover object-[72%_center]"
            />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/70 via-black/10 to-black/90" />

            {/* Top bar: Brand mark + glass close button */}
            <div className="relative z-10 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className="text-[15px] font-bold tracking-[-0.03em] text-white">SPC.</span>
                <span className="h-3 w-[1px] bg-white/25" />
                <span className="code-mono inline-flex items-center gap-1.5 text-[10px] font-semibold tracking-[0.14em] text-white/80">
                  <span className="inline-block h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  STUDIO VERIFIED
                </span>
              </div>
              <button
                type="button"
                onClick={() => handleOpenChange(false)}
                aria-label="Đóng hộp thoại"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white/85 backdrop-blur-md transition-colors hover:bg-white/20"
              >
                <X size={14} />
              </button>
            </div>

            {/* Bottom editorial headline + 3-column frosted commitments */}
            <div className="relative z-10 space-y-4">
              <div>
                <h3 className="m-0 text-[20px] font-semibold leading-[1.22] tracking-[-0.025em] text-white">
                  Không gian cấu hình riêng.
                  <br />
                  Đồng hành trọn vẹn cùng SPC.
                </h3>
              </div>

              <div className="grid grid-cols-3 divide-x divide-white/15 rounded-xl border border-white/15 bg-white/[0.07] py-2.5 text-center backdrop-blur-md">
                <div className="flex flex-col items-center gap-1 px-1.5">
                  <ShieldCheck size={14} className="text-white/90" />
                  <div className="text-[11px] font-semibold leading-tight text-white">Khớp tuyệt đối</div>
                  <div className="text-[10px] leading-tight text-white/60">Kiểm chứng từng món</div>
                </div>
                <div className="flex flex-col items-center gap-1 px-1.5">
                  <Sparkles size={14} className="text-white/90" />
                  <div className="text-[11px] font-semibold leading-tight text-white">Tối ưu ngân sách</div>
                  <div className="text-[10px] leading-tight text-white/60">Không thừa, không nghẽn</div>
                </div>
                <div className="flex flex-col items-center gap-1 px-1.5">
                  <Truck size={14} className="text-white/90" />
                  <div className="text-[11px] font-semibold leading-tight text-white">Lắp ráp trọn vẹn</div>
                  <div className="text-[10px] leading-tight text-white/60">Kiểm thử trước khi giao</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
