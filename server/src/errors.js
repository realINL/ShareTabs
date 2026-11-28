export class ApiError extends Error {
  constructor(statusCode, code, message, extra = null) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.code = code;
    this.extra = extra;
  }
}
