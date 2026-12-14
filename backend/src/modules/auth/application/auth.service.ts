import { PrismaClient } from '@prisma/client';
import { SignJWT } from 'jose';
import { ConflictAppError, UnauthorizedAppError } from '../../../shared/errors/app-error.js';
import { env } from '../../../shared/infrastructure/env.js';
import { hashPassword, verifyPassword } from '../../../shared/utils/password.js';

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

  async register(input: { email: string; password: string; fullName: string }) {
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
        role: 'USER',
      },
    });
    const accessToken = await this.signToken(created);
    return {
      accessToken,
      user: {
        id: created.id,
        email: created.email,
        fullName: created.fullName,
        role: created.role,
      },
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
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
      },
    };
  }
}
