import { ZodError } from "zod";
import {
  ApplicationError,
  CheckoutPendingError,
  IdempotencyConflictError,
  InvalidUploadError,
  InvalidWebhookPayloadError,
  NotFoundError,
  PaymentAmountMismatchError,
  PaymentCancellationUnconfirmedError,
  PaymentReconciliationRequiredError,
  PaymentChargeNotCreatedError,
  PhotoReservationConflictError,
  RateLimitExceededError,
  UnsupportedWebhookEventError,
} from "@/application/errors/application-error";
import type { LoggerPort } from "@/application/ports/logger.port";
import {
  AccessDeniedError,
  BusinessRuleError,
  DomainError,
  InvalidStateTransitionError,
  PricingError,
  ProposalExpiredError,
  ValidationError,
} from "@/domain/errors/domain-error";
import { HttpError, InvalidJsonError } from "./http-error";

export interface ErrorBody {
  error: string;
  message: string;
  issues?: Array<{ path: string; message: string }>;
}

export function json(data: unknown, status = 200): Response {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export function empty(status = 204): Response {
  return new Response(null, { status, headers: { "Cache-Control": "no-store" } });
}

/** Interpreta JSON bruto lançando `INVALID_JSON` (400) em corpo malformado. */
export function parseJsonText(raw: string): unknown {
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    throw new InvalidJsonError();
  }
}

export async function readJson(request: Request): Promise<unknown> {
  const raw = await request.text();
  if (raw.trim().length === 0) {
    throw new InvalidJsonError("Corpo da requisição é obrigatório.");
  }
  return parseJsonText(raw);
}

function build(
  status: number,
  code: string,
  message: string,
  extraHeaders?: Record<string, string>,
): Response {
  return Response.json(
    { error: code, message } satisfies ErrorBody,
    {
      status,
      headers: { "Cache-Control": "no-store", ...extraHeaders },
    },
  );
}

/**
 * Traduz erros de domínio/aplicação em status HTTP. Nunca ecoa payloads ou
 * segredos na resposta; erros inesperados são logados com sanitização
 * (LGPD; OWASP ASVS — tratamento de erros).
 */
export function toErrorResponse(
  error: unknown,
  logger: LoggerPort,
): Response {
  if (error instanceof ZodError) {
    return Response.json(
      {
        error: "VALIDATION_ERROR",
        message: "Dados inválidos.",
        issues: error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      } satisfies ErrorBody,
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  if (error instanceof HttpError) {
    return build(error.status, error.code, error.message);
  }

  if (error instanceof RateLimitExceededError) {
    return build(429, error.code, error.message, {
      "Retry-After": String(error.retryAfterSeconds),
    });
  }

  if (error instanceof NotFoundError) {
    return build(404, error.code, error.message);
  }

  if (error instanceof IdempotencyConflictError) {
    return build(409, error.code, error.message);
  }

  if (error instanceof PhotoReservationConflictError) {
    return build(409, error.code, error.message);
  }

  if (error instanceof CheckoutPendingError) {
    return build(409, error.code, error.message, { "Retry-After": "2" });
  }

  if (error instanceof PaymentChargeNotCreatedError || error instanceof PaymentCancellationUnconfirmedError) {
    return build(502, error.code, error.message);
  }

  if (error instanceof PaymentAmountMismatchError || error instanceof PaymentReconciliationRequiredError) {
    return build(409, error.code, error.message);
  }

  if (error instanceof UnsupportedWebhookEventError) {
    return build(422, error.code, error.message);
  }

  if (error instanceof InvalidWebhookPayloadError) {
    return build(400, error.code, error.message);
  }

  if (error instanceof InvalidUploadError) {
    return build(400, error.code, error.message);
  }

  if (error instanceof AccessDeniedError) {
    return build(403, error.code, error.message);
  }

  if (error instanceof ProposalExpiredError) {
    return build(410, error.code, error.message);
  }

  if (
    error instanceof InvalidStateTransitionError ||
    error instanceof BusinessRuleError ||
    error instanceof PricingError
  ) {
    return build(409, error.code, error.message);
  }

  if (error instanceof ValidationError) {
    return build(400, error.code, error.message);
  }

  if (error instanceof DomainError) {
    return build(400, error.code, error.message);
  }

  if (error instanceof ApplicationError) {
    return build(400, error.code, error.message);
  }

  logger.error("http.request.failed", {
    errorName: error instanceof Error ? error.name : "UnknownError",
  });
  return build(500, "INTERNAL_ERROR", "Erro interno ao processar a requisição.");
}

export async function handle(
  work: () => Promise<Response>,
  logger: LoggerPort,
): Promise<Response> {
  try {
    return await work();
  } catch (error) {
    return toErrorResponse(error, logger);
  }
}
