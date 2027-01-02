export interface NotifyUserInput {
  userId: string;
  type: 'ORDER_STATUS' | 'PAYMENT' | 'REFUND' | 'RMA' | 'SYSTEM';
  title: string;
  message: string;
  linkPage?: string;
  linkId?: string;
}

export interface NotificationPort {
  notify(input: NotifyUserInput): Promise<void>;
}
