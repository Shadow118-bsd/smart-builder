import { useState, type FormEvent } from 'react';
import { Eye, EyeOff, Mail } from 'lucide-react';
import { apiRequest, ApiClientError } from '../lib/api-client';
import { useAppStore, type AuthUser } from '../stores/app-store';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

const DEMO_ACCOUNTS = [
  {
    label: 'Khách hàng mẫu',
    email: 'user@smartpc.example',
    password: 'UserDemo123!',
  },
  {
    label: 'Quản trị viên kho',
    email: 'admin@smartpc.example',
    password: 'AdminDemo123!',
  },
] as const;

function passwordRules(pw: string) {
  const hasLen = pw.length >= 8;
  const hasNum = /[0-9]/.test(pw);
  const hasSym = /[^A-Za-z0-9]/.test(pw);
  const hasUpper = /[A-Z]/.test(pw);
  let score = 0;
  if (pw.length >= 6) score += 1;
  if (hasLen) score += 1;
  if (hasNum && hasUpper) score += 1;
  if (hasSym) score += 1;
  const label =
    score === 0 ? '—' : score === 1 ? 'Yếu' : score === 2 ? 'Trung bình' : score === 3 ? 'Khá tốt' : 'Rất mạnh';
  const barColor =
    score <= 1 ? 'bg-[var(--err)]' : score === 2 ? 'bg-[var(--warn)]' : 'bg-[var(--ok)]';
  return { hasLen, hasNum, hasSym, score, label, barColor };
}

export function AuthModal() {
  const { authModalOpen, setAuthModalOpen, setAuth, showToast } = useAppStore();
  const [mode, setMode] = useState<'login' | 'register' | 'forgot'>('login');
  const [forgotSent, setForgotSent] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const pwInfo = passwordRules(password);

  function switchMode(next: 'login' | 'register' | 'forgot') {
    setMode(next);
    setForgotSent(false);
    setError(null);
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
  }

  function handleOpenChange(open: boolean) {
    setAuthModalOpen(open);
    if (!open) {
      setError(null);
      setForgotSent(false);
      setPassword('');
      setConfirmPassword('');
      setShowPassword(false);
    }
  }

  function fillDemoAccount(demoEmail: string, demoPassword: string) {
    setMode('login');
    setForgotSent(false);
    setError(null);
    setEmail(demoEmail);
    setPassword(demoPassword);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (mode === 'forgot') {
      if (!email.trim()) {
        setError('Vui lòng nhập email đã đăng ký');
        return;
      }
      setForgotSent(true);
      showToast(`Đã gửi mã xác thực tới ${email.trim()}`);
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
      setAuth(res.accessToken, res.user);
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
      <DialogContent className="overflow-hidden border-border bg-card p-0 text-card-foreground sm:max-w-[840px]">
        {/* @shadcn/login-04 Exact Split from preview.html:2284-2400: 60% Form Left | 40% Pure Cover Photo Right (Fixed Equal Height Across Login/Register) */}
        <div className="grid grid-cols-1 md:min-h-[600px] md:grid-cols-[1.15fr_0.85fr]">
          {/* LEFT COLUMN: Clean Centered Form */}
          <div className="flex flex-col justify-between px-7 py-7 sm:px-8">
            <div className="my-auto flex flex-col">
            <DialogHeader className="mb-4 text-center sm:text-center">
              <DialogTitle className="text-[21px] font-bold tracking-tight text-foreground">
                {mode === 'login'
                  ? 'Chào mừng trở lại'
                  : mode === 'register'
                    ? 'Tạo tài khoản mới'
                    : 'Khôi phục mật khẩu'}
              </DialogTitle>
              <DialogDescription className="mt-1 text-[13px] text-muted-foreground">
                {mode === 'login'
                  ? 'Đăng nhập vào tài khoản SPC Studio'
                  : mode === 'register'
                    ? 'Đăng ký thành viên SPC Hardware Studio'
                    : 'Nhập email để nhận mã xác thực 6 số'}
              </DialogDescription>
            </DialogHeader>

            {mode === 'forgot' && forgotSent ? (
              <div className="py-3 text-center">
                <div className="mx-auto mb-3 grid h-[52px] w-[52px] place-items-center rounded-[14px] bg-[var(--accent-soft)] text-[var(--accent-text)]">
                  <Mail size={24} />
                </div>
                <div className="text-[14.5px] font-semibold text-foreground">
                  Kiểm tra hộp thư của bạn
                </div>
                <p className="mt-1 mb-4 text-[12.5px] text-muted-foreground">
                  Đã gửi hướng dẫn khôi phục tới <strong className="text-foreground">{email}</strong>
                </p>
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="h-[38px] w-full rounded-[8px] bg-primary text-[13px] font-semibold text-primary-foreground transition-opacity hover:opacity-90"
                >
                  Quay lại đăng nhập
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="flex flex-col gap-3">
                {mode === 'register' && (
                  <div>
                    <label className="field-label" htmlFor="auth-name">
                      Họ và tên
                    </label>
                    <Input
                      id="auth-name"
                      name="fullName"
                      autoComplete="name"
                      placeholder="Nguyễn Minh Khoa"
                      className="h-9 rounded-[8px] bg-background text-[13px]"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      required
                    />
                  </div>
                )}

                <div>
                  <label className="field-label" htmlFor="auth-email">
                    Email
                  </label>
                  <Input
                    id="auth-email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    placeholder="m@example.com"
                    className="h-9 rounded-[8px] bg-background text-[13px]"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </div>

                {mode !== 'forgot' && (
                  <div>
                    <div className="mb-1 flex items-center justify-between">
                      <label className="m-0 text-xs font-medium text-foreground" htmlFor="auth-pw">
                        Mật khẩu
                      </label>
                      {mode === 'login' && (
                        <button
                          type="button"
                          onClick={() => switchMode('forgot')}
                          className="border-0 bg-transparent p-0 text-[12px] text-muted-foreground underline hover:text-foreground"
                        >
                          Quên mật khẩu?
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <Input
                        id="auth-pw"
                        name="password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                        placeholder={mode === 'register' ? 'Tối thiểu 6 ký tự' : 'Nhập mật khẩu'}
                        className="h-9 rounded-[8px] bg-background pr-10 text-[13px]"
                        minLength={mode === 'register' ? 6 : 1}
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
                        {showPassword ? <EyeOff size={15} aria-hidden="true" /> : <Eye size={15} aria-hidden="true" />}
                      </button>
                    </div>

                    {/* 4-Segment Password Strength Meter + Checklist on Register (preview.html:2319-2330) */}
                    {mode === 'register' && (
                      <div className="mt-2">
                        <div className="flex items-center justify-between text-[11.5px]">
                          <span className="text-muted-foreground">Độ mạnh mật khẩu</span>
                          <strong className="text-foreground">{pwInfo.label}</strong>
                        </div>
                        <div className="mt-1.5 grid grid-cols-4 gap-1">
                          {[1, 2, 3, 4].map((step) => (
                            <div
                              key={step}
                              className={`h-1 rounded-full transition-colors ${
                                pwInfo.score >= step ? pwInfo.barColor : 'bg-secondary'
                              }`}
                            />
                          ))}
                        </div>
                        <ul className="mt-1.5 mb-0 flex list-none flex-wrap gap-x-3 gap-y-0.5 p-0 text-[11px]">
                          <li className={pwInfo.hasLen ? 'text-[var(--ok)]' : 'text-muted-foreground'}>
                            ✓ ≥ 8 ký tự
                          </li>
                          <li className={pwInfo.hasNum ? 'text-[var(--ok)]' : 'text-muted-foreground'}>
                            ✓ Có chữ số
                          </li>
                          <li className={pwInfo.hasSym ? 'text-[var(--ok)]' : 'text-muted-foreground'}>
                            ✓ Có ký tự đặc biệt
                          </li>
                        </ul>
                      </div>
                    )}
                  </div>
                )}

                {mode === 'register' && (
                  <div>
                    <label className="field-label" htmlFor="auth-pw-confirm">
                      Xác nhận mật khẩu
                    </label>
                    <Input
                      id="auth-pw-confirm"
                      name="confirmPassword"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      placeholder="Nhập lại mật khẩu"
                      className="h-9 rounded-[8px] bg-background text-[13px]"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      required
                    />
                  </div>
                )}

                {error && (
                  <div
                    role="alert"
                    className="rounded-[8px] bg-[var(--err-soft)] px-3 py-2 text-[12.5px] text-[var(--err)]"
                  >
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="mt-1 h-[38px] w-full rounded-[8px] bg-primary text-[13.5px] font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
                >
                  {loading
                    ? 'Đang xử lý...'
                    : mode === 'login'
                      ? 'Đăng nhập'
                      : mode === 'register'
                        ? 'Tạo tài khoản'
                        : 'Gửi mã khôi phục'}
                </button>
              </form>
            )}

            {/* Social Divider + 3 Social Buttons (Exact preview.html:2364-2378) */}
            {mode !== 'forgot' && (
              <div className="mt-4">
                <div className="relative flex items-center justify-center text-[11.5px] text-muted-foreground">
                  <div className="absolute inset-x-0 top-1/2 border-t border-border" />
                  <span className="relative bg-card px-2.5">Hoặc tiếp tục với</span>
                </div>

                <div className="mt-3 grid grid-cols-3 gap-2" aria-label="Đăng nhập nhanh bằng mạng xã hội">
                  <button
                    type="button"
                    title="Apple"
                    onClick={() => fillDemoAccount(DEMO_ACCOUNTS[0].email, DEMO_ACCOUNTS[0].password)}
                    className="grid h-9 place-items-center rounded-[8px] border border-border bg-secondary/50 text-foreground transition-colors hover:border-input hover:bg-secondary"
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                      <path d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    title="Google"
                    onClick={() => fillDemoAccount(DEMO_ACCOUNTS[0].email, DEMO_ACCOUNTS[0].password)}
                    className="grid h-9 place-items-center rounded-[8px] border border-border bg-secondary/50 text-foreground transition-colors hover:border-input hover:bg-secondary"
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                      <path d="M12.48 10.92v3.28h7.84c-.24 1.84-.853 3.187-1.787 4.133-1.147 1.147-2.933 2.4-6.053 2.4-4.827 0-8.6-3.893-8.6-8.72s3.773-8.72 8.6-8.72c2.6 0 4.507 1.027 5.907 2.347l2.307-2.307C18.747 1.44 16.133 0 12.48 0 5.867 0 .307 5.387.307 12s5.56 12 12.173 12c3.573 0 6.267-1.173 8.373-3.36 2.16-2.16 2.84-5.213 2.84-7.667 0-.76-.053-1.467-.173-2.053H12.48z" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    title="Meta"
                    onClick={() => fillDemoAccount(DEMO_ACCOUNTS[1].email, DEMO_ACCOUNTS[1].password)}
                    className="grid h-9 place-items-center rounded-[8px] border border-border bg-secondary/50 text-foreground transition-colors hover:border-input hover:bg-secondary"
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                      <path d="M6.915 4.03c-1.968 0-3.683 1.28-4.871 3.113C.704 9.208 0 11.883 0 14.449c0 .706.07 1.369.21 1.973a6.624 6.624 0 0 0 .265.86 5.297 5.297 0 0 0 .371.761c.696 1.159 1.818 1.927 3.593 1.927 1.497 0 2.633-.671 3.965-2.444.76-1.012 1.144-1.626 2.663-4.32l.756-1.339.186-.325c.061.1.121.196.183.3l2.152 3.595c.724 1.21 1.665 2.556 2.47 3.314 1.046.987 1.992 1.22 3.06 1.22 1.075 0 1.876-.355 2.455-.843a3.743 3.743 0 0 0 .81-.973c.542-.939.861-2.127.861-3.745 0-2.72-.681-5.357-2.084-7.45-1.282-1.912-2.957-2.93-4.716-2.93-1.047 0-2.088.467-3.053 1.308-.652.57-1.257 1.29-1.82 2.05-.69-.875-1.335-1.547-1.958-2.056-1.182-.966-2.315-1.303-3.454-1.303z" />
                    </svg>
                  </button>
                </div>
              </div>
            )}

            {/* Clean Footer Mode Switch (Matches preview.html:2380-2386 + preserves tab role for tests) */}
            <div
              role="tablist"
              aria-label="Chế độ tài khoản"
              className="mt-4 text-center text-[12.5px] text-muted-foreground"
            >
              {mode === 'login' ? (
                <>
                  Chưa có tài khoản?{' '}
                  <button
                    type="button"
                    role="tab"
                    aria-selected={false}
                    onClick={() => switchMode('register')}
                    className="border-0 bg-transparent p-0 font-semibold text-foreground underline"
                  >
                    Đăng ký
                  </button>
                </>
              ) : (
                <>
                  Đã có tài khoản?{' '}
                  <button
                    type="button"
                    role="tab"
                    aria-selected={false}
                    onClick={() => switchMode('login')}
                    className="border-0 bg-transparent p-0 font-semibold text-foreground underline"
                  >
                    Đăng nhập
                  </button>
                </>
              )}
            </div>

            {/* Compact Quick Demo Row */}
            <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5 text-[11px] text-muted-foreground">
              <span>Dùng thử nhanh:</span>
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  onClick={() => fillDemoAccount(acc.email, acc.password)}
                  className="h-[26px] rounded-[6px] border border-border bg-secondary px-2.5 text-[11px] font-medium text-foreground transition-colors hover:border-primary"
                >
                  {acc.label}
                </button>
              ))}
            </div>
            </div>
          </div>

          {/* RIGHT COLUMN: Pure Full-Bleed Studio Cover Photo (.auth-cover from preview.html:2390-2399) */}
          <div className="relative hidden min-h-[600px] overflow-hidden bg-[#100E0B] md:block">
            <img
              src="/assets/hero-pc.jpg"
              alt="SPC Hardware Studio"
              className="h-full w-full object-cover"
            />
            <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent p-5 text-white">
              <div className="text-[11px] font-semibold tracking-[0.04em] text-[#E6AA3C]">
                SPC HARDWARE STUDIO
              </div>
              <div className="mt-1 text-[13px] leading-snug text-[#F4EFE4]">
                Lưu cấu hình tối ưu, so sánh đa phương án và theo dõi đơn VietQR theo thời gian thực.
              </div>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
