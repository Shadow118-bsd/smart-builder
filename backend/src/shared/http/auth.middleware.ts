import { Request, Response, NextFunction } from 'express';
import { jwtVerify } from 'jose';
import { env } from '../infrastructure/env.js';
import { ForbiddenAppError, UnauthorizedAppError } from '../errors/app-error.js';

export interface AuthActor {
  id: string;
  email: string;
  fullName: string;
  role: 'USER' | 'ADMIN';
}

declare global {
  namespace Express {
    interface Request {
      actor?: AuthActor;
    }
  }
}

const secretKey = () => new TextEncoder().encode(env.JWT_SECRET);

export async function verifyAccessToken(token: string): Promise<AuthActor> {
  const { payload } = await jwtVerify(token, secretKey());
  if (
    typeof payload.sub !== 'string' ||
    typeof payload.email !== 'string' ||
    (payload.role !== 'USER' && payload.role !== 'ADMIN')
  ) {
    throw new UnauthorizedAppError('UNAUTHORIZED', 'Phiên đăng nhập không hợp lệ');
  }
  return {
    id: payload.sub,
    email: payload.email,
    fullName: typeof payload.fullName === 'string' ? payload.fullName : '',
    role: payload.role,
  };
}

export async function optionalAuth(req: Request, _res: Response, next: NextFunction) {
  const header = req.header('authorization');
  if (!header?.startsWith('Bearer ')) return next();
  const token = header.slice(7).trim();
  if (!token) return next();
  try {
    req.actor = await verifyAccessToken(token);
  } catch {
    // Ignore invalid optional token and continue as Guest
  }
  return next();
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const header = req.header('authorization');
  if (!header?.startsWith('Bearer ')) {
    return next(new UnauthorizedAppError('UNAUTHORIZED', 'Vui lòng đăng nhập để thực hiện thao tác này'));
  }
  const token = header.slice(7).trim();
  if (!token) {
    return next(new UnauthorizedAppError('UNAUTHORIZED', 'Vui lòng đăng nhập để thực hiện thao tác này'));
  }
  try {
    req.actor = await verifyAccessToken(token);
    return next();
  } catch {
    return next(new UnauthorizedAppError('UNAUTHORIZED', 'Phiên đăng nhập đã hết hạn hoặc không hợp lệ'));
  }
}

export function requireRole(role: 'USER' | 'ADMIN') {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.actor) {
      return next(new UnauthorizedAppError('UNAUTHORIZED', 'Vui lòng đăng nhập để tiếp tục'));
    }
    if (req.actor.role !== role && req.actor.role !== 'ADMIN') {
      return next(new ForbiddenAppError('FORBIDDEN', 'Bạn không có quyền truy cập chức năng này'));
    }
    return next();
  };
}

export function createAccountLockGuard(prisma: {
  user?: {
    findUnique?: (args: {
      where: { id: string };
      select?: { isLocked: boolean };
    }) => Promise<{ isLocked?: boolean } | null>;
  };
}) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    const header = req.header('authorization');
    if (!header?.startsWith('Bearer ')) return next();
    if (!prisma.user || typeof prisma.user.findUnique !== 'function') return next();

    const token = header.slice(7).trim();
    if (!token) return next();
    try {
      const actor = await verifyAccessToken(token);
      const record = await prisma.user.findUnique({
        where: { id: actor.id },
        select: { isLocked: true },
      });
      if (record?.isLocked) {
        return next(
          new ForbiddenAppError(
            'ACCOUNT_LOCKED',
            'Tài khoản của bạn hiện đang bị tạm khóa. Vui lòng liên hệ quản trị viên.',
          ),
        );
      }
    } catch {
      // Invalid/expired token will be handled by downstream requireAuth if route is protected
    }
    return next();
  };
}
