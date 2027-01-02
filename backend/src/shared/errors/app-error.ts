export class AppError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class ValidationAppError extends AppError {
  constructor(code = 'VALIDATION_ERROR', message = 'Dữ liệu đầu vào không hợp lệ', details?: unknown) {
    super(400, code, message, details);
  }
}

export class UnauthorizedAppError extends AppError {
  constructor(code = 'UNAUTHORIZED', message = 'Vui lòng đăng nhập để tiếp tục') {
    super(401, code, message);
  }
}

export class ForbiddenAppError extends AppError {
  constructor(code = 'FORBIDDEN', message = 'Bạn không có quyền thực hiện thao tác này') {
    super(403, code, message);
  }
}

export class NotFoundAppError extends AppError {
  constructor(code = 'NOT_FOUND', message = 'Không tìm thấy dữ liệu yêu cầu') {
    super(404, code, message);
  }
}

export class ConflictAppError extends AppError {
  constructor(code = 'CONFLICT', message = 'Xung đột trạng thái dữ liệu', details?: unknown) {
    super(409, code, message, details);
  }
}

export class UnprocessableAppError extends AppError {
  constructor(code: string, message: string, details?: unknown) {
    super(422, code, message, details);
  }
}

export class TooManyRequestsAppError extends AppError {
  constructor(
    code = 'RATE_LIMIT_EXCEEDED',
    message = 'Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút',
    details?: unknown,
  ) {
    super(429, code, message, details);
  }
}
