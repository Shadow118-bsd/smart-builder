export interface AuthUserSummary {
  id: string;
  email: string;
  fullName: string;
  role: 'USER' | 'ADMIN';
  isLocked: boolean;
}

export interface AuthUserQueryPort {
  findUsersByIds(ids: string[]): Promise<Map<string, AuthUserSummary>>;
}

export interface MailSenderPort {
  sendPasswordResetOtp(params: {
    toEmail: string;
    fullName: string;
    otp: string;
    expiresInMinutes: number;
  }): Promise<void>;
}
