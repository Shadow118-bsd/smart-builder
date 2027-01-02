export { createAuthRouter } from './presentation/auth.routes.js';
export { AuthService } from './application/auth.service.js';
export {
  PrismaAuthUserQueryRepository,
  DevConsoleMailSender,
} from './infrastructure/prisma-auth.repository.js';
export type { AuthUserQueryPort, AuthUserSummary, MailSenderPort } from './contracts/index.js';
