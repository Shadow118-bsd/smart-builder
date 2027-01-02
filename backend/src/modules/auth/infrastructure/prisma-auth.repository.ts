import { PrismaClient } from '@prisma/client';
import { logger } from '../../../shared/infrastructure/logger.js';
import type { AuthUserQueryPort, AuthUserSummary, MailSenderPort } from '../contracts/index.js';

export class PrismaAuthUserQueryRepository implements AuthUserQueryPort {
  constructor(private readonly prisma: PrismaClient) {}

  async findUsersByIds(ids: string[]): Promise<Map<string, AuthUserSummary>> {
    const unique = [...new Set(ids.filter(Boolean))];
    if (unique.length === 0) return new Map();

    const rows = await this.prisma.user.findMany({
      where: { id: { in: unique } },
      select: {
        id: true,
        email: true,
        fullName: true,
        role: true,
        isLocked: true,
      },
    });
    return new Map(rows.map((u) => [u.id, u]));
  }
}

export class DevConsoleMailSender implements MailSenderPort {
  async sendPasswordResetOtp(params: {
    toEmail: string;
    fullName: string;
    otp: string;
    expiresInMinutes: number;
  }): Promise<void> {
    // Log redacted metadata only (never log raw OTP/secrets per REQ-LOG-02)
    const [local, domain] = params.toEmail.split('@');
    const maskedEmail = `${(local ?? '').slice(0, 2)}***@${domain ?? ''}`;
    logger.info(
      {
        mailEvent: 'PASSWORD_RESET_OTP',
        recipient: maskedEmail,
        expiresInMinutes: params.expiresInMinutes,
      },
      'Password reset OTP generated and queued for delivery',
    );
  }
}
