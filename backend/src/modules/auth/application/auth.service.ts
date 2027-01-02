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
import type { AuthActor } from '../../../shared/http/auth.middleware.js';
import { AuditService } from '../../../shared/infrastructure/audit.service.js';
import { env } from '../../../shared/infrastructure/env.js';
import { hashPassword, verifyPassword } from '../../../shared/utils/password.js';
import type { UserOrderStatsPort } from '../../commerce/contracts/index.js';
import type { MailSenderPort } from '../contracts/index.js';
import {
  PASSWORD_RESET_TTL_MINUTES,
  assertStrongNewPassword,
  assertValidPhone,
  generateSixDigitOtp,
  hashResetOtp,
} from '../domain/password-reset.policy.js';
import { DevConsoleMailSender } from '../infrastructure/prisma-auth.repository.js';

export interface UserProfileDto {
  id: string;
  email: string;
  fullName: string;
  role: 'USER' | 'ADMIN';
  phone: string | null;
  defaultAddress: string | null;
  isLocked?: boolean;
}

export interface UpdateProfileInput {
  fullName?: string;
  name?: string;
  phone?: string | null;
  defaultAddress?: string | null;
  currentPassword?: string;
  newPassword?: string;
}

export interface AddressInput {
  label?: string;
  recipientName: string;
  phone: string;
  address: string;
  isDefault?: boolean;
}

export interface AdminUserItemDto {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  defaultAddress: string | null;
  role: 'USER' | 'ADMIN';
  isLocked: boolean;
  createdAt: Date;
  orderCount: number;
  totalSpentVnd: number;
  lastOrderAt: Date | null;
}

function toUserProfileDto(user: {
  id: string;
  email: string;
  fullName: string;
  role: 'USER' | 'ADMIN';
  phone?: string | null;
  defaultAddress?: string | null;
  isLocked?: boolean;
}): UserProfileDto {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    role: user.role,
    phone: user.phone ?? null,
    defaultAddress: user.defaultAddress ?? null,
    ...(typeof user.isLocked === 'boolean' ? { isLocked: user.isLocked } : {}),
  };
}

export class AuthService {
  private readonly audit: AuditService;
  private readonly mailSender: MailSenderPort;

  constructor(
    private readonly prisma: PrismaClient,
    options: {
      mailSender?: MailSenderPort;
      audit?: AuditService;
      orderStats?: UserOrderStatsPort;
    } = {},
  ) {
    this.mailSender = options.mailSender ?? new DevConsoleMailSender();
    this.audit = options.audit ?? new AuditService(prisma);
    this.orderStats = options.orderStats;
  }

  private readonly orderStats?: UserOrderStatsPort;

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
    if (user.isLocked === true) {
      throw new ForbiddenAppError(
        'ACCOUNT_LOCKED',
        'Tài khoản của bạn hiện đang bị tạm khóa. Vui lòng liên hệ quản trị viên.',
      );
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
    if (user.isLocked === true) {
      throw new ForbiddenAppError(
        'ACCOUNT_LOCKED',
        'Tài khoản của bạn hiện đang bị tạm khóa. Vui lòng liên hệ quản trị viên.',
      );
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

  // --- Forgot & Reset Password (OTP SHA-256 hash, 15m TTL, single-use) ---

  async requestPasswordReset(emailRaw: string): Promise<{
    sent: true;
    expiresInMinutes: number;
    message: string;
    devPreviewOtp?: string;
  }> {
    const email = emailRaw.toLowerCase().trim();
    const user = await this.prisma.user.findUnique({ where: { email } });

    const genericMessage =
      'Nếu email tồn tại trong hệ thống, mã xác thực đặt lại mật khẩu có hiệu lực trong 15 phút đã được gửi.';

    if (!user || user.isLocked) {
      return {
        sent: true,
        expiresInMinutes: PASSWORD_RESET_TTL_MINUTES,
        message: genericMessage,
      };
    }

    const otp = generateSixDigitOtp();
    const tokenHash = hashResetOtp(email, otp);
    const expiresAt = new Date(Date.now() + PASSWORD_RESET_TTL_MINUTES * 60_000);

    await this.prisma.$transaction(async (tx) => {
      // Invalidate any previous unused reset tokens for this user
      await tx.passwordResetToken.updateMany({
        where: { userId: user.id, usedAt: null },
        data: { usedAt: new Date() },
      });
      await tx.passwordResetToken.create({
        data: {
          userId: user.id,
          tokenHash,
          expiresAt,
        },
      });
    });

    await this.mailSender.sendPasswordResetOtp({
      toEmail: email,
      fullName: user.fullName,
      otp,
      expiresInMinutes: PASSWORD_RESET_TTL_MINUTES,
    });

    await this.audit.record({
      actorId: user.id,
      actorRole: user.role,
      action: 'AUTH_PASSWORD_RESET_REQUEST',
      resource: `user:${user.id}`,
      result: 'SUCCESS',
    });

    return {
      sent: true,
      expiresInMinutes: PASSWORD_RESET_TTL_MINUTES,
      message: genericMessage,
      ...(env.NODE_ENV !== 'production' ? { devPreviewOtp: otp } : {}),
    };
  }

  async confirmPasswordReset(input: { email: string; otp: string; newPassword: string }): Promise<{
    reset: true;
    message: string;
  }> {
    const email = input.email.toLowerCase().trim();
    assertStrongNewPassword(input.newPassword);

    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user) {
      throw new ValidationAppError('INVALID_RESET_CODE', 'Mã xác thực không đúng hoặc đã hết hạn');
    }
    if (user.isLocked) {
      throw new ForbiddenAppError(
        'ACCOUNT_LOCKED',
        'Tài khoản đang bị tạm khóa, không thể đặt lại mật khẩu',
      );
    }

    const tokenHash = hashResetOtp(email, input.otp);
    const now = new Date();
    const record = await this.prisma.passwordResetToken.findFirst({
      where: {
        userId: user.id,
        tokenHash,
        usedAt: null,
        expiresAt: { gt: now },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!record) {
      throw new ValidationAppError('INVALID_RESET_CODE', 'Mã xác thực không đúng hoặc đã hết hạn');
    }

    await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.passwordResetToken.updateMany({
        where: { id: record.id, usedAt: null },
        data: { usedAt: now },
      });
      if (claimed.count !== 1) {
        throw new ValidationAppError('INVALID_RESET_CODE', 'Mã xác thực đã được sử dụng');
      }
      await tx.user.update({
        where: { id: user.id },
        data: { passwordHash: hashPassword(input.newPassword) },
      });
    });

    await this.audit.record({
      actorId: user.id,
      actorRole: user.role,
      action: 'AUTH_PASSWORD_RESET_COMPLETE',
      resource: `user:${user.id}`,
      result: 'SUCCESS',
    });

    return {
      reset: true,
      message: 'Đặt lại mật khẩu thành công. Bạn có thể đăng nhập bằng mật khẩu mới.',
    };
  }

  // --- User Address Book (Multiple shipping addresses with IDOR guard) ---

  async listAddresses(userId: string) {
    return this.prisma.userAddress.findMany({
      where: { userId },
      orderBy: [{ isDefault: 'desc' }, { updatedAt: 'desc' }],
    });
  }

  async createAddress(userId: string, input: AddressInput) {
    const phone = assertValidPhone(input.phone);
    const label = input.label?.trim() || 'Nhà riêng';
    const recipientName = input.recipientName.trim();
    const address = input.address.trim();

    if (recipientName.length < 2) {
      throw new ValidationAppError('VALIDATION_ERROR', 'Tên người nhận cần tối thiểu 2 ký tự');
    }
    if (address.length < 5) {
      throw new ValidationAppError('VALIDATION_ERROR', 'Địa chỉ giao hàng cần tối thiểu 5 ký tự');
    }

    const existingCount = await this.prisma.userAddress.count({ where: { userId } });
    if (existingCount >= 10) {
      throw new ConflictAppError('ADDRESS_LIMIT_REACHED', 'Mỗi tài khoản lưu tối đa 10 địa chỉ giao hàng');
    }
    const shouldBeDefault = input.isDefault === true || existingCount === 0;

    return this.prisma.$transaction(async (tx) => {
      if (shouldBeDefault) {
        await tx.userAddress.updateMany({
          where: { userId, isDefault: true },
          data: { isDefault: false },
        });
      }
      const created = await tx.userAddress.create({
        data: {
          userId,
          label,
          recipientName,
          phone,
          address,
          isDefault: shouldBeDefault,
        },
      });
      if (shouldBeDefault) {
        await tx.user.update({
          where: { id: userId },
          data: { defaultAddress: address, phone },
        });
      }
      return created;
    });
  }

  async updateAddress(userId: string, addressId: string, input: Partial<AddressInput>) {
    const existing = await this.prisma.userAddress.findUnique({ where: { id: addressId } });
    if (!existing) {
      throw new NotFoundAppError('ADDRESS_NOT_FOUND', 'Không tìm thấy địa chỉ giao hàng');
    }
    if (existing.userId !== userId) {
      throw new ForbiddenAppError('FORBIDDEN', 'Bạn không có quyền chỉnh sửa địa chỉ này');
    }

    const nextPhone = input.phone !== undefined ? assertValidPhone(input.phone) : existing.phone;
    const nextRecipient =
      input.recipientName !== undefined ? input.recipientName.trim() : existing.recipientName;
    const nextAddress = input.address !== undefined ? input.address.trim() : existing.address;
    const nextLabel = input.label !== undefined ? input.label.trim() || 'Nhà riêng' : existing.label;

    if (nextRecipient.length < 2) {
      throw new ValidationAppError('VALIDATION_ERROR', 'Tên người nhận cần tối thiểu 2 ký tự');
    }
    if (nextAddress.length < 5) {
      throw new ValidationAppError('VALIDATION_ERROR', 'Địa chỉ giao hàng cần tối thiểu 5 ký tự');
    }

    const nextDefault = input.isDefault ?? existing.isDefault;

    return this.prisma.$transaction(async (tx) => {
      if (nextDefault) {
        await tx.userAddress.updateMany({
          where: { userId, id: { not: addressId }, isDefault: true },
          data: { isDefault: false },
        });
      }
      const updated = await tx.userAddress.update({
        where: { id: addressId },
        data: {
          label: nextLabel,
          recipientName: nextRecipient,
          phone: nextPhone,
          address: nextAddress,
          isDefault: nextDefault,
        },
      });
      if (nextDefault) {
        await tx.user.update({
          where: { id: userId },
          data: { defaultAddress: nextAddress, phone: nextPhone },
        });
      }
      return updated;
    });
  }

  async deleteAddress(userId: string, addressId: string) {
    const existing = await this.prisma.userAddress.findUnique({ where: { id: addressId } });
    if (!existing) {
      throw new NotFoundAppError('ADDRESS_NOT_FOUND', 'Không tìm thấy địa chỉ giao hàng');
    }
    if (existing.userId !== userId) {
      throw new ForbiddenAppError('FORBIDDEN', 'Bạn không có quyền xóa địa chỉ này');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.userAddress.delete({ where: { id: addressId } });
      if (existing.isDefault) {
        const nextFallback = await tx.userAddress.findFirst({
          where: { userId },
          orderBy: { updatedAt: 'desc' },
        });
        if (nextFallback) {
          await tx.userAddress.update({
            where: { id: nextFallback.id },
            data: { isDefault: true },
          });
          await tx.user.update({
            where: { id: userId },
            data: { defaultAddress: nextFallback.address, phone: nextFallback.phone },
          });
        }
      }
    });

    return { deleted: true, id: addressId };
  }

  // --- Admin User Management (Cross-module stats via UserOrderStatsPort, 0 cross-table JOIN) ---

  async listUsersAdmin(search?: string): Promise<AdminUserItemDto[]> {
    const trimmed = search?.trim();
    const users = await this.prisma.user.findMany({
      where: trimmed
        ? {
            OR: [
              { fullName: { contains: trimmed, mode: 'insensitive' } },
              { email: { contains: trimmed, mode: 'insensitive' } },
              { phone: { contains: trimmed, mode: 'insensitive' } },
            ],
          }
        : undefined,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        email: true,
        fullName: true,
        phone: true,
        defaultAddress: true,
        role: true,
        isLocked: true,
        createdAt: true,
      },
    });

    const statsMap = this.orderStats
      ? await this.orderStats.getOrderStatsByUserIds(users.map((u) => u.id))
      : new Map();

    return users.map((u) => {
      const st = statsMap.get(u.id);
      return {
        ...u,
        orderCount: st?.orderCount ?? 0,
        totalSpentVnd: st?.totalSpentVnd ?? 0,
        lastOrderAt: st?.lastOrderAt ?? null,
      };
    });
  }

  async setUserLockedAdmin(actor: AuthActor, targetUserId: string, isLocked: boolean, reason?: string) {
    if (actor.id === targetUserId) {
      throw new ConflictAppError('CANNOT_LOCK_SELF', 'Bạn không thể tự khóa tài khoản của chính mình');
    }

    const target = await this.prisma.user.findUnique({ where: { id: targetUserId } });
    if (!target) {
      throw new NotFoundAppError('USER_NOT_FOUND', 'Không tìm thấy tài khoản người dùng');
    }
    if (target.role === 'ADMIN' && isLocked) {
      throw new ForbiddenAppError('CANNOT_LOCK_ADMIN', 'Không thể khóa tài khoản Quản trị viên khác');
    }

    const updated = await this.prisma.user.update({
      where: { id: targetUserId },
      data: { isLocked },
    });

    await this.audit.record({
      actorId: actor.id,
      actorRole: actor.role,
      action: isLocked ? 'ADMIN_USER_LOCK' : 'ADMIN_USER_UNLOCK',
      resource: `user:${targetUserId}`,
      result: 'SUCCESS',
      context: {
        targetEmail: target.email,
        reason: reason?.trim() || null,
      },
    });

    return toUserProfileDto(updated);
  }
}
