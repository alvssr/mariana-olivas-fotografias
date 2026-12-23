import type {
  AsaasHttpMethod,
  AsaasRequestOptions,
} from "./asaas-contracts";

const REQUEST_TIMEOUT_MS = 8_000;
const REQUEST_LOG_EVENT = "asaas.request_failed";
const USER_AGENT = "MarianaOlivasFotografias/1.0";
const DEFAULT_METHOD: AsaasHttpMethod = "GET";
const TRANSPORT_ERROR_CODE = "transport_error";
const PROVIDER_ERROR_CODE = "provider_error";
const KNOWN_ERROR_CODES = new Set([
  "invalid_object",
  "invalid_customer",
  "invalid_environment",
  "invalid_access_token",
  "invalid_action",
  "invalid_creditCard",
  "invalid_creditCardHolderInfo",
]);

/** Erro HTTP do Asaas com status preservado para classificação pela aplicação. */
export class AsaasHttpError extends Error {
  constructor(readonly status: number, readonly codes: readonly string[] = []) {
    super(`Falha na comunicação com Asaas (HTTP ${status}).`);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function extractErrorCodes(payload: unknown): string[] {
  if (!isRecord(payload) || !Array.isArray(payload.errors)) return [];
  return payload.errors.flatMap((entry: unknown) =>
    isRecord(entry) && typeof entry.code === "string" && KNOWN_ERROR_CODES.has(entry.code) ? [entry.code] : []);
}

/**
 * Cliente HTTP da API Asaas com timeout, chave de idempotência opcional e logs
 * sanitizados (sem corpo, chave de API ou dados pessoais).
 */
export class AsaasHttpClient {
  constructor(
    private readonly baseUrl: string,
    private readonly apiKey: string,
  ) {}

  async request<T>(
    path: string,
    options: AsaasRequestOptions = {},
  ): Promise<T> {
    const method = options.method ?? DEFAULT_METHOD;
    const headers = this.buildHeaders(options.idempotencyKey);
    const resource = path.startsWith("/customers") ? "customers" : "payments";
    const response = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers,
      body: options.body ? JSON.stringify(options.body) : undefined,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(options.timeoutMs ?? REQUEST_TIMEOUT_MS),
    }).catch((error: unknown) => {
      console.error(REQUEST_LOG_EVENT, {
        resource,
        method,
        code: TRANSPORT_ERROR_CODE,
      });
      throw error;
    });

    if (!response.ok) {
      const payload: unknown = await response.json().catch(() => null);
      const codes = extractErrorCodes(payload);
      console.error(REQUEST_LOG_EVENT, {
        resource,
        method,
        status: response.status,
        code: codes[0] ?? PROVIDER_ERROR_CODE,
      });
      throw new AsaasHttpError(response.status, codes);
    }

    return (await response.json()) as T;
  }

  private buildHeaders(idempotencyKey?: string): Record<string, string> {
    const headers: Record<string, string> = {
      "User-Agent": USER_AGENT,
      access_token: this.apiKey,
      "Content-Type": "application/json",
      Accept: "application/json",
    };
    if (idempotencyKey) headers["Idempotency-Key"] = idempotencyKey;
    return headers;
  }
}
