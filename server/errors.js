/** An error the client is meant to see: status, a stable code and a plain sentence. */
export class HttpError extends Error {
  constructor(status, code, message, extra = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}

export const badRequest = (message) => new HttpError(400, 'BAD_REQUEST', message);
