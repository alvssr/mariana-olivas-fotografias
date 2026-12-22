export interface IssuedAdminSession {
  token: string;
  expiresAt: Date;
}

/**
 * Autorização das rotas administrativas. Nega por padrão e exige credencial
 * válida de administrador com sessão ativa no servidor (least privilege /
 * complete mediation — Saltzer & Schroeder, 1975).
 */
export interface AdminAuthorizationPort {
  isAuthorized(authorizationHeader: string | null): Promise<boolean>;
  /** Retorna a identidade da sessão autenticada, sem expor sua credencial. */
  getAuthorizedSubject(authorizationHeader: string | null): Promise<string | null>;
  issueSession(subject: string, expiresInSeconds: number, credentialVersion?: number): Promise<IssuedAdminSession>;
  revokeSession(authorizationHeader: string | null): Promise<boolean>;
}
