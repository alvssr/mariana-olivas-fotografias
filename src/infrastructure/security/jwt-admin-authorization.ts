import { randomUUID } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import type {
  AdminAuthorizationPort,
  IssuedAdminSession,
} from "@/application/ports/admin-authorization.port";
import type { AdminSessionRepository } from "@/application/ports/admin-session.repository";

const BEARER_PREFIX = "Bearer ";

export interface JwtAdminAuthorizationOptions {
  now?: () => Date;
  idFactory?: () => string;
}

interface VerifiedAdminClaims {
  sid: string;
  subject: string;
}

/**
 * Guarda das rotas administrativas: exige Bearer JWT HS256 assinado com
 * JWT_SECRET, claim `role: "admin"` e sessão ativa no servidor vinculada por
 * `sid` (nega por padrão — Saltzer & Schroeder, 1975).
 */
export class JwtAdminAuthorization implements AdminAuthorizationPort {
  private readonly key: Uint8Array;
  private readonly now: () => Date;
  private readonly idFactory: () => string;

  constructor(
    secret: string,
    private readonly sessions: AdminSessionRepository,
    options: JwtAdminAuthorizationOptions = {},
  ) {
    this.key = new TextEncoder().encode(secret);
    this.now = options.now ?? (() => new Date());
    this.idFactory = options.idFactory ?? randomUUID;
  }

  async issueSession(
    subject: string,
    expiresInSeconds: number,
    credentialVersion = 0,
  ): Promise<IssuedAdminSession> {
    if (!subject.trim() || !Number.isInteger(expiresInSeconds) || expiresInSeconds <= 0) {
      throw new Error("Parâmetros de sessão administrativa inválidos.");
    }
    const now = this.now();
    const expiresAt = new Date(now.getTime() + expiresInSeconds * 1000);
    const sessionId = this.idFactory();
    await this.sessions.create({
      id: sessionId,
      subject,
      createdAt: now,
      expiresAt,
      revokedAt: null,
      credentialVersion,
    });
    const token = await new SignJWT({ role: "admin", sid: sessionId })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject(subject)
      .setIssuedAt(Math.floor(now.getTime() / 1000))
      .setExpirationTime(Math.floor(expiresAt.getTime() / 1000))
      .sign(this.key);
    return { token, expiresAt };
  }

  private async verifiedClaims(
    authorizationHeader: string | null,
  ): Promise<VerifiedAdminClaims | null> {
    if (!authorizationHeader?.startsWith(BEARER_PREFIX)) {
      return null;
    }
    const token = authorizationHeader.slice(BEARER_PREFIX.length).trim();
    if (token.length === 0) {
      return null;
    }
    try {
      const { payload } = await jwtVerify(token, this.key, {
        algorithms: ["HS256"],
        currentDate: this.now(),
      });
      if (
        payload.role !== "admin" ||
        typeof payload.sub !== "string" ||
        typeof payload.sid !== "string" ||
        payload.sid.length === 0
      ) {
        return null;
      }
      return { sid: payload.sid, subject: payload.sub };
    } catch {
      return null;
    }
  }

  async isAuthorized(authorizationHeader: string | null): Promise<boolean> {
    return (await this.getAuthorizedSubject(authorizationHeader)) !== null;
  }

  async getAuthorizedSubject(authorizationHeader: string | null): Promise<string | null> {
    const claims = await this.verifiedClaims(authorizationHeader);
    if (!claims) return null;
    try {
      const session = await this.sessions.findById(claims.sid);
      if (!session || session.revokedAt !== null) return null;
      if (session.expiresAt.getTime() <= this.now().getTime()) return null;
      return session.subject === claims.subject ? session.subject : null;
    } catch {
      return null;
    }
  }

  async revokeSession(authorizationHeader: string | null): Promise<boolean> {
    const claims = await this.verifiedClaims(authorizationHeader);
    if (!claims) return false;
    await this.sessions.revoke(claims.sid, this.now());
    return true;
  }
}
