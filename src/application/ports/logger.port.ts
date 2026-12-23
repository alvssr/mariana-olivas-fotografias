export type LogLevel = "debug" | "info" | "warn" | "error";

export type LogContext = Record<string, unknown>;

/**
 * Logger com sanitização obrigatória. Nunca registrar tokens, PINs,
 * senhas, URLs assinadas ou payloads completos de webhook (LGPD —
 * sanitização de logs; OWASP ASVS).
 */
export interface LoggerPort {
  debug(message: string, context?: LogContext): void;
  info(message: string, context?: LogContext): void;
  warn(message: string, context?: LogContext): void;
  error(message: string, context?: LogContext): void;
}

const SENSITIVE_KEY_PATTERN =
  /(pin|password|senha|token|secret|authorization|cookie|cpf|card|ccv|cvv|^pan$|signature|url|phone|whatsapp)/i;

const REDACTED = "[REDACTED]";

/**
 * Remove/anonimiza valores sensíveis de um contexto de log,
 * recursivamente. Use antes de delegar ao logger.
 */
export function sanitizeLogContext(
  context: LogContext | undefined,
  depth = 0,
): LogContext | undefined {
  if (!context || depth > 4) {
    return context;
  }

  const sanitized: LogContext = {};
  for (const [key, value] of Object.entries(context)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      sanitized[key] = REDACTED;
      continue;
    }
    if (value instanceof Error) {
      sanitized[key] = { name: value.name, message: value.message };
      continue;
    }
    if (Array.isArray(value)) {
      sanitized[key] = value.map((entry) =>
        entry && typeof entry === "object"
          ? sanitizeLogContext(entry as LogContext, depth + 1)
          : entry,
      );
      continue;
    }
    if (value && typeof value === "object") {
      sanitized[key] = sanitizeLogContext(value as LogContext, depth + 1);
      continue;
    }
    sanitized[key] = value;
  }
  return sanitized;
}
