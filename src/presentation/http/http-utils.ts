import type { AppContainer } from "@/infrastructure/composition/container";
import { getContainer } from "@/infrastructure/composition/container";
import { ADMIN_SESSION_COOKIE } from "./admin-session";
import { UnauthorizedError } from "./http-error";
import { handle, json, readJson } from "./responses";

const AUTHORIZATION_HEADER = "authorization";
const COOKIE_HEADER = "cookie";
const PROPOSAL_PIN_HEADER = "x-proposal-pin";
const GALLERY_PIN_HEADER = "x-gallery-pin";
const BEARER_PREFIX = "Bearer ";

/** Ação HTTP que recebe o container resolvido e a requisição original. */
export type Action = (deps: AppContainer, request: Request) => Promise<Response>;

// Cada execute valida o DTO bruto, inclusive as transformações de datas.
type Command = new (deps: AppContainer) => { execute(input: unknown): Promise<unknown> };

/** Decodifica um componente de URI sem lançar em entradas malformadas. */
export function safeDecodeURIComponent(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function bearerFromCookie(cookieHeader: string | null): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name !== ADMIN_SESSION_COOKIE) continue;
    const token = safeDecodeURIComponent(rest.join("="));
    return token ? `${BEARER_PREFIX}${token}` : null;
  }
  return null;
}

/**
 * Extrai a credencial administrativa do header Authorization ou do cookie de
 * sessão, normalizando o token do cookie como Bearer.
 */
export function adminCredential(request: Request): string | null {
  const header = request.headers.get(AUTHORIZATION_HEADER);
  if (header) return header;
  return bearerFromCookie(request.headers.get(COOKIE_HEADER));
}

/**
 * Envolve uma ação HTTP com resolução do container, autenticação opcional de
 * administrador e tratamento centralizado de erros.
 */
export function route(action: Action, admin = false) {
  return async (request: Request): Promise<Response> => {
    const deps = getContainer();
    return handle(async () => {
      if (admin && !(await deps.adminAuth.isAuthorized(adminCredential(request)))) {
        throw new UnauthorizedError();
      }
      return action(deps, request);
    }, deps.logger);
  };
}

/**
 * Cria um handler de comando que lê o JSON e delega a um caso de uso.
 * A validação do DTO permanece dentro do caso de uso (ADR-0007).
 */
export function command(UseCase: Command, admin = false, status = 200) {
  return route(
    async (deps, request) =>
      json(await new UseCase(deps).execute(await readJson(request)), status),
    admin,
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** Normaliza o corpo JSON para um objeto plano; valores não-objeto viram `{}`. */
export function bodyRecord(body: unknown): Record<string, unknown> {
  return isRecord(body) ? body : {};
}

/** Combina o corpo recebido com o identificador extraído do path. */
export function bodyWithPathId(
  body: unknown,
  idField: string,
  id: string,
): Record<string, unknown> {
  return { ...bodyRecord(body), [idField]: id };
}

/** Extrai um campo do corpo JSON, retornando `undefined` quando ausente. */
export function bodyField(body: unknown, field: string): unknown {
  return bodyRecord(body)[field];
}

/** Retorna o segmento do path na posição informada a partir do fim (1 = último). */
export function pathSegmentFromEnd(request: Request, fromEnd: number): string {
  const segments = new URL(request.url).pathname.split("/").filter(Boolean);
  const raw = segments[segments.length - fromEnd] ?? "";
  return safeDecodeURIComponent(raw);
}

/** Retorna o último segmento decodificado do path da requisição. */
export function lastPathSegment(request: Request): string {
  return pathSegmentFromEnd(request, 1);
}

/** Converte os parâmetros de busca da URL em um objeto simples. */
export function query(request: Request): Record<string, string> {
  return Object.fromEntries(new URL(request.url).searchParams);
}

/** Lê um header opcional, convertendo ausência em `undefined`. */
export function optionalHeader(request: Request, name: string): string | undefined {
  return request.headers.get(name) ?? undefined;
}

/** PIN da proposta enviado pelo cliente no header dedicado (ADR-0009). */
export function proposalPin(request: Request): string | undefined {
  return optionalHeader(request, PROPOSAL_PIN_HEADER);
}

/** PIN da galeria privada enviado pelo cliente no header dedicado (ADR-0007). */
export function galleryPin(request: Request): string | undefined {
  return optionalHeader(request, GALLERY_PIN_HEADER);
}
