/**
 * Erros de orquestração da camada de aplicação. Não são regras de
 * domínio; representam falhas de coordenação entre portas (recurso
 * inexistente, rate limit, divergência de webhook).
 */
export class ApplicationError extends Error {
  readonly code: string;

  constructor(message: string, code = "APPLICATION_ERROR") {
    super(message);
    this.name = new.target.name;
    this.code = code;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class NotFoundError extends ApplicationError {
  constructor(resource: string) {
    super(`${resource} não encontrado.`, "NOT_FOUND");
  }
}

export class RateLimitExceededError extends ApplicationError {
  readonly retryAfterSeconds: number;

  constructor(retryAfterSeconds: number) {
    super(
      "Muitas tentativas. Tente novamente mais tarde.",
      "RATE_LIMIT_EXCEEDED",
    );
    this.retryAfterSeconds = Math.max(1, Math.ceil(retryAfterSeconds));
  }
}

export class IdempotencyConflictError extends ApplicationError {
  constructor() {
    super(
      "Chave de idempotência já utilizada com dados diferentes.",
      "IDEMPOTENCY_CONFLICT",
    );
  }
}

export class PaymentAmountMismatchError extends ApplicationError {
  constructor() {
    super(
      "Valor do evento de pagamento não corresponde à transação.",
      "PAYMENT_AMOUNT_MISMATCH",
    );
  }
}

/** Requires reconciliation before changing a locally cancelled or remotely settled charge. */
export class PaymentReconciliationRequiredError extends ApplicationError {
  constructor() {
    super("O Asaas indica pagamento para esta cobrança. Concilie o pedido antes de prosseguir.", "PAYMENT_RECONCILIATION_REQUIRED");
  }
}

/** The provider did not confirm that the charge was removed. */
export class PaymentCancellationUnconfirmedError extends ApplicationError {
  constructor() {
    super("O Asaas não confirmou o cancelamento. O pedido e a reserva foram mantidos.", "PAYMENT_CANCELLATION_UNCONFIRMED");
  }
}

export class CheckoutPendingError extends ApplicationError {
  constructor() {
    super("A cobrança está em processamento. Tente novamente com a mesma chave.", "CHECKOUT_PENDING");
  }
}

export class PhotoReservationConflictError extends ApplicationError {
  constructor() {
    super("Uma ou mais fotos já estão reservadas ou adquiridas. Atualize a galeria e reveja a seleção.", "PHOTO_RESERVATION_CONFLICT");
  }
}

export class PaymentChargeNotCreatedError extends ApplicationError {
  constructor(message = "O provedor não criou a cobrança.", code = "PAYMENT_CHARGE_NOT_CREATED") {
    super(message, code);
  }
}

export class CardDeclinedError extends PaymentChargeNotCreatedError {
  constructor() {
    super("Cartão não autorizado. Confira os dados, tente outro cartão ou pague com Pix.", "CARD_DECLINED");
  }
}

export class UnsupportedWebhookEventError extends ApplicationError {
  constructor(eventType: string) {
    super(
      `Evento de webhook não suportado: ${eventType}.`,
      "UNSUPPORTED_WEBHOOK_EVENT",
    );
  }
}

export class InvalidWebhookPayloadError extends ApplicationError {
  constructor() {
    super("Payload de webhook inválido.", "INVALID_WEBHOOK_PAYLOAD");
  }
}

/** The Asaas account can also emit events for charges created outside this checkout. */
export class UnrelatedWebhookPaymentError extends ApplicationError {
  constructor() {
    super("Cobrança sem vínculo com o checkout.", "UNRELATED_WEBHOOK_PAYMENT");
  }
}

export class InvalidUploadError extends ApplicationError {
  constructor(message: string) {
    super(message, "INVALID_UPLOAD");
  }
}
