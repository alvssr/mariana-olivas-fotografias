import { jwtVerify } from "jose";
import type { AdminAuthorizationPort } from "@/application/ports/admin-authorization.port";

/**
 * Guarda das rotas administrativas: exige Bearer JWT HS256 assinado com
 * JWT_SECRET e claim `role: "admin"`. Nega por padrão (least privilege —
 * Saltzer & Schroeder, 1975).
 */
export class JwtAdminAuthorization implements AdminAuthorizationPort {
  private readonly key: Uint8Array;

  constructor(secret: string) {
    this.key = new TextEncoder().encode(secret);
  }

  async isAuthorized(authorizationHeader: string | null): Promise<boolean> {
    if (!authorizationHeader?.startsWith("Bearer ")) {
      return false;
    }
    const token = authorizationHeader.slice("Bearer ".length).trim();
    if (token.length === 0) {
      return false;
    }
    try {
      const { payload } = await jwtVerify(token, this.key, {
        algorithms: ["HS256"],
      });
      return payload.role === "admin" && typeof payload.sub === "string";
    } catch {
      return false;
    }
  }
}
