import type {
  LogContext,
  LoggerPort,
  LogLevel,
} from "@/application/ports/logger.port";
import { sanitizeLogContext } from "@/application/ports/logger.port";
import type { Env } from "@/infrastructure/config/env";

/**
 * Logger estruturado simples. Toda entrada passa por `sanitizeLogContext`,
 * impedindo vazamento de PINs, tokens, segredos e URLs assinadas em logs
 * (LGPD; OWASP ASVS — logging).
 */
export class ConsoleLogger implements LoggerPort {
  constructor(private readonly environment: Env["NODE_ENV"]) {}

  debug(message: string, context?: LogContext): void {
    this.write("debug", message, context);
  }

  info(message: string, context?: LogContext): void {
    this.write("info", message, context);
  }

  warn(message: string, context?: LogContext): void {
    this.write("warn", message, context);
  }

  error(message: string, context?: LogContext): void {
    this.write("error", message, context);
  }

  private write(level: LogLevel, message: string, context?: LogContext): void {
    if (this.environment === "test") {
      return;
    }
    const sanitized = sanitizeLogContext(context);
    const payload = {
      level,
      time: new Date().toISOString(),
      message,
      ...(sanitized ? { context: sanitized } : {}),
    };
    const line = JSON.stringify(payload);
    if (level === "error") {
      console.error(line);
    } else if (level === "warn") {
      console.warn(line);
    } else {
      console.log(line);
    }
  }
}
