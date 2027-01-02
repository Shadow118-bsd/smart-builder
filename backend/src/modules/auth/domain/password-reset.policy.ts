import crypto from 'node:crypto';
import { ValidationAppError } from '../../../shared/errors/app-error.js';

export const PASSWORD_RESET_TTL_MINUTES = 15;

export function generateSixDigitOtp(): string {
  return String(crypto.randomInt(100_000, 1_000_000));
}

export function hashResetOtp(email: string, otp: string): string {
  const normalized = `${email.toLowerCase().trim()}:${otp.trim()}`;
  return crypto.createHash('sha256').update(normalized).digest('hex');
}

export function assertValidPhone(phone: string): string {
  const trimmed = phone.trim();
  const digits = trimmed.replace(/\D/g, '').length;
  if (!/^[0-9+\-\s().]{8,20}$/.test(trimmed) || digits < 8 || digits > 15) {
    throw new ValidationAppError('INVALID_PHONE', 'Số điện thoại không hợp lệ (cần từ 8 đến 15 chữ số)');
  }
  return trimmed;
}

export function assertStrongNewPassword(password: string): void {
  if (password.length < 6 || password.length > 128) {
    throw new ValidationAppError('INVALID_PASSWORD', 'Mật khẩu mới cần từ 6 đến 128 ký tự');
  }
}
