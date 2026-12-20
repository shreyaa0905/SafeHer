// An error that is safe to show to the client. Anything else becomes a generic 500.
class ApiError extends Error {
  constructor(status, code, message, extra) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}
module.exports = ApiError;
