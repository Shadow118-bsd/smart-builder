export interface NotificationEntity {
  id: string;
  userId: string;
  type: string;
  title: string;
  message: string;
  linkPage: string | null;
  linkId: string | null;
  isRead: boolean;
  createdAt: Date;
}
