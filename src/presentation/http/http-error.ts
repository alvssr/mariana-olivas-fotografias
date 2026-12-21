export class HttpError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "HttpError";
    this.status = status;
    this.code = code;
  }
}

export class UnauthorizedError extends HttpError {
  constructor(message = "Credencial inválida ou ausente.") {
    super(401, "UNAUTHORIZED", message);
  }
}

export class InvalidJsonError extends HttpError {
  constructor(message = "Corpo JSON inválido.") {
    super(400, "INVALID_JSON", message);
  }
}

export class PayloadTooLargeError extends HttpError {
  constructor(message = "Corpo da requisição excede o limite permitido.") {
    super(413, "PAYLOAD_TOO_LARGE", message);
  }
}
