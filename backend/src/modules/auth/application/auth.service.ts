// Implements: FR-009
import { PrismaClient } from '@prisma/client';
import { SignJWT } from 'jose';
import {
  ConflictAppError,
  ForbiddenAppError,
  NotFoundAppError,
  UnauthorizedAppError,
  ValidationAppError,
} from '../../../shared/errors/app-error.js';
import { env } from '../../../shared/infrastructure/env.js';
import { hashPassword, verifyPassword } from '../../../shared/utils/password.js';

export interface UserProfileDto {
  id: string;
  email: string;
  fullName: string;
  role: 'USER' | 'ADMIN';
  phone: string | null;
  defaultAddress: string | null;
}

export interface UpdateProfileInput {
  fullName?: string;
  name?: string;
  phone?: string | null;
  defaultAddress?: string | null;
  currentPassword?: string;
  newPassword?: string;
}

function toUserProfileDto(user: {
  id: string;
  email: string;
  fullName: string;
  role: 'USER' | 'ADMIN';
  phone?: string | null;
  defaultAddress?: string | null;
}): UserProfileDto {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    role: user.role,
    phone: user.phone ?? null,
    defaultAddress: user.defaultAddress ?? null,
  };
}

export class AuthService {
  constructor(private readonly prisma: PrismaClient) {}

  private async signToken(user: { id: string; email: string; fullName: string; role: 'USER' | 'ADMIN' }) {
    const secret = new TextEncoder().encode(env.JWT_SECRET);
    return new SignJWT({
      email: user.email,
      fullName: user.fullName,
      role: user.role,
    })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(user.id)
      .setIssuedAt()
      .setExpirationTime('7d')
      .sign(secret);
  }

  async register(input: { email: string; password: string; fullName: string; phone?: string; defaultAddress?: string }) {
    const email = input.email.toLowerCase().trim();
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw new ConflictAppError('EMAIL_ALREADY_EXISTS', 'Email này đã được đăng ký tài khoản');
    }
    const created = await this.prisma.user.create({
      data: {
        email,
        fullName: input.fullName.trim(),
        passwordHash: hashPassword(input.password),
        phone: input.phone?.trim() || null,
        defaultAddress: input.defaultAddress?.trim() || null,
        role: 'USER',
      },
    });
    const accessToken = await this.signToken(created);
    return {
      accessToken,
      user: toUserProfileDto(created),
    };
  }

  async login(input: { email: string; password: string }) {
    const email = input.email.toLowerCase().trim();
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user || !verifyPassword(input.password, user.passwordHash)) {
      throw new UnauthorizedAppError('INVALID_CREDENTIALS', 'Email hoặc mật khẩu không chính xác');
    }
    const accessToken = await this.signToken(user);
    return {
      accessToken,
      user: toUserProfileDto(user),
    };
  }

  async getProfile(userId: string): Promise<{ user: UserProfileDto }> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new NotFoundAppError('USER_NOT_FOUND', 'Không tìm thấy thông tin tài khoản');
    }
    return { user: toUserProfileDto(user) };
  }

  async updateProfile(userId: string, input: UpdateProfileInput): Promise<{ user: UserProfileDto; accessToken: string }> {
    const existing = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!existing) {
      throw new NotFoundAppError('USER_NOT_FOUND', 'Không tìm thấy thông tin tài khoản');
    }

    const data: {
      fullName?: string;
      phone?: string | null;
      defaultAddress?: string | null;
      passwordHash?: string;
    } = {};

    const resolvedName = input.fullName ?? input.name;
    if (resolvedName !== undefined) {
      const trimmed = resolvedName.trim();
      if (trimmed.length < 2) {
        throw new ValidationAppError('VALIDATION_ERROR', 'Họ và tên cần tối thiểu 2 ký tự');
      }
      data.fullName = trimmed;
    }

    if (input.phone !== undefined) {
      data.phone = input.phone === null || input.phone.trim() === '' ? null : input.phone.trim();
    }

    if (input.defaultAddress !== undefined) {
      data.defaultAddress =
        input.defaultAddress === null || input.defaultAddress.trim() === ''
          ? null
          : input.defaultAddress.trim();
    }

    if (input.newPassword !== undefined && input.newPassword.length > 0) {
      if (!input.currentPassword) {
        throw new ValidationAppError('CURRENT_PASSWORD_REQUIRED', 'Vui lòng nhập mật khẩu hiện tại để đổi mật khẩu');
      }
      if (!verifyPassword(input.currentPassword, existing.passwordHash)) {
        throw new ForbiddenAppError('INVALID_PASSWORD', 'Mật khẩu hiện tại không chính xác');
      }
      if (input.newPassword.length < 8) {
        throw new ValidationAppError('VALIDATION_ERROR', 'Mật khẩu mới cần tối thiểu 8 ký tự');
      }
      data.passwordHash = hashPassword(input.newPassword);
    }

    const updated =
      Object.keys(data).length > 0
        ? await this.prisma.user.update({ where: { id: userId }, data })
        : existing;

    const accessToken = await this.signToken(updated);
    return {
      user: toUserProfileDto(updated),
      accessToken,
    };
  }
}
