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
  issueSession(subject: string, expiresInSeconds: number): Promise<IssuedAdminSession>;
  revokeSession(authorizationHeader: string | null): Promise<boolean>;
}
