import { ValidationAppError } from '../../../shared/errors/app-error.js';

export interface ProductReviewEntity {
  id: string;
  componentId: string;
  userId: string;
  orderId: string;
  authorName: string;
  rating: number;
  comment: string;
  isHidden: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export function assertValidReviewInput(input: { rating: number; comment: string }): {
  rating: number;
  comment: string;
} {
  if (!Number.isInteger(input.rating) || input.rating < 1 || input.rating > 5) {
    throw new ValidationAppError('INVALID_RATING', 'Điểm đánh giá phải là số nguyên từ 1 đến 5 sao');
  }
  const comment = input.comment.trim();
  if (comment.length < 5 || comment.length > 1000) {
    throw new ValidationAppError('INVALID_REVIEW_COMMENT', 'Nội dung đánh giá cần từ 5 đến 1000 ký tự');
  }
  return { rating: input.rating, comment };
}
